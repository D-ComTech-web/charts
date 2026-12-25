import type { AssetClass, Instrument, ProviderId } from "../types";

interface Seed {
  symbol: string;
  display?: string;
  name: string;
  assetClass?: AssetClass;
  /** Shared canonical key used by provider routing/failover (same underlying instrument only). */
  routeKey?: string;
}

const BINANCE_SEED: Seed[] = [
  { symbol: "BTCUSDT", name: "Bitcoin / TetherUS", routeKey: "CRYPTO:BTCUSDT" },
  { symbol: "ETHUSDT", name: "Ethereum / TetherUS", routeKey: "CRYPTO:ETHUSDT" },
  { symbol: "SOLUSDT", name: "Solana / TetherUS", routeKey: "CRYPTO:SOLUSDT" },
  { symbol: "BNBUSDT", name: "BNB / TetherUS", routeKey: "CRYPTO:BNBUSDT" },
  { symbol: "XRPUSDT", name: "XRP / TetherUS", routeKey: "CRYPTO:XRPUSDT" },
  { symbol: "ADAUSDT", name: "Cardano / TetherUS", routeKey: "CRYPTO:ADAUSDT" },
  { symbol: "DOGEUSDT", name: "Dogecoin / TetherUS", routeKey: "CRYPTO:DOGEUSDT" },
  { symbol: "AVAXUSDT", name: "Avalanche / TetherUS", routeKey: "CRYPTO:AVAXUSDT" },
  { symbol: "LINKUSDT", name: "Chainlink / TetherUS", routeKey: "CRYPTO:LINKUSDT" },
  { symbol: "DOTUSDT", name: "Polkadot / TetherUS", routeKey: "CRYPTO:DOTUSDT" },
  { symbol: "LTCUSDT", name: "Litecoin / TetherUS", routeKey: "CRYPTO:LTCUSDT" },
  { symbol: "BCHUSDT", name: "Bitcoin Cash / TetherUS", routeKey: "CRYPTO:BCHUSDT" },
  { symbol: "TRXUSDT", name: "TRON / TetherUS", routeKey: "CRYPTO:TRXUSDT" },
  { symbol: "ATOMUSDT", name: "Cosmos / TetherUS", routeKey: "CRYPTO:ATOMUSDT" },
  { symbol: "NEARUSDT", name: "NEAR Protocol / TetherUS", routeKey: "CRYPTO:NEARUSDT" },
  { symbol: "APTUSDT", name: "Aptos / TetherUS", routeKey: "CRYPTO:APTUSDT" },
  { symbol: "ARBUSDT", name: "Arbitrum / TetherUS", routeKey: "CRYPTO:ARBUSDT" },
  { symbol: "OPUSDT", name: "Optimism / TetherUS", routeKey: "CRYPTO:OPUSDT" },
  { symbol: "SUIUSDT", name: "Sui / TetherUS", routeKey: "CRYPTO:SUIUSDT" },
  { symbol: "FILUSDT", name: "Filecoin / TetherUS", routeKey: "CRYPTO:FILUSDT" },
  { symbol: "UNIUSDT", name: "Uniswap / TetherUS", routeKey: "CRYPTO:UNIUSDT" },
  { symbol: "AAVEUSDT", name: "Aave / TetherUS", routeKey: "CRYPTO:AAVEUSDT" },
  { symbol: "ETCUSDT", name: "Ethereum Classic / TetherUS", routeKey: "CRYPTO:ETCUSDT" },
  { symbol: "XLMUSDT", name: "Stellar / TetherUS", routeKey: "CRYPTO:XLMUSDT" },
];

/**
 * OANDA v20 candidate catalog. OANDA's own /v3/accounts/{id}/instruments response is the source
 * of truth at runtime; these seeds cover the requested pairs/metals and share canonical routeKeys
 * with the other providers so provider selection and comparison line up.
 */
