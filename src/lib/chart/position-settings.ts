import type { Drawing, DrawingExtra } from "@/store/chart";
import type { LineStyleKind } from "@/lib/drawing-geometry";

/**
 * Long / Short position model matching SLK Radar's position tool
 * (Inputs / Style / Visibility dialog and on-chart rendering, inspected 2026-12-24).
 * Pure data + helpers so the chart renderer, settings dialog and selection toolbar stay in sync.
 */

export const POSITION_STAT_IDS = [
  "tpPriceOffset",
  "tpPercentOffset",
  "tpPips",
  "tpAmount",
  "tpPnl",
  "openPnl",
  "qty",
  "rr",
  "slPriceOffset",
  "slPercentOffset",
  "slPips",
  "slAmount",
  "slPnl",
] as const;

export type PositionStatId = (typeof POSITION_STAT_IDS)[number];

export const POSITION_STAT_LABELS: Record<PositionStatId, string> = {
  tpPriceOffset: "TP price offset",
  tpPercentOffset: "TP percent offset",
  tpPips: "TP pips",
  tpAmount: "TP amount",
  tpPnl: "TP PnL",
  openPnl: "Open/closed PnL",
  qty: "Qty",
  rr: "Risk/reward ratio",
  slPriceOffset: "SL price offset",
  slPercentOffset: "SL percent offset",
  slPips: "SL pips",
  slAmount: "SL amount",
  slPnl: "SL PnL",
};

/** SLK's default Stats selection: everything except the two PnL offsets. */
export const DEFAULT_POSITION_STATS: readonly PositionStatId[] = POSITION_STAT_IDS.filter((id) => id !== "tpPnl" && id !== "slPnl");

export const POSITION_STAT_SIZE = 12;
export const POSITION_FONT_SIZES = [10, 11, 12, 14, 16] as const;
export const POSITION_LINE_WIDTHS = [1, 2, 3, 4] as const;
export const POSITION_QTY_PRECISIONS = [0, 1, 2, 3, 4] as const;

export type PositionRiskUnit = "percent" | "fixed";

export interface PositionSettings {
  // Inputs
  accountSize: number;
  lotSize: number;
  risk: number;
  riskUnit: PositionRiskUnit;
  leverage: number;
  qtyPrecision: number;
  // Style
  linesColor: string;
  lineWidth: number;
  lineStyle: LineStyleKind;
  stopColor: string;
  targetColor: string;
  textColor: string;
  fontSize: number;
  stats: PositionStatId[];
  compactStats: boolean;
  alwaysShowStats: boolean;
  showTradeArrow: boolean;
  showPriceLabels: boolean;
  /** Legacy master switch from the first position build; kept so old saved drawings stay silent when turned off. */
  showStats: boolean;
}

export const DEFAULT_POSITION_LINES = "#787b86";
export const DEFAULT_POSITION_STOP = "#f23645";
export const DEFAULT_POSITION_TARGET = "#089981";
export const DEFAULT_POSITION_TEXT = "#ffffff";

