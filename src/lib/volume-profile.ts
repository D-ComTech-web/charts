import type { Candle } from "./types";

export type VolumeProfileMode = "visible" | "session" | "fixed";

export interface VolumeProfileSettings {
  enabled: boolean;
  mode: VolumeProfileMode;
  rows: number;
  valueAreaPct: number;
  fixedBars: number;
}

export const DEFAULT_VOLUME_PROFILE: VolumeProfileSettings = {
  enabled: false,
  mode: "visible",
  rows: 24,
  valueAreaPct: 70,
  fixedBars: 150,
};

export interface VolumeProfileRow {
  priceLow: number;
  priceHigh: number;
  mid: number;
  volume: number;
  inValueArea: boolean;
  isPoc: boolean;
}

export interface VolumeProfileResult {
  /** False when the supplied candles have no usable traded volume (e.g. some FX feeds). */
  hasVolume: boolean;
  rows: VolumeProfileRow[];
  totalVolume: number;
  maxVolume: number;
  poc: number | null;
  vah: number | null;
  val: number | null;
  priceHigh: number;
  priceLow: number;
  bars: number;
}

export interface LogicalRangeLike {
  from: number;
  to: number;
}

const emptyResult = (priceHigh: number, priceLow: number, bars: number): VolumeProfileResult => ({
  hasVolume: false,
  rows: [],
  totalVolume: 0,
  maxVolume: 0,
  poc: null,
  vah: null,
  val: null,
  priceHigh,
  priceLow,
  bars,
});

/** Pick the candles that belong to the profile window for the chosen mode. */
export function selectProfileCandles(
  candles: Candle[],
  settings: Pick<VolumeProfileSettings, "mode" | "fixedBars">,
  visibleRange?: LogicalRangeLike | null,
): Candle[] {
  if (candles.length === 0) return [];
  if (settings.mode === "fixed") {
    const bars = Math.min(2000, Math.max(1, Math.round(settings.fixedBars)));
    return candles.slice(-bars);
  }
  if (settings.mode === "session") {
    const last = candles[candles.length - 1]!;
    const dayStart = Math.floor(last.time / 86400) * 86400;
    return candles.filter((c) => c.time >= dayStart);
  }
  if (!visibleRange || !Number.isFinite(visibleRange.from) || !Number.isFinite(visibleRange.to)) return candles;
  const from = Math.max(0, Math.floor(visibleRange.from));
  const to = Math.min(candles.length - 1, Math.ceil(visibleRange.to));
  if (to < from) return candles.slice(-1);
  return candles.slice(from, to + 1);
}

/**
 * Deterministic volume-by-price profile. Each candle's volume is distributed across the price rows its
 * high–low range overlaps, weighted by the overlap length. Nothing is synthesized: when the input has no
 * positive volume the result reports `hasVolume: false`.
 */
