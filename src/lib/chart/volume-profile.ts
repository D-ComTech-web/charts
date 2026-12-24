import type { Candle } from "@/lib/types";

export type VolumeProfileRangeMode = "visible" | "fixed" | "anchored";

export interface VolumeProfileOptions {
  /** Inclusive bar index range. */
  startIndex: number;
  endIndex: number;
  /** Number of price bins in the histogram. */
  rows: number;
  /** Percentage of total volume that defines the value area (e.g. 70). */
  valueAreaPercent: number;
}

export interface VolumeProfileBin {
  index: number;
  priceLow: number;
  priceHigh: number;
  volume: number;
  inValueArea: boolean;
  kind: "hvn" | "lvn" | "normal";
}

export interface VolumeProfileNode {
  priceLow: number;
  priceHigh: number;
  volume: number;
}

export type VolumeProfileUnsupportedReason = "no-volume" | "empty-range" | "invalid-range";

export interface VolumeProfileResult {
  supported: boolean;
  reason?: VolumeProfileUnsupportedReason;
  startIndex: number;
  endIndex: number;
  totalVolume: number;
  maxBinVolume: number;
  low: number;
  high: number;
  binSize: number;
  pocPrice: number | null;
  vah: number | null;
  val: number | null;
  valueAreaVolume: number;
  bins: VolumeProfileBin[];
  hvn: VolumeProfileNode[];
  lvn: VolumeProfileNode[];
}

export class VolumeProfileError extends Error {
  reason: VolumeProfileUnsupportedReason;
  constructor(reason: VolumeProfileUnsupportedReason, message: string) {
    super(message);
    this.name = "VolumeProfileError";
    this.reason = reason;
  }
}

export const VOLUME_PROFILE_MESSAGES: Record<VolumeProfileUnsupportedReason, string> = {
  "no-volume": "Volume data is not supplied by this provider for this market, so the volume profile cannot be calculated.",
  "empty-range": "No candles are loaded in the selected volume profile range.",
  "invalid-range": "The selected volume profile range is invalid.",
};

/** True when a candle set carries usable (finite, non-negative, non-zero) traded volume. */
export function hasUsableVolume(candles: Candle[]): boolean {
  let positive = false;
  for (const c of candles) {
    if (!Number.isFinite(c.volume) || c.volume < 0) return false;
    if (c.volume > 0) positive = true;
  }
  return positive;
}

function unsupported(reason: VolumeProfileUnsupportedReason, startIndex: number, endIndex: number): VolumeProfileResult {
  return {
    supported: false,
    reason,
    startIndex,
    endIndex,
    totalVolume: 0,
    maxBinVolume: 0,
    low: 0,
    high: 0,
    binSize: 0,
    pocPrice: null,
    vah: null,
    val: null,
    valueAreaVolume: 0,
    bins: [],
    hvn: [],
    lvn: [],
  };
}

function mergeNodes(bins: VolumeProfileBin[], kind: "hvn" | "lvn"): VolumeProfileNode[] {
  const nodes: VolumeProfileNode[] = [];
  let current: VolumeProfileNode | null = null;
  for (const bin of bins) {
    if (bin.kind === kind) {
      if (current && Math.abs(current.priceHigh - bin.priceLow) < 1e-9) {
        current.priceHigh = bin.priceHigh;
        current.volume += bin.volume;
      } else {
        if (current) nodes.push(current);
        current = { priceLow: bin.priceLow, priceHigh: bin.priceHigh, volume: bin.volume };
      }
    } else if (current) {
      nodes.push(current);
      current = null;
    }
  }
  if (current) nodes.push(current);
  return nodes;
}

/**
 * Build a volume profile from real provider candles. Volume is never synthesised:
 * when the range has no supplied volume the result is `supported: false`.
 *
 * Methodology: each candle's traded volume is distributed uniformly across the
 * price bins its high–low range overlaps, proportional to the overlap width
 * (a zero-range candle places its volume in the bin containing its close).
 */
