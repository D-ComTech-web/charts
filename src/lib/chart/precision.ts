import type { PricePrecision } from "@/store/chart";

/** Resolve the configured precision to fixed digits, or undefined for automatic formatting. */
export function resolvePriceDigits(precision: PricePrecision): number | undefined {
  if (precision === "auto") return undefined;
  const n = Number(precision);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(8, Math.max(0, Math.round(n)));
}

/** Lightweight Charts price format for a fixed precision; auto keeps the engine default. */
export function resolvePriceFormat(precision: PricePrecision): { type: "price"; precision: number; minMove: number } {
  const digits = resolvePriceDigits(precision) ?? 2;
  return { type: "price", precision: digits, minMove: Math.pow(10, -digits) };
}