const OANDA_SEED: Seed[] = [
  { symbol: "EUR_USD", display: "EUR/USD", name: "Euro / US Dollar", assetClass: "forex", routeKey: "FX:EURUSD" },
  { symbol: "GBP_USD", display: "GBP/USD", name: "British Pound / US Dollar", assetClass: "forex", routeKey: "FX:GBPUSD" },
  { symbol: "USD_JPY", display: "USD/JPY", name: "US Dollar / Japanese Yen", assetClass: "forex", routeKey: "FX:USDJPY" },
  { symbol: "USD_CHF", display: "USD/CHF", name: "US Dollar / Swiss Franc", assetClass: "forex", routeKey: "FX:USDCHF" },
  { symbol: "AUD_USD", display: "AUD/USD", name: "Australian Dollar / US Dollar", assetClass: "forex", routeKey: "FX:AUDUSD" },
  { symbol: "NZD_USD", display: "NZD/USD", name: "New Zealand Dollar / US Dollar", assetClass: "forex", routeKey: "FX:NZDUSD" },
  { symbol: "USD_CAD", display: "USD/CAD", name: "US Dollar / Canadian Dollar", assetClass: "forex", routeKey: "FX:USDCAD" },
  { symbol: "EUR_GBP", display: "EUR/GBP", name: "Euro / British Pound", assetClass: "forex", routeKey: "FX:EURGBP" },
  { symbol: "EUR_JPY", display: "EUR/JPY", name: "Euro / Japanese Yen", assetClass: "forex", routeKey: "FX:EURJPY" },
  { symbol: "GBP_JPY", display: "GBP/JPY", name: "British Pound / Japanese Yen", assetClass: "forex", routeKey: "FX:GBPJPY" },
  { symbol: "AUD_JPY", display: "AUD/JPY", name: "Australian Dollar / Japanese Yen", assetClass: "forex", routeKey: "FX:AUDJPY" },
  { symbol: "XAU_USD", display: "XAU/USD", name: "Gold / US Dollar", assetClass: "commodities", routeKey: "METAL:XAUUSD" },
  { symbol: "XAG_USD", display: "XAG/USD", name: "Silver / US Dollar", assetClass: "commodities", routeKey: "METAL:XAGUSD" },
];

/**
 * FXCM public candle archive covers FX pairs only (verified: XAUUSD/XAGUSD/US30/SPX500 return 404
 * from candledata.fxcorporate.com). Metals come from OANDA instead.
 */
const FXCM_SEED: Seed[] = [
  { symbol: "EURUSD", display: "EUR/USD", name: "Euro / US Dollar", assetClass: "forex", routeKey: "FX:EURUSD" },
  { symbol: "GBPUSD", display: "GBP/USD", name: "British Pound / US Dollar", assetClass: "forex", routeKey: "FX:GBPUSD" },
  { symbol: "USDJPY", display: "USD/JPY", name: "US Dollar / Japanese Yen", assetClass: "forex", routeKey: "FX:USDJPY" },
  { symbol: "USDCHF", display: "USD/CHF", name: "US Dollar / Swiss Franc", assetClass: "forex", routeKey: "FX:USDCHF" },
  { symbol: "AUDUSD", display: "AUD/USD", name: "Australian Dollar / US Dollar", assetClass: "forex", routeKey: "FX:AUDUSD" },
  { symbol: "NZDUSD", display: "NZD/USD", name: "New Zealand Dollar / US Dollar", assetClass: "forex", routeKey: "FX:NZDUSD" },
  { symbol: "USDCAD", display: "USD/CAD", name: "US Dollar / Canadian Dollar", assetClass: "forex", routeKey: "FX:USDCAD" },
  { symbol: "EURGBP", display: "EUR/GBP", name: "Euro / British Pound", assetClass: "forex", routeKey: "FX:EURGBP" },
  { symbol: "EURJPY", display: "EUR/JPY", name: "Euro / Japanese Yen", assetClass: "forex", routeKey: "FX:EURJPY" },
  { symbol: "GBPJPY", display: "GBP/JPY", name: "British Pound / Japanese Yen", assetClass: "forex", routeKey: "FX:GBPJPY" },
  { symbol: "AUDJPY", display: "AUD/JPY", name: "Australian Dollar / Japanese Yen", assetClass: "forex", routeKey: "FX:AUDJPY" },
];