export function computeVolumeProfile(candles: Candle[], options: Partial<VolumeProfileOptions> = {}): VolumeProfileResult {
  const n = candles.length;
  if (n === 0) return unsupported("empty-range", 0, -1);
  const rawStart = Number.isFinite(options.startIndex) ? Math.round(options.startIndex as number) : 0;
  const rawEnd = Number.isFinite(options.endIndex) ? Math.round(options.endIndex as number) : n - 1;
  if (rawEnd < 0 || rawStart > n - 1) return unsupported("invalid-range", rawStart, rawEnd);
  const startIndex = Math.max(0, Math.min(n - 1, Math.min(rawStart, rawEnd)));
  const endIndex = Math.max(0, Math.min(n - 1, Math.max(rawStart, rawEnd)));
  const range = candles.slice(startIndex, endIndex + 1);
  if (range.length === 0) return unsupported("empty-range", startIndex, endIndex);

  for (const c of range) {
    if (!Number.isFinite(c.volume) || c.volume < 0) return unsupported("no-volume", startIndex, endIndex);
  }
  if (!hasUsableVolume(range)) return unsupported("no-volume", startIndex, endIndex);

  const rows = Math.min(200, Math.max(4, Math.round(Number.isFinite(options.rows) ? (options.rows as number) : 24)));
  const valueAreaPercent = Math.min(95, Math.max(10, Number.isFinite(options.valueAreaPercent) ? (options.valueAreaPercent as number) : 70));

  let low = Infinity;
  let high = -Infinity;
  for (const c of range) {
    if (!Number.isFinite(c.high) || !Number.isFinite(c.low)) return unsupported("no-volume", startIndex, endIndex);
    low = Math.min(low, c.low);
    high = Math.max(high, c.high);
  }
  if (!Number.isFinite(low) || !Number.isFinite(high) || high < low) return unsupported("invalid-range", startIndex, endIndex);

  // Degenerate flat range: a single price row, no invented spread.
  if (high === low) {
    const volume = range.reduce((sum, c) => sum + Math.max(0, c.volume), 0);
    const bins: VolumeProfileBin[] = [
      { index: 0, priceLow: low, priceHigh: high, volume, inValueArea: true, kind: "hvn" },
    ];
    return {
      supported: true,
      startIndex,
      endIndex,
      totalVolume: volume,
      maxBinVolume: volume,
      low,
      high,
      binSize: 0,
      pocPrice: low,
      vah: high,
      val: low,
      valueAreaVolume: volume,
      bins,
      hvn: [{ priceLow: low, priceHigh: high, volume }],
      lvn: [],
    };
  }

  const binSize = (high - low) / rows;
  const volumes = new Array<number>(rows).fill(0);
  for (const c of range) {
    const v = c.volume;
    if (!(v > 0)) continue;
    if (c.high === c.low) {
      const idx = Math.max(0, Math.min(rows - 1, Math.floor((c.close - low) / binSize)));
      volumes[idx] = (volumes[idx] ?? 0) + v;
      continue;
    }
    const span = c.high - c.low;
    const first = Math.max(0, Math.min(rows - 1, Math.floor((c.low - low) / binSize)));
    const last = Math.max(0, Math.min(rows - 1, Math.floor((c.high - low) / binSize)));
    for (let b = first; b <= last; b++) {
      const binLow = low + b * binSize;
      const binHigh = b === rows - 1 ? high : binLow + binSize;
      const overlap = Math.max(0, Math.min(c.high, binHigh) - Math.max(c.low, binLow));
      if (overlap <= 0) continue;
      volumes[b] = (volumes[b] ?? 0) + v * (overlap / span);
    }
  }

  const totalVolume = volumes.reduce((sum, v) => sum + v, 0);
  if (!(totalVolume > 0)) return unsupported("no-volume", startIndex, endIndex);
  const maxBinVolume = Math.max(...volumes);

  // Point of control: highest-volume bin, ties resolved toward the price range centre.
  const centre = (rows - 1) / 2;
  let poc = 0;
  for (let i = 1; i < rows; i++) {
    const v = volumes[i] ?? 0;
    const best = volumes[poc] ?? 0;
    if (v > best || (v === best && Math.abs(i - centre) < Math.abs(poc - centre))) poc = i;
  }

  // Value area: expand outward from the POC toward whichever neighbouring bin holds more volume.
  const target = (totalVolume * valueAreaPercent) / 100;
  let upper = poc;
  let lower = poc;
  let areaVolume = volumes[poc] ?? 0;
  while (areaVolume < target && (upper + 1 < rows || lower - 1 >= 0)) {
    const upVol = upper + 1 < rows ? volumes[upper + 1] ?? 0 : -1;
    const downVol = lower - 1 >= 0 ? volumes[lower - 1] ?? 0 : -1;
    if (upVol < 0 && downVol < 0) break;
    if (upVol >= downVol) {
      upper += 1;
      areaVolume += upVol;
    } else {
      lower -= 1;
      areaVolume += downVol;
    }
  }

  const avg = totalVolume / rows;
  const hvnThreshold = avg * 1.3;
  const lvnThreshold = avg * 0.5;
  const bins: VolumeProfileBin[] = volumes.map((volume, index) => {
    const priceLow = low + index * binSize;
    const priceHigh = index === rows - 1 ? high : priceLow + binSize;
    const kind: VolumeProfileBin["kind"] = volume >= hvnThreshold ? "hvn" : volume <= lvnThreshold ? "lvn" : "normal";
    return {
      index,
      priceLow,
      priceHigh,
      volume,
      inValueArea: index >= lower && index <= upper,
      kind,
    };
  });

  const pocPrice = low + (poc + 0.5) * binSize;
  const val = low + lower * binSize;
  const vah = Math.min(high, low + (upper + 1) * binSize);

  return {
    supported: true,
    startIndex,
    endIndex,
    totalVolume,
    maxBinVolume,
    low,
    high,
    binSize,
    pocPrice,
    vah,
    val,
    valueAreaVolume: areaVolume,
    bins,
    hvn: mergeNodes(bins, "hvn"),
    lvn: mergeNodes(bins, "lvn"),
  };
}