export function computeVolumeProfile(candlesInput: Candle[], options: { rows?: number; valueAreaPct?: number } = {}): VolumeProfileResult {
  const rowCount = Math.min(120, Math.max(4, Math.round(options.rows ?? 24)));
  const valueAreaTargetPct = Math.min(100, Math.max(50, options.valueAreaPct ?? 70));

  const valid = candlesInput.filter(
    (c) =>
      Number.isFinite(c.high) &&
      Number.isFinite(c.low) &&
      Number.isFinite(c.close) &&
      Number.isFinite(c.volume) &&
      c.high >= c.low,
  );
  if (valid.length === 0) return emptyResult(0, 0, 0);

  let priceHigh = -Infinity;
  let priceLow = Infinity;
  for (const c of valid) {
    if (c.high > priceHigh) priceHigh = c.high;
    if (c.low < priceLow) priceLow = c.low;
  }

  let totalVolume = 0;
  for (const c of valid) totalVolume += Math.max(0, c.volume);
  if (!(totalVolume > 0)) return emptyResult(priceHigh, priceLow, valid.length);

  const span = priceHigh - priceLow;
  if (!(span > 0)) {
    const volume = reduceVolume(valid);
    return {
      hasVolume: volume > 0,
      rows: [{ priceLow, priceHigh, mid: priceLow, volume, inValueArea: true, isPoc: true }],
      totalVolume: volume,
      maxVolume: volume,
      poc: priceLow,
      vah: priceLow,
      val: priceLow,
      priceHigh,
      priceLow,
      bars: valid.length,
    };
  }

  const rowHeight = span / rowCount;
  const bins: number[] = new Array(rowCount).fill(0);
  for (const c of valid) {
    const volume = Math.max(0, c.volume);
    if (volume <= 0) continue;
    const range = c.high - c.low;
    if (range <= 0) {
      const idx = Math.min(rowCount - 1, Math.max(0, Math.floor((c.close - priceLow) / rowHeight)));
      bins[idx] = bins[idx]! + volume;
      continue;
    }
    const startIdx = Math.min(rowCount - 1, Math.max(0, Math.floor((c.low - priceLow) / rowHeight)));
    const endIdx = Math.min(rowCount - 1, Math.max(0, Math.floor((c.high - priceLow) / rowHeight)));
    if (startIdx === endIdx) {
      bins[startIdx] = bins[startIdx]! + volume;
      continue;
    }
    let allocated = 0;
    const parts: number[] = [];
    for (let r = startIdx; r <= endIdx; r++) {
      const rowLow = priceLow + r * rowHeight;
      const rowHigh = Math.min(priceHigh, rowLow + rowHeight);
      const overlap = Math.max(0, Math.min(c.high, rowHigh) - Math.max(c.low, rowLow));
      parts.push(overlap);
      allocated += overlap;
    }
    if (allocated <= 0) {
      bins[startIdx] = bins[startIdx]! + volume;
      continue;
    }
    for (let i = 0; i < parts.length; i++) {
      bins[startIdx + i] = bins[startIdx + i]! + (volume * parts[i]!) / allocated;
    }
  }

  let pocIdx = 0;
  let maxVolume = bins[0]!;
  for (let i = 1; i < rowCount; i++) {
    if (bins[i]! > maxVolume) {
      maxVolume = bins[i]!;
      pocIdx = i;
    }
  }

  const target = totalVolume * (valueAreaTargetPct / 100);
  let lo = pocIdx;
  let hi = pocIdx;
  let accumulated = bins[pocIdx]!;
  while (accumulated < target) {
    const upVol = hi + 1 < rowCount ? bins[hi + 1]! : -1;
    const downVol = lo - 1 >= 0 ? bins[lo - 1]! : -1;
    if (upVol < 0 && downVol < 0) break;
    if (upVol >= downVol) {
      hi += 1;
      accumulated += upVol;
    } else {
      lo -= 1;
      accumulated += downVol;
    }
  }

  const rows: VolumeProfileRow[] = [];
  for (let i = 0; i < rowCount; i++) {
    const rowLow = priceLow + i * rowHeight;
    const rowHigh = i === rowCount - 1 ? priceHigh : priceLow + (i + 1) * rowHeight;
    rows.push({
      priceLow: rowLow,
      priceHigh: rowHigh,
      mid: (rowLow + rowHigh) / 2,
      volume: bins[i]!,
      inValueArea: i >= lo && i <= hi,
      isPoc: i === pocIdx,
    });
  }

  return {
    hasVolume: true,
    rows,
    totalVolume,
    maxVolume,
    poc: priceLow + (pocIdx + 0.5) * rowHeight,
    vah: priceLow + (hi + 1) * rowHeight,
    val: priceLow + lo * rowHeight,
    priceHigh,
    priceLow,
    bars: valid.length,
  };
}

function reduceVolume(candles: Candle[]): number {
  return candles.reduce((sum, c) => sum + Math.max(0, c.volume), 0);
}

/** Compact summary used by UI labels and documentation. */
export function profileLevels(profile: VolumeProfileResult): Array<{ key: "POC" | "VAH" | "VAL"; price: number }> {
  if (!profile.hasVolume || profile.poc === null || profile.vah === null || profile.val === null) return [];
  return [
    { key: "POC", price: profile.poc },
    { key: "VAH", price: profile.vah },
    { key: "VAL", price: profile.val },
  ];
}
