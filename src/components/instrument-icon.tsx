"use client";

import type { ReactNode } from "react";
import { findInstrument } from "@/lib/market/instruments";
import { cls } from "@/lib/format";
import type { AssetClass, ProviderId } from "@/lib/types";

/**
 * Instrument badge used in the chart legend, tab bar, watchlists, pickers and tables.
 *
 * Lightweight Charts is a pure canvas renderer — it ships no symbol logos. The
 * chart engine only draws candles/series, so any pair icon has to come from the
 * app. Instrument logos are loaded from public logo CDNs (TradingView symbol
 * logo S3 for crypto/stocks/commodities, flagcdn for currency flags, FMP for
 * ETFs) with the local inline-SVG artwork below as an offline/error fallback.
 */

interface InstrumentIconProps {
  provider: ProviderId;
  symbol: string;
  /** Short display label (e.g. EURUSD, BTCUSDT, XAUUSD). Defaults to the catalog entry / symbol. */
  display?: string;
  size?: number;
  className?: string;
}

type BrandMark = {
  bg: string;
  fg?: string;
  glyph?: string;
  squares?: [string, string, string, string];
};

const COINS: Record<string, BrandMark> = {
  BTC: { bg: "#f7931a", glyph: "₿" },
  ETH: { bg: "#627eea", glyph: "Ξ" },
  SOL: { bg: "linear-gradient(135deg,#9945ff,#6d28d9)", glyph: "S" },
  BNB: { bg: "#f3ba2f", fg: "#18181b", glyph: "B" },
  XRP: { bg: "#23292f", glyph: "X" },
  ADA: { bg: "#0033ad", glyph: "A" },
  DOGE: { bg: "#c2a633", fg: "#1c1917", glyph: "Ð" },
  AVAX: { bg: "#e84142", glyph: "A" },
  LINK: { bg: "#2a5ada", glyph: "L" },
  DOT: { bg: "#e6007a", glyph: "D" },
  LTC: { bg: "#345d9d", glyph: "Ł" },
  BCH: { bg: "#8dc351", fg: "#142100", glyph: "B" },
  TRX: { bg: "#ef0027", glyph: "T" },
  ATOM: { bg: "#2e3148", glyph: "A" },
  NEAR: { bg: "#0f0f10", glyph: "N" },
  APT: { bg: "#06f7c2", fg: "#052e26", glyph: "A" },
  ARB: { bg: "#12aaff", glyph: "A" },
  OP: { bg: "#ff0420", glyph: "O" },
  SUI: { bg: "#4da2ff", glyph: "S" },
  FIL: { bg: "#0090ff", glyph: "F" },
  UNI: { bg: "#ff007a", glyph: "U" },
  AAVE: { bg: "#b6509e", glyph: "A" },
  ETC: { bg: "#3ab83a", fg: "#0b1f00", glyph: "E" },
  XLM: { bg: "#7d00ff", glyph: "X" },
};

const STOCKS: Record<string, BrandMark> = {
  AAPL: { bg: "#111318", glyph: "A" },
  MSFT: { bg: "#ffffff", squares: ["#f25022", "#7fba00", "#00a4ef", "#ffb900"] },
  NVDA: { bg: "#76b900", fg: "#102000", glyph: "N" },
  TSLA: { bg: "#e82127", glyph: "T" },
  AMZN: { bg: "#232f3e", fg: "#ff9900", glyph: "A" },
  GOOGL: { bg: "#ffffff", fg: "#4285f4", glyph: "G" },
  META: { bg: "#0866ff", glyph: "M" },
  SPY: { bg: "#b91c1c", glyph: "S" },
  QQQ: { bg: "#6d28d9", glyph: "Q" },
};

const INDICES: Record<string, BrandMark> = {
  SPX: { bg: "#0f172a", glyph: "S" },
  NDX: { bg: "#009cde", glyph: "N" },
  DJI: { bg: "#1d4ed8", glyph: "D" },
  FTSE100: { bg: "#7f1d1d", glyph: "FT" },
  DAX: { bg: "#111827", fg: "#facc15", glyph: "D" },
  N225: { bg: "#bc002d", glyph: "N" },
};

