import type { AssetClass, Instrument, ProviderId } from "../types";

interface Seed {
  symbol: string;
  display?: string;
  name: string;
  assetClass?: AssetClass;
}

const BINANCE_SEED: Seed[] = [
  { symbol: "BTCUSDT", name: "Bitcoin / TetherUS" },
  { symbol: "ETHUSDT", name: "Ethereum / TetherUS" },
  { symbol: "SOLUSDT", name: "Solana / TetherUS" },
  { symbol: "BNBUSDT", name: "BNB / TetherUS" },
  { symbol: "XRPUSDT", name: "XRP / TetherUS" },
  { symbol: "ADAUSDT", name: "Cardano / TetherUS" },
  { symbol: "DOGEUSDT", name: "Dogecoin / TetherUS" },
  { symbol: "AVAXUSDT", name: "Avalanche / TetherUS" },
  { symbol: "LINKUSDT", name: "Chainlink / TetherUS" },
  { symbol: "DOTUSDT", name: "Polkadot / TetherUS" },
  { symbol: "LTCUSDT", name: "Litecoin / TetherUS" },
  { symbol: "BCHUSDT", name: "Bitcoin Cash / TetherUS" },
  { symbol: "TRXUSDT", name: "TRON / TetherUS" },
  { symbol: "ATOMUSDT", name: "Cosmos / TetherUS" },
  { symbol: "NEARUSDT", name: "NEAR Protocol / TetherUS" },
  { symbol: "APTUSDT", name: "Aptos / TetherUS" },
  { symbol: "ARBUSDT", name: "Arbitrum / TetherUS" },
  { symbol: "OPUSDT", name: "Optimism / TetherUS" },
  { symbol: "SUIUSDT", name: "Sui / TetherUS" },
  { symbol: "FILUSDT", name: "Filecoin / TetherUS" },
  { symbol: "UNIUSDT", name: "Uniswap / TetherUS" },
  { symbol: "AAVEUSDT", name: "Aave / TetherUS" },
  { symbol: "ETCUSDT", name: "Ethereum Classic / TetherUS" },
  { symbol: "XLMUSDT", name: "Stellar / TetherUS" },
];

const YAHOO_SEED: Seed[] = [
  { symbol: "EURUSD=X", display: "EURUSD", name: "Euro / US Dollar", assetClass: "forex" },
  { symbol: "GBPUSD=X", display: "GBPUSD", name: "British Pound / US Dollar", assetClass: "forex" },
  { symbol: "USDJPY=X", display: "USDJPY", name: "US Dollar / Japanese Yen", assetClass: "forex" },
  { symbol: "AUDUSD=X", display: "AUDUSD", name: "Australian Dollar / US Dollar", assetClass: "forex" },
  { symbol: "USDCAD=X", display: "USDCAD", name: "US Dollar / Canadian Dollar", assetClass: "forex" },
  { symbol: "USDCHF=X", display: "USDCHF", name: "US Dollar / Swiss Franc", assetClass: "forex" },
  { symbol: "NZDUSD=X", display: "NZDUSD", name: "New Zealand Dollar / US Dollar", assetClass: "forex" },
  { symbol: "EURGBP=X", display: "EURGBP", name: "Euro / British Pound", assetClass: "forex" },
  { symbol: "GC=F", display: "XAUUSD", name: "Gold Futures", assetClass: "commodities" },
  { symbol: "SI=F", display: "XAGUSD", name: "Silver Futures", assetClass: "commodities" },
  { symbol: "CL=F", display: "USOIL", name: "Crude Oil WTI Futures", assetClass: "commodities" },
  { symbol: "NG=F", display: "NGAS", name: "Natural Gas Futures", assetClass: "commodities" },
  { symbol: "HG=F", display: "COPPER", name: "Copper Futures", assetClass: "commodities" },
  { symbol: "^GSPC", display: "SPX", name: "S&P 500 Index", assetClass: "indices" },
  { symbol: "^NDX", display: "NDX", name: "Nasdaq 100 Index", assetClass: "indices" },
  { symbol: "^DJI", display: "DJI", name: "Dow Jones Industrial Average", assetClass: "indices" },
  { symbol: "^FTSE", display: "FTSE100", name: "FTSE 100 Index", assetClass: "indices" },
  { symbol: "^GDAXI", display: "DAX", name: "DAX Index", assetClass: "indices" },
  { symbol: "^N225", display: "N225", name: "Nikkei 225 Index", assetClass: "indices" },
  { symbol: "AAPL", name: "Apple Inc.", assetClass: "stocks" },
  { symbol: "MSFT", name: "Microsoft Corporation", assetClass: "stocks" },
  { symbol: "NVDA", name: "NVIDIA Corporation", assetClass: "stocks" },
  { symbol: "TSLA", name: "Tesla, Inc.", assetClass: "stocks" },
  { symbol: "AMZN", name: "Amazon.com, Inc.", assetClass: "stocks" },
  { symbol: "GOOGL", name: "Alphabet Inc.", assetClass: "stocks" },
  { symbol: "META", name: "Meta Platforms, Inc.", assetClass: "stocks" },
  { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", assetClass: "stocks" },
  { symbol: "QQQ", name: "Invesco QQQ Trust", assetClass: "stocks" },
];

const DEMO_SEED: Seed[] = [
  { symbol: "DEMO-BTC", display: "BTCUSD (sample)", name: "Sample Bitcoin series", assetClass: "crypto" },
  { symbol: "DEMO-ETH", display: "ETHUSD (sample)", name: "Sample Ethereum series", assetClass: "crypto" },
  { symbol: "DEMO-EURUSD", display: "EURUSD (sample)", name: "Sample Euro series", assetClass: "forex" },
  { symbol: "DEMO-XAUUSD", display: "XAUUSD (sample)", name: "Sample Gold series", assetClass: "commodities" },
];

function build(provider: ProviderId, seed: Seed[], status: Instrument["status"], exchange: string): Instrument[] {
  return seed.map((s) => ({
    symbol: s.symbol,
    display: s.display ?? s.symbol,
    name: s.name,
    provider,
    assetClass: s.assetClass ?? "crypto",
    status,
    exchange,
  }));
}

export const INSTRUMENTS: Instrument[] = [
  ...build("binance", BINANCE_SEED, "live", "Binance Spot"),
  ...build("yahoo", YAHOO_SEED, "delayed", "Yahoo Finance"),
  ...build("demo", DEMO_SEED, "sample", "Local generator"),
];

export const DEFAULT_BINANCE_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT", "AVAXUSDT"];

export function instrumentsForProvider(provider: ProviderId): Instrument[] {
  return INSTRUMENTS.filter((i) => i.provider === provider);
}

export function findInstrument(provider: ProviderId, symbol: string): Instrument | undefined {
  return INSTRUMENTS.find((i) => i.provider === provider && i.symbol === symbol);
}

export function instrumentLabel(provider: ProviderId, symbol: string): string {
  const found = findInstrument(provider, symbol);
  return found?.display ?? symbol;
}

export function searchInstruments(provider: ProviderId | "all", query: string, limit = 30): Instrument[] {
  const q = query.trim().toLowerCase();
  const pool = provider === "all" ? INSTRUMENTS : instrumentsForProvider(provider);
  if (!q) return pool.slice(0, limit);
  return pool
    .filter((i) => i.symbol.toLowerCase().includes(q) || i.display.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || i.assetClass.includes(q))
    .slice(0, limit);
}

export const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  crypto: "Crypto",
  forex: "Forex",
  stocks: "Stocks",
  indices: "Indices",
  commodities: "Commodities",
};