export interface VolumeProfileRangeInput {
  mode: VolumeProfileRangeMode;
  /** Percent along the loaded bar series (0–100) for fixed range start / anchor start. */
  startPercent: number;
  endPercent: number;
  length: number;
  visibleFrom?: number | null;
  visibleTo?: number | null;
}

/** Resolve the inclusive bar index range for the requested range mode. */
export function resolveVolumeProfileIndices(input: VolumeProfileRangeInput): { startIndex: number; endIndex: number } {
  const last = Math.max(0, input.length - 1);
  if (input.length <= 0) return { startIndex: 0, endIndex: -1 };
  const pctIndex = (percent: number): number => {
    const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
    return Math.round(((input.length - 1) * clamped) / 100);
  };
  if (input.mode === "visible") {
    if (input.visibleFrom === null || input.visibleFrom === undefined || input.visibleTo === null || input.visibleTo === undefined) {
      return { startIndex: 0, endIndex: last };
    }
    const a = Math.max(0, Math.min(last, Math.round(input.visibleFrom)));
    const b = Math.max(0, Math.min(last, Math.round(input.visibleTo)));
    return { startIndex: Math.min(a, b), endIndex: Math.max(a, b) };
  }
  if (input.mode === "fixed") {
    const a = pctIndex(input.startPercent);
    const b = pctIndex(input.endPercent);
    return { startIndex: Math.min(a, b), endIndex: Math.max(a, b) };
  }
  // anchored: from anchor point to the latest loaded bar
  const start = pctIndex(input.startPercent);
  return { startIndex: start, endIndex: last };
}

/** Map the numeric `rangeMode` indicator parameter (0 visible, 1 fixed, 2 anchored). */
export function volumeProfileRangeMode(value: number | undefined): VolumeProfileRangeMode {
  if (value === 1) return "fixed";
  if (value === 2) return "anchored";
  return "visible";
}