const STOCK_CDN: Record<string, string> = {
  AAPL: "https://s3-symbol-logo.tradingview.com/apple--big.svg",
  MSFT: "https://s3-symbol-logo.tradingview.com/microsoft--big.svg",
  NVDA: "https://s3-symbol-logo.tradingview.com/nvidia--big.svg",
  TSLA: "https://s3-symbol-logo.tradingview.com/tesla--big.svg",
  AMZN: "https://s3-symbol-logo.tradingview.com/amazon--big.svg",
  GOOGL: "https://s3-symbol-logo.tradingview.com/alphabet--big.svg",
  META: "https://s3-symbol-logo.tradingview.com/meta-platforms--big.svg",
  SPY: "https://financialmodelingprep.com/image-stock/SPY.png",
  QQQ: "https://financialmodelingprep.com/image-stock/QQQ.png",
};

const COMMODITY_CDN: Record<string, string> = {
  XAUUSD: "https://s3-symbol-logo.tradingview.com/gold--big.svg",
  XAGUSD: "https://s3-symbol-logo.tradingview.com/silver--big.svg",
  USOIL: "https://s3-symbol-logo.tradingview.com/crude-oil--big.svg",
  NGAS: "https://s3-symbol-logo.tradingview.com/natural-gas--big.svg",
};

function cryptoCdn(base: string): string | null {
  return COINS[base] ? `https://s3-symbol-logo.tradingview.com/crypto/XTVC${base}.svg` : null;
}

const CURRENCY_FLAG: Record<string, string> = {
  EUR: "eu",
  USD: "us",
  GBP: "gb",
  JPY: "jp",
  AUD: "au",
  CAD: "ca",
  CHF: "ch",
  NZD: "nz",
};

function flagCdn(cc: string): string {
  return `https://flagcdn.com/w40/${CURRENCY_FLAG[cc] ?? cc.toLowerCase()}.png`;
}

function CdnImage({ src }: { src: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      draggable={false}
      className="absolute inset-0 h-full w-full object-cover"
      onError={(e) => {
        // Fall back to the local inline-SVG badge underneath when the CDN fails.
        e.currentTarget.style.display = "none";
      }}
    />
  );
}

const COMMODITIES: Record<string, BrandMark> = {
  XAUUSD: { bg: "linear-gradient(135deg,#f7d774,#c8941a)", fg: "#3b2a00", glyph: "Au" },
  XAGUSD: { bg: "linear-gradient(135deg,#e2e8f0,#94a3b8)", fg: "#1f2937", glyph: "Ag" },
  USOIL: { bg: "linear-gradient(135deg,#334155,#0b1220)", glyph: "WTI" },
  NGAS: { bg: "linear-gradient(135deg,#38bdf8,#0369a1)", glyph: "NG" },
  COPPER: { bg: "linear-gradient(135deg,#d97706,#7c2d12)", glyph: "Cu" },
};