export function defaultPositionSettings(): PositionSettings {
  return {
    accountSize: 1000,
    lotSize: 100000,
    risk: 25,
    riskUnit: "percent",
    leverage: 10000,
    qtyPrecision: 2,
    linesColor: DEFAULT_POSITION_LINES,
    lineWidth: 1,
    lineStyle: "solid",
    stopColor: DEFAULT_POSITION_STOP,
    targetColor: DEFAULT_POSITION_TARGET,
    textColor: DEFAULT_POSITION_TEXT,
    fontSize: POSITION_STAT_SIZE,
    stats: [...DEFAULT_POSITION_STATS],
    compactStats: false,
    alwaysShowStats: false,
    showTradeArrow: true,
    showPriceLabels: true,
    showStats: true,
  };
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function colorOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function clampNum(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Merge persisted (possibly partial or legacy) position data over the SLK defaults. */
export function resolvePositionSettings(drawing: Pick<Drawing, "extra">): PositionSettings {
  const base = defaultPositionSettings();
  const raw = drawing.extra?.position as Partial<PositionSettings> | undefined;
  if (!raw || typeof raw !== "object") return base;
  const storedStats = Array.isArray(raw.stats) ? raw.stats : null;
  const stats = storedStats ? storedStats.filter((id): id is PositionStatId => (POSITION_STAT_IDS as readonly string[]).includes(id)) : base.stats;
  const precision = Math.round(clampNum(finiteOr(raw.qtyPrecision, base.qtyPrecision), 0, 4));
  return {
    accountSize: Math.max(0, finiteOr(raw.accountSize, base.accountSize)),
    lotSize: Math.max(0, finiteOr(raw.lotSize, base.lotSize)),
    risk: Math.max(0, finiteOr(raw.risk, base.risk)),
    riskUnit: raw.riskUnit === "fixed" ? "fixed" : "percent",
    leverage: Math.max(0, finiteOr(raw.leverage, base.leverage)),
    qtyPrecision: precision,
    linesColor: colorOr(raw.linesColor, base.linesColor),
    lineWidth: Math.round(clampNum(finiteOr(raw.lineWidth, base.lineWidth), 1, 4)),
    lineStyle: raw.lineStyle === "dashed" || raw.lineStyle === "dotted" ? raw.lineStyle : "solid",
    stopColor: colorOr(raw.stopColor, base.stopColor),
    targetColor: colorOr(raw.targetColor, base.targetColor),
    textColor: colorOr(raw.textColor, base.textColor),
    fontSize: Math.round(clampNum(finiteOr(raw.fontSize, base.fontSize), 8, 24)),
    stats,
    compactStats: Boolean(raw.compactStats),
    alwaysShowStats: Boolean(raw.alwaysShowStats),
    showTradeArrow: raw.showTradeArrow ?? base.showTradeArrow,
    showPriceLabels: raw.showPriceLabels ?? base.showPriceLabels,
    showStats: raw.showStats ?? base.showStats,
  };
}

export function isPositionKind(kind: Drawing["kind"]): boolean {
  return kind === "long" || kind === "short";
}

/** SLK's rule of thumb when the instrument class is unknown: 1 pip = 0.0001 on a 1.x FX pair. */
export function defaultPipSizeForPrice(price: number): number {
  const abs = Math.abs(price);
  if (!Number.isFinite(abs) || abs === 0) return 0.0001;
  if (abs >= 500) return 1;
  if (abs >= 50) return 0.01;
  if (abs >= 5) return 0.01;
  if (abs >= 1) return 0.0001;
  return 0.00001;
}

export function priceDigitsForPip(pipSize: number): number {
  if (!Number.isFinite(pipSize) || pipSize <= 0) return 5;
  return clampNum(Math.ceil(-Math.log10(pipSize)) + 1, 2, 8);
}

export interface PositionMetricsInput {
  isLong: boolean;
  entry: number;
  stop: number;
  target: number;
  settings: PositionSettings;
  currentPrice?: number | null;
  pipSize?: number;
}

export interface PositionMetrics {
  isLong: boolean;
  entry: number;
  stop: number;
  target: number;
  pipSize: number;
  priceDigits: number;
  stopDistance: number;
  targetDistance: number;
  stopPips: number;
  targetPips: number;
  stopPercent: number;
  targetPercent: number;
  rr: number;
  riskAmount: number;
  qty: number;
  amountAtTarget: number;
  amountAtStop: number;
  openPnl: number | null;
  stopOnWrongSide: boolean;
}

export function computePositionMetrics({ isLong, entry, stop, target, settings, currentPrice, pipSize }: PositionMetricsInput): PositionMetrics {
  const dir = isLong ? 1 : -1;
  const stopDistance = Math.abs(entry - stop);
  const targetDistance = Math.abs(target - entry);
  const pip = pipSize && pipSize > 0 ? pipSize : defaultPipSizeForPrice(entry);
  const stopOnWrongSide = stopDistance <= 1e-12 || (stop - entry) * dir >= 0;
  const riskAmount = settings.riskUnit === "percent" ? (settings.accountSize * settings.risk) / 100 : settings.risk;
  const unitRisk = stopDistance * settings.lotSize;
  const rawQty = unitRisk > 0 ? riskAmount / unitRisk : 0;
  const factor = 10 ** settings.qtyPrecision;
  const qty = Number.isFinite(rawQty) ? Math.round(rawQty * factor) / factor : 0;
  const priceMove = currentPrice !== null && currentPrice !== undefined && Number.isFinite(currentPrice) ? (currentPrice - entry) * dir : null;
  return {
    isLong,
    entry,
    stop,
    target,
    pipSize: pip,
    priceDigits: priceDigitsForPip(pip),
    stopDistance,
    targetDistance,
    stopPips: stopDistance / pip,
    targetPips: targetDistance / pip,
    stopPercent: entry !== 0 ? (stopDistance / Math.abs(entry)) * 100 : 0,
    targetPercent: entry !== 0 ? (targetDistance / Math.abs(entry)) * 100 : 0,
    rr: stopDistance > 0 ? targetDistance / stopDistance : 0,
    riskAmount,
    qty,
    amountAtTarget: settings.accountSize + targetDistance * settings.lotSize * rawQty,
    amountAtStop: settings.accountSize - stopDistance * settings.lotSize * rawQty,
    openPnl: priceMove,
    stopOnWrongSide,
  };
}

/** Target price from the entry anchor, stop anchor and R:R multiple. */
export function targetPriceFor(isLong: boolean, entry: number, stop: number, rr: number): number {
  const risk = Math.abs(entry - stop);
  return isLong ? entry + rr * risk : entry - rr * risk;
}

function trimNumber(value: number, maxDecimals: number): string {
  if (!Number.isFinite(value)) return "—";
  return String(Number(value.toFixed(maxDecimals)));
}

function formatSigned(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value < 0 ? "−" : value > 0 ? "+" : "";
  return `${sign}${Math.abs(value).toFixed(decimals)}`;
}

export interface PositionStatLine {
  text: string;
  /** True when the line is the pill above the target / below the stop rather than a stats box row. */
  side?: "target" | "stop";
}

function pillSegments(m: PositionMetrics, settings: PositionSettings, side: "target" | "stop"): string[] {
  const prefix = side === "target" ? "tp" : "sl";
  const has = (id: PositionStatId) => settings.stats.includes(id);
  const distance = side === "target" ? m.targetDistance : m.stopDistance;
  const percent = side === "target" ? m.targetPercent : m.stopPercent;
  const pips = side === "target" ? m.targetPips : m.stopPips;
  const amount = side === "target" ? m.amountAtTarget : m.amountAtStop;
  const lead: string[] = [];
  if (has(`${prefix}PriceOffset` as PositionStatId)) lead.push(trimNumber(distance, Math.max(2, m.priceDigits)));
  if (has(`${prefix}PercentOffset` as PositionStatId)) lead.push(`(${percent.toFixed(3)}%)`);
  if (has(`${prefix}Pips` as PositionStatId)) lead.push(`${trimNumber(pips, 1)} pips`);
  // Keep one decimal on pips like SLK ("23.8 pips") even when the value is whole.
  if (has(`${prefix}Pips` as PositionStatId) && lead.length > 0) {
    const idx = lead.length - 1;
    lead[idx] = `${pips.toFixed(1)} pips`;
  }
  const rest: string[] = [];
  if (has(`${prefix}Amount` as PositionStatId)) rest.push(`Amount: ${trimNumber(amount, 2)}`);
  if (has(`${prefix}Pnl` as PositionStatId)) rest.push(`PnL: ${formatSigned(side === "target" ? distance : -distance, Math.max(2, m.priceDigits))}`);
  const head = lead.join(" ");
  if (!head) return rest;
  return [head, ...rest];
}

/** SLK's "Target: 0.00238 (0.222%) 23.8 pips, Amount: 1250" pill for the target or stop side. */
export function formatPositionPill(m: PositionMetrics, settings: PositionSettings, side: "target" | "stop"): string {
  const name = side === "target" ? "Target" : "Stop";
  const segments = pillSegments(m, settings, side);
  if (segments.length === 0) return "";
  return `${name}: ${segments.join(", ")}`;
}

/**
 * Rows inside the coloured stats box. Default (non-compact) mirrors SLK:
 * line 1 "Open PnL: −0.00232, Qty: 1.05", line 2 "Risk/reward ratio: 1", plus optional TP/SL PnL rows.
 */
export function buildPositionStatLines(m: PositionMetrics, settings: PositionSettings): string[] {
  // The SLK Stats list is the single source of truth (the legacy showStats switch is retired).
  const has = (id: PositionStatId) => settings.stats.includes(id);
  const decimals = Math.max(2, m.priceDigits);
  const money = (value: number) => trimNumber(value, 2);
  const row1: string[] = [];
  if (has("openPnl") && m.openPnl !== null) row1.push(`Open PnL: ${formatSigned(m.openPnl, decimals)}`);
  if (has("qty")) row1.push(`Qty: ${m.qty.toFixed(settings.qtyPrecision)}`);
  const rest: string[] = [];
  if (has("rr")) rest.push(`Risk/reward ratio: ${trimNumber(m.rr, 2)}`);
  if (has("tpPnl")) rest.push(`TP PnL: ${formatSigned(m.targetDistance, decimals)}`);
  if (has("slPnl")) rest.push(`SL PnL: ${formatSigned(-m.stopDistance, decimals)}`);
  if (settings.compactStats) {
    const all = [...row1, ...rest];
    return all.length > 0 ? [all.join(", ")] : [];
  }
  const first = row1.join(", ");
  return [first, ...rest].filter(Boolean);
}

/** Human summary used in the settings dialog footnote, SLK's "1 pip = 0.0001 on EURUSD…" line. */
export function positionFootnote(pipSize: number): string {
  const pip = Number.isFinite(pipSize) && pipSize > 0 ? String(Number(pipSize.toFixed(8))) : "0.0001";
  return `1 pip = ${pip} on this chart. Amounts are in the currency this market is priced in. Qty is the market's own units divided by the lot size, so with the lot size at the contract size it is in lots. Open/closed PnL is the price move for one unit.`;
}

export type PositionExtra = NonNullable<DrawingExtra["position"]>;