const YAHOO_SEED: Seed[] = [
  { symbol: "EURUSD=X", display: "EURUSD", name: "Euro / US Dollar", assetClass: "forex", routeKey: "FX:EURUSD" },
  { symbol: "GBPUSD=X", display: "GBPUSD", name: "British Pound / US Dollar", assetClass: "forex", routeKey: "FX:GBPUSD" },
  { symbol: "USDJPY=X", display: "USDJPY", name: "US Dollar / Japanese Yen", assetClass: "forex", routeKey: "FX:USDJPY" },
  { symbol: "AUDUSD=X", display: "AUDUSD", name: "Australian Dollar / US Dollar", assetClass: "forex", routeKey: "FX:AUDUSD" },
  { symbol: "USDCAD=X", display: "USDCAD", name: "US Dollar / Canadian Dollar", assetClass: "forex", routeKey: "FX:USDCAD" },
  { symbol: "USDCHF=X", display: "USDCHF", name: "US Dollar / Swiss Franc", assetClass: "forex", routeKey: "FX:USDCHF" },
  { symbol: "NZDUSD=X", display: "NZDUSD", name: "New Zealand Dollar / US Dollar", assetClass: "forex", routeKey: "FX:NZDUSD" },
  { symbol: "EURGBP=X", display: "EURGBP", name: "Euro / British Pound", assetClass: "forex", routeKey: "FX:EURGBP" },
  { symbol: "GC=F", display: "XAUUSD", name: "Gold Futures (COMEX)", assetClass: "commodities", routeKey: "FUT:GC=F" },
  { symbol: "SI=F", display: "XAGUSD", name: "Silver Futures (COMEX)", assetClass: "commodities", routeKey: "FUT:SI=F" },
  { symbol: "CL=F", display: "USOIL", name: "Crude Oil WTI Futures", assetClass: "commodities", routeKey: "FUT:CL=F" },
  { symbol: "NG=F", display: "NGAS", name: "Natural Gas Futures", assetClass: "commodities", routeKey: "FUT:NG=F" },
  { symbol: "HG=F", display: "COPPER", name: "Copper Futures", assetClass: "commodities", routeKey: "FUT:HG=F" },
  { symbol: "^GSPC", display: "SPX", name: "S&P 500 Index", assetClass: "indices", routeKey: "INDEX:SPX" },
  { symbol: "^NDX", display: "NDX", name: "Nasdaq 100 Index", assetClass: "indices", routeKey: "INDEX:NDX" },
  { symbol: "^DJI", display: "DJI", name: "Dow Jones Industrial Average", assetClass: "indices", routeKey: "INDEX:DJI" },
  { symbol: "^FTSE", display: "FTSE100", name: "FTSE 100 Index", assetClass: "indices", routeKey: "INDEX:FTSE100" },
  { symbol: "^GDAXI", display: "DAX", name: "DAX Index", assetClass: "indices", routeKey: "INDEX:DAX" },
  { symbol: "^N225", display: "N225", name: "Nikkei 225 Index", assetClass: "indices", routeKey: "INDEX:N225" },
  { symbol: "AAPL", name: "Apple Inc.", assetClass: "stocks", routeKey: "EQUITY:AAPL" },
  { symbol: "MSFT", name: "Microsoft Corporation", assetClass: "stocks", routeKey: "EQUITY:MSFT" },
  { symbol: "NVDA", name: "NVIDIA Corporation", assetClass: "stocks", routeKey: "EQUITY:NVDA" },
  { symbol: "TSLA", name: "Tesla, Inc.", assetClass: "stocks", routeKey: "EQUITY:TSLA" },
  { symbol: "AMZN", name: "Amazon.com, Inc.", assetClass: "stocks", routeKey: "EQUITY:AMZN" },
  { symbol: "GOOGL", name: "Alphabet Inc.", assetClass: "stocks", routeKey: "EQUITY:GOOGL" },
  { symbol: "META", name: "Meta Platforms, Inc.", assetClass: "stocks", routeKey: "EQUITY:META" },
  { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", assetClass: "stocks", routeKey: "EQUITY:SPY" },
  { symbol: "QQQ", name: "Invesco QQQ Trust", assetClass: "stocks", routeKey: "EQUITY:QQQ" },
];

/**
 * Yahoo Finance crypto listings. Delayed composite USD prices, used only as an explicit
 * alternative to Binance (never for automatic routing). Shared routeKeys let the chart switch
 * source per instrument and let the comparison tool show Binance live vs Yahoo delayed.
 */
const YAHOO_CRYPTO_SEED: Seed[] = [
  { symbol: "BTC-USD", display: "BTC/USD", name: "Bitcoin / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:BTCUSDT" },
  { symbol: "ETH-USD", display: "ETH/USD", name: "Ethereum / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:ETHUSDT" },
  { symbol: "SOL-USD", display: "SOL/USD", name: "Solana / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:SOLUSDT" },
  { symbol: "BNB-USD", display: "BNB/USD", name: "BNB / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:BNBUSDT" },
  { symbol: "XRP-USD", display: "XRP/USD", name: "XRP / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:XRPUSDT" },
  { symbol: "ADA-USD", display: "ADA/USD", name: "Cardano / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:ADAUSDT" },
  { symbol: "DOGE-USD", display: "DOGE/USD", name: "Dogecoin / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:DOGEUSDT" },
  { symbol: "AVAX-USD", display: "AVAX/USD", name: "Avalanche / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:AVAXUSDT" },
  { symbol: "LINK-USD", display: "LINK/USD", name: "Chainlink / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:LINKUSDT" },
  { symbol: "DOT-USD", display: "DOT/USD", name: "Polkadot / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:DOTUSDT" },
  { symbol: "LTC-USD", display: "LTC/USD", name: "Litecoin / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:LTCUSDT" },
  { symbol: "BCH-USD", display: "BCH/USD", name: "Bitcoin Cash / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:BCHUSDT" },
  { symbol: "TRX-USD", display: "TRX/USD", name: "TRON / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:TRXUSDT" },
  { symbol: "ATOM-USD", display: "ATOM/USD", name: "Cosmos / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:ATOMUSDT" },
  { symbol: "NEAR-USD", display: "NEAR/USD", name: "NEAR Protocol / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:NEARUSDT" },
  { symbol: "APT21794-USD", display: "APT/USD", name: "Aptos / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:APTUSDT" },
  { symbol: "ARB11841-USD", display: "ARB/USD", name: "Arbitrum / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:ARBUSDT" },
  { symbol: "OP-USD", display: "OP/USD", name: "Optimism / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:OPUSDT" },
  { symbol: "SUI20947-USD", display: "SUI/USD", name: "Sui / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:SUIUSDT" },
  { symbol: "FIL-USD", display: "FIL/USD", name: "Filecoin / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:FILUSDT" },
  { symbol: "UNI7083-USD", display: "UNI/USD", name: "Uniswap / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:UNIUSDT" },
  { symbol: "AAVE-USD", display: "AAVE/USD", name: "Aave / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:AAVEUSDT" },
  { symbol: "ETC-USD", display: "ETC/USD", name: "Ethereum Classic / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:ETCUSDT" },
  { symbol: "XLM-USD", display: "XLM/USD", name: "Stellar / US Dollar", assetClass: "crypto", routeKey: "CRYPTO:XLMUSDT" },
];

/**
 * Twelve Data catalog. Only routeKeys that represent the same underlying instrument as a
 * Yahoo entry are shared; spot metals (XAU/USD) are NOT mapped to COMEX futures (GC=F).
 */
const TWELVEDATA_SEED: Seed[] = [
  { symbol: "EUR/USD", display: "EUR/USD", name: "Euro / US Dollar", assetClass: "forex", routeKey: "FX:EURUSD" },
  { symbol: "GBP/USD", display: "GBP/USD", name: "British Pound / US Dollar", assetClass: "forex", routeKey: "FX:GBPUSD" },
  { symbol: "USD/JPY", display: "USD/JPY", name: "US Dollar / Japanese Yen", assetClass: "forex", routeKey: "FX:USDJPY" },
  { symbol: "AUD/USD", display: "AUD/USD", name: "Australian Dollar / US Dollar", assetClass: "forex", routeKey: "FX:AUDUSD" },
  { symbol: "USD/CAD", display: "USD/CAD", name: "US Dollar / Canadian Dollar", assetClass: "forex", routeKey: "FX:USDCAD" },
  { symbol: "USD/CHF", display: "USD/CHF", name: "US Dollar / Swiss Franc", assetClass: "forex", routeKey: "FX:USDCHF" },
  { symbol: "NZD/USD", display: "NZD/USD", name: "New Zealand Dollar / US Dollar", assetClass: "forex", routeKey: "FX:NZDUSD" },
  { symbol: "EUR/GBP", display: "EUR/GBP", name: "Euro / British Pound", assetClass: "forex", routeKey: "FX:EURGBP" },
  { symbol: "XAU/USD", display: "XAU/USD", name: "Gold Spot / US Dollar", assetClass: "commodities", routeKey: "METAL:XAUUSD" },
  { symbol: "XAG/USD", display: "XAG/USD", name: "Silver Spot / US Dollar", assetClass: "commodities", routeKey: "METAL:XAGUSD" },
  { symbol: "WTI/USD", display: "WTI/USD", name: "Crude Oil WTI Spot / US Dollar", assetClass: "commodities", routeKey: "CMDTY:WTI" },
  { symbol: "AAPL", name: "Apple Inc.", assetClass: "stocks", routeKey: "EQUITY:AAPL" },
  { symbol: "MSFT", name: "Microsoft Corporation", assetClass: "stocks", routeKey: "EQUITY:MSFT" },
  { symbol: "NVDA", name: "NVIDIA Corporation", assetClass: "stocks", routeKey: "EQUITY:NVDA" },
  { symbol: "TSLA", name: "Tesla, Inc.", assetClass: "stocks", routeKey: "EQUITY:TSLA" },
  { symbol: "AMZN", name: "Amazon.com, Inc.", assetClass: "stocks", routeKey: "EQUITY:AMZN" },
  { symbol: "GOOGL", name: "Alphabet Inc.", assetClass: "stocks", routeKey: "EQUITY:GOOGL" },
  { symbol: "META", name: "Meta Platforms, Inc.", assetClass: "stocks", routeKey: "EQUITY:META" },
  { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", assetClass: "stocks", routeKey: "EQUITY:SPY" },
  { symbol: "QQQ", name: "Invesco QQQ Trust", assetClass: "stocks", routeKey: "EQUITY:QQQ" },
  { symbol: "SPX", display: "SPX", name: "S&P 500 Index", assetClass: "indices", routeKey: "INDEX:SPX" },
  { symbol: "NDX", display: "NDX", name: "Nasdaq 100 Index", assetClass: "indices", routeKey: "INDEX:NDX" },
  { symbol: "DJI", display: "DJI", name: "Dow Jones Industrial Average", assetClass: "indices", routeKey: "INDEX:DJI" },
];

const DERIV_SEED: Seed[] = [
  { symbol: "R_10", display: "Volatility 10", name: "Volatility 10 Index", assetClass: "synthetic", routeKey: "SYNTH:R_10" },
  { symbol: "R_25", display: "Volatility 25", name: "Volatility 25 Index", assetClass: "synthetic", routeKey: "SYNTH:R_25" },
  { symbol: "R_50", display: "Volatility 50", name: "Volatility 50 Index", assetClass: "synthetic", routeKey: "SYNTH:R_50" },
  { symbol: "R_75", display: "Volatility 75", name: "Volatility 75 Index", assetClass: "synthetic", routeKey: "SYNTH:R_75" },
  { symbol: "R_100", display: "Volatility 100", name: "Volatility 100 Index", assetClass: "synthetic", routeKey: "SYNTH:R_100" },
  { symbol: "1HZ10V", display: "Volatility 10 (1s)", name: "Volatility 10 (1s) Index", assetClass: "synthetic", routeKey: "SYNTH:1HZ10V" },
  { symbol: "1HZ25V", display: "Volatility 25 (1s)", name: "Volatility 25 (1s) Index", assetClass: "synthetic", routeKey: "SYNTH:1HZ25V" },
  { symbol: "1HZ50V", display: "Volatility 50 (1s)", name: "Volatility 50 (1s) Index", assetClass: "synthetic", routeKey: "SYNTH:1HZ50V" },
  { symbol: "1HZ75V", display: "Volatility 75 (1s)", name: "Volatility 75 (1s) Index", assetClass: "synthetic", routeKey: "SYNTH:1HZ75V" },
  { symbol: "1HZ100V", display: "Volatility 100 (1s)", name: "Volatility 100 (1s) Index", assetClass: "synthetic", routeKey: "SYNTH:1HZ100V" },
  { symbol: "BOOM500", display: "Boom 500", name: "Boom 500 Index", assetClass: "synthetic", routeKey: "SYNTH:BOOM500" },
  { symbol: "BOOM1000", display: "Boom 1000", name: "Boom 1000 Index", assetClass: "synthetic", routeKey: "SYNTH:BOOM1000" },
  { symbol: "CRASH500", display: "Crash 500", name: "Crash 500 Index", assetClass: "synthetic", routeKey: "SYNTH:CRASH500" },
  { symbol: "CRASH1000", display: "Crash 1000", name: "Crash 1000 Index", assetClass: "synthetic", routeKey: "SYNTH:CRASH1000" },
];

const DEMO_SEED: Seed[] = [
  { symbol: "DEMO-BTC", display: "BTCUSD (DEMO)", name: "Demo Bitcoin sample series", assetClass: "crypto" },
  { symbol: "DEMO-ETH", display: "ETHUSD (DEMO)", name: "Demo Ethereum sample series", assetClass: "crypto" },
  { symbol: "DEMO-EURUSD", display: "EURUSD (DEMO)", name: "Demo Euro sample series", assetClass: "forex" },
  { symbol: "DEMO-XAUUSD", display: "XAUUSD (DEMO)", name: "Demo Gold sample series", assetClass: "commodities" },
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
    ...(s.routeKey ? { routeKey: s.routeKey } : {}),
  }));
}