function normalize(text: string): string {
  return text
    .toUpperCase()
    .replace(/\(SAMPLE\)/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

const CURRENCIES = new Set(["EUR", "USD", "GBP", "JPY", "AUD", "CAD", "CHF", "NZD"]);

function parsePair(text: string): [string, string] | null {
  const clean = normalize(text);
  if (clean.length === 6 && CURRENCIES.has(clean.slice(0, 3)) && CURRENCIES.has(clean.slice(3))) {
    return [clean.slice(0, 3), clean.slice(3)];
  }
  return null;
}

function UnionJack() {
  return (
    <>
      <rect width="24" height="24" fill="#012169" />
      <path d="M0 0L24 24M24 0L0 24" stroke="#ffffff" strokeWidth="4.8" />
      <path d="M0 0L24 24M24 0L0 24" stroke="#c8102e" strokeWidth="1.8" />
      <path d="M12 0V24M0 12H24" stroke="#ffffff" strokeWidth="7" />
      <path d="M12 0V24M0 12H24" stroke="#c8102e" strokeWidth="4" />
    </>
  );
}

function FlagShape({ cc }: { cc: string }): ReactNode {
  switch (cc) {
    case "EUR":
      return (
        <>
          <rect width="24" height="24" fill="#003399" />
          {Array.from({ length: 8 }).map((_, i) => {
            const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
            return <circle key={i} cx={12 + Math.cos(angle) * 5.4} cy={12 + Math.sin(angle) * 5.4} r="0.95" fill="#ffcc00" />;
          })}
        </>
      );
    case "USD":
      return (
        <>
          <rect width="24" height="24" fill="#ffffff" />
          {Array.from({ length: 7 }).map((_, i) => (
            <rect key={i} x="0" y={i * 3.45} width="24" height="1.7" fill="#b22234" />
          ))}
          <rect width="11" height="12.2" fill="#3c3b6e" />
          {Array.from({ length: 4 }).map((_, row) =>
            Array.from({ length: 4 }).map((__, col) => (
              <circle key={`${row}-${col}`} cx={1.6 + col * 2.55} cy={1.7 + row * 2.85} r="0.55" fill="#ffffff" />
            )),
          )}
        </>
      );
    case "GBP":
      return <UnionJack />;
    case "JPY":
      return (
        <>
          <rect width="24" height="24" fill="#ffffff" />
          <circle cx="12" cy="12" r="6.4" fill="#bc002d" />
        </>
      );
    case "CHF":
      return (
        <>
          <rect width="24" height="24" fill="#d52b1e" />
          <rect x="10" y="5" width="4" height="14" fill="#ffffff" />
          <rect x="5" y="10" width="14" height="4" fill="#ffffff" />
        </>
      );
    case "CAD":
      return (
        <>
          <rect width="24" height="24" fill="#ffffff" />
          <rect x="0" y="0" width="5" height="24" fill="#d52b1e" />
          <rect x="19" y="0" width="5" height="24" fill="#d52b1e" />
          <polygon
            points="12,6.5 13.4,9.7 16,9.3 14.4,11.8 16.3,13.8 13.6,13.6 12.4,17 11.6,17 10.4,13.6 7.7,13.8 9.6,11.8 8,9.3 10.6,9.7"
            fill="#d52b1e"
          />
        </>
      );
    case "AUD":
      return (
        <>
          <rect width="24" height="24" fill="#00247d" />
          <svg x="0" y="0" width="12" height="12" viewBox="0 0 24 24">
            <UnionJack />
          </svg>
          <circle cx="18" cy="6" r="1.2" fill="#ffffff" />
          <circle cx="20.5" cy="11" r="1" fill="#ffffff" />
          <circle cx="17" cy="13.5" r="1.1" fill="#ffffff" />
          <circle cx="19.5" cy="18.5" r="1.2" fill="#ffffff" />
          <circle cx="14.5" cy="18" r="0.8" fill="#ffffff" />
        </>
      );
    case "NZD":
      return (
        <>
          <rect width="24" height="24" fill="#00247d" />
          <svg x="0" y="0" width="12" height="12" viewBox="0 0 24 24">
            <UnionJack />
          </svg>
          {[
            [18, 7],
            [20.5, 12],
            [16, 14],
            [19.5, 18.5],
          ].map(([cx, cy]) => (
            <g key={`${cx}-${cy}`}>
              <circle cx={cx} cy={cy} r="1.9" fill="#ffffff" />
              <circle cx={cx} cy={cy} r="1.2" fill="#cc142b" />
            </g>
          ))}
        </>
      );
    default:
      return <rect width="24" height="24" fill="#64748b" />;
  }
}

function Flag({ cc }: { cc: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-full w-full" aria-hidden="true">
      <FlagShape cc={cc} />
    </svg>
  );
}

function glyphFontSize(glyph: string, size: number): number {
  if (glyph.length >= 3) return size * 0.3;
  if (glyph.length === 2) return size * 0.4;
  return size * 0.52;
}

function BrandBadge({
  mark,
  size,
  cdn,
  shape = "circle",
}: {
  mark: BrandMark;
  size: number;
  cdn?: string | null;
  shape?: "circle" | "square";
}) {
  return (
    <span
      className={cls(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden ring-1 ring-black/10",
        shape === "circle" ? "rounded-full" : "rounded-[22%]",
      )}
      style={{ width: size, height: size, background: mark.bg, color: mark.fg ?? "#ffffff" }}
      aria-hidden="true"
    >
      {mark.squares ? (
        <span className="grid grid-cols-2 gap-[1.5px]" style={{ width: size * 0.56, height: size * 0.56 }}>
          {mark.squares.map((c) => (
            <span key={c} className="rounded-[1px]" style={{ background: c }} />
          ))}
        </span>
      ) : (
        <span
          className="leading-none"
          style={{ fontFamily: "Arial, Helvetica, sans-serif", fontWeight: 700, fontSize: glyphFontSize(mark.glyph ?? "", size) }}
        >
          {mark.glyph}
        </span>
      )}
      {cdn ? <CdnImage src={cdn} /> : null}
    </span>
  );
}

function inferAssetClass(provider: ProviderId, text: string): AssetClass {
  const clean = normalize(text);
  if (parsePair(clean)) return "forex";
  if (provider === "binance") return "crypto";
  if (provider === "deriv") return "synthetic";
  if (COMMODITIES[clean]) return "commodities";
  if (INDICES[clean]) return "indices";
  if (STOCKS[clean]) return "stocks";
  return provider === "demo" ? "crypto" : "stocks";
}

export function InstrumentIcon({ provider, symbol, display, size = 22, className }: InstrumentIconProps) {
  const inst = findInstrument(provider, symbol);
  const text = display ?? inst?.display ?? symbol;
  const clean = normalize(text);
  const assetClass = inst?.assetClass ?? inferAssetClass(provider, text);

  // Forex pair: overlapping base/quote currency flags.
  const pair = assetClass === "forex" ? parsePair(text) ?? parsePair(clean) : null;
  if (pair) {
    const flagSize = Math.round(size * 0.72 * 100) / 100;
    return (
      <span className={cls("relative inline-flex shrink-0", className)} style={{ width: size, height: size }} aria-hidden="true">
        <span
          className="absolute left-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full ring-[1.5px] ring-[var(--c-surface)]"
          style={{ width: flagSize, height: flagSize }}
        >
          <Flag cc={pair[0]} />
          <CdnImage src={flagCdn(pair[0])} />
        </span>
        <span
          className="absolute right-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full ring-[1.5px] ring-[var(--c-surface)]"
          style={{ width: flagSize, height: flagSize }}
        >
          <Flag cc={pair[1]} />
          <CdnImage src={flagCdn(pair[1])} />
        </span>
      </span>
    );
  }

  if (assetClass === "synthetic") {
    return <GenericBadge text={provider === "deriv" ? "DX" : clean.slice(0, 2)} size={size} className={className} />;
  }

  if (assetClass === "crypto") {
    const base = clean.replace(/USDT$|USDC$|BUSD$|USD$/, "");
    const mark = COINS[clean] ?? COINS[base];
    if (mark) return <BrandBadge mark={mark} size={size} cdn={cryptoCdn(base)} />;
    return <GenericBadge text={base.slice(0, 2) || clean.slice(0, 2)} size={size} className={className} />;
  }

  if (assetClass === "commodities") {
    const commKey = COMMODITIES[clean] ? clean : Object.keys(COMMODITIES).find((k) => clean.startsWith(k.slice(0, 3)));
    const mark = commKey ? COMMODITIES[commKey] : undefined;
    if (mark) {
      return <BrandBadge mark={mark} size={size} cdn={commKey ? COMMODITY_CDN[commKey] : null} shape="square" />;
    }
    return <GenericBadge text={clean.slice(0, 2)} size={size} className={className} />;
  }

  if (assetClass === "indices") {
    const mark = INDICES[clean] ?? INDICES[symbol.replace("^", "").toUpperCase()];
    if (mark) return <BrandBadge mark={mark} size={size} shape="square" />;
    return <GenericBadge text={clean.slice(0, 2)} size={size} className={className} />;
  }

  const stockKey = STOCKS[clean] ? clean : STOCKS[symbol.toUpperCase()] ? symbol.toUpperCase() : null;
  const stockMark = stockKey ? STOCKS[stockKey] : undefined;
  if (stockKey && stockMark) {
    return <BrandBadge mark={stockMark} size={size} cdn={STOCK_CDN[stockKey]} shape="square" />;
  }
  const coinBase = clean.replace(/USDT$|USD$/, "");
  const coinFallback = COINS[coinBase];
  if (coinFallback) return <BrandBadge mark={coinFallback} size={size} cdn={cryptoCdn(coinBase)} />;
  return <GenericBadge text={clean.slice(0, 2) || "?"} size={size} className={className} />;
}

function GenericBadge({ text, size, className }: { text: string; size: number; className?: string }) {
  return (
    <span
      className={cls(
        "inline-flex shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 font-bold text-muted",
        className,
      )}
      style={{ width: size, height: size, fontSize: size * 0.36, fontFamily: "Arial, Helvetica, sans-serif" }}
      aria-hidden="true"
    >
      {text}
    </span>
  );
}
