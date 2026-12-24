import type { AssetClass, Candle } from "./types";

export type RiskMode = "percent" | "fixed";
export type StopMode = "pips" | "prices";

export interface LotSizeInput {
  balance: number;
  riskValue: number;
  riskMode: RiskMode;
  stopValue: number;
  stopMode: StopMode;
  contractSize: number;
  pipSize: number;
}

export interface LotSizeResult {
  riskAmount: number;
  stopDistance: number;
  lotSize: number;
  positionUnits: number;
}

/** Approximate pip size by asset class, following SLK's "1 pip = 1.0 on BTCUSDT" convention for crypto. */
export function pipSizeForAssetClass(assetClass: AssetClass | undefined): number {
  switch (assetClass) {
    case "forex":
      return 0.0001;
    case "crypto":
      return 1;
    case "stocks":
      return 0.01;
    case "indices":
      return 1;
    case "commodities":
      return 0.1;
    default:
      return 1;
  }
}

export function formatPipSize(pipSize: number): string {
  if (!Number.isFinite(pipSize) || pipSize <= 0) return "—";
  if (pipSize >= 1) return pipSize.toFixed(1);
  return pipSize.toFixed(pipSize < 0.001 ? 5 : 4).replace(/0+$/, "").replace(/\.$/, "");
}

export function unitLabelForSlot(assetClass: AssetClass | undefined, symbol: string): string {
  if (assetClass === "crypto") {
    const base = symbol.replace(/(USDT|USDC|BUSD|USD|BTC|ETH)$/i, "");
    return base || symbol;
  }
  if (assetClass === "forex") return "units";
  if (assetClass === "stocks") return "shares";
  if (assetClass === "indices" || assetClass === "commodities") return "contracts";
  return "units";
}

/**
 * Position size from account balance, risk and stop distance.
 * All values are treated in the instrument's quote/account currency (no FX conversion is applied).
 */
export function calculateLotSize(input: LotSizeInput): LotSizeResult | null {
  const { balance, riskValue, riskMode, stopValue, stopMode, contractSize, pipSize } = input;
  if (![balance, riskValue, stopValue, contractSize, pipSize].every(Number.isFinite)) return null;
  if (balance <= 0 || riskValue <= 0 || stopValue <= 0 || contractSize <= 0 || pipSize <= 0) return null;
  const riskAmount = riskMode === "percent" ? (balance * riskValue) / 100 : riskValue;
  const stopDistance = stopMode === "pips" ? stopValue * pipSize : stopValue;
  if (riskAmount <= 0 || stopDistance <= 0) return null;
  const lotSize = riskAmount / (stopDistance * contractSize);
  if (!Number.isFinite(lotSize) || lotSize <= 0) return null;
  return { riskAmount, stopDistance, lotSize, positionUnits: lotSize * contractSize };
}

export function formatLotSize(lotSize: number): string {
  if (!Number.isFinite(lotSize)) return "—";
  if (lotSize >= 100) return lotSize.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (lotSize >= 1) return lotSize.toLocaleString("en-US", { maximumFractionDigits: 3 });
  if (lotSize >= 0.001) return Number(lotSize.toPrecision(4)).toString();
  return lotSize.toPrecision(3);
}