export const INSTRUMENTS: Instrument[] = [
  ...build("binance", BINANCE_SEED, "live", "Binance Spot"),
  ...build("oanda", OANDA_SEED, "live", "OANDA v20"),
  ...build("fxcm", FXCM_SEED, "delayed", "FXCM"),
  ...build("deriv", DERIV_SEED, "live", "Deriv Synthetic"),
  ...build("twelvedata", TWELVEDATA_SEED, "live", "Twelve Data"),
  ...build("yahoo", [...YAHOO_SEED, ...YAHOO_CRYPTO_SEED], "delayed", "Yahoo Finance"),
  ...build("demo", DEMO_SEED, "sample", "Local DEMO generator"),
];

export const DEFAULT_BINANCE_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT", "AVAXUSDT"];

export function instrumentsForProvider(provider: ProviderId): Instrument[] {
  return INSTRUMENTS.filter((i) => i.provider === provider);
}

export function findInstrument(provider: ProviderId, symbol: string): Instrument | undefined {
  return INSTRUMENTS.find((i) => i.provider === provider && i.symbol === symbol);
}

/** Find the equivalent instrument in another provider that represents the same underlying market. */
export function findEquivalentInstrument(provider: ProviderId, routeKey: string): Instrument | undefined {
  return INSTRUMENTS.find((i) => i.provider === provider && i.routeKey === routeKey);
}

export function instrumentsByRouteKey(routeKey: string): Instrument[] {
  return INSTRUMENTS.filter((i) => i.routeKey === routeKey);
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

/** Provider-native symbol aliases (e.g. "EUR/USD" → OANDA "EUR_USD", FXCM "EURUSD"). */
function symbolAliases(provider: ProviderId, raw: string): string[] {
  const s = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (s.includes("/")) {
    const [base, quote] = s.split("/");
    if (!base || !quote) return [];
    if (provider === "oanda") return [`${base}_${quote}`];
    if (provider === "fxcm") return [`${base}${quote}`];
    return [`${base}/${quote}`];
  }
  if (provider === "oanda" && /^[A-Z]{3}_?[A-Z]{3}$/.test(s)) return [s.includes("_") ? s.replace("_", "") : `${s.slice(0, 3)}_${s.slice(3)}`];
  if (provider === "fxcm") return [s.replace("_", "")];
  return [];
}

export function normalizeInstrumentSymbol(provider: ProviderId, raw: string): string {
  const s = raw.trim();
  const direct = findInstrument(provider, s) ?? findInstrument(provider, s.toUpperCase());
  if (direct) return direct.symbol;
  for (const alias of symbolAliases(provider, s)) {
    const found = findInstrument(provider, alias);
    if (found) return found.symbol;
  }
  return s;
}

export const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  crypto: "Crypto",
  forex: "Forex",
  stocks: "Stocks",
  indices: "Indices",
  commodities: "Commodities",
  synthetic: "Synthetic indices",
};
