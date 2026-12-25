import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  Brain,
  ChartCandlestick,
  Check,
  ChevronDown,
  Cloud,
  FlaskConical,
  Layers,
  NotebookPen,
  Radar,
  ShieldCheck,
  Sparkles,
  Star,
  Waves,
} from "lucide-react";
import { BrandMark } from "@/components/brand";
import { StatusPill } from "@/components/ui";
import { ALERT_CONDITIONS } from "@/lib/alerts";
import { INDICATOR_DEFS } from "@/lib/indicators";
import { INSTRUMENTS } from "@/lib/market/instruments";

const FEATURES = [
  {
    icon: ChartCandlestick,
    title: "A terminal-grade chart workspace",
    body: "Candles, bars, line, area and baseline charts on 10 timeframes, with 1–4 chart layouts, synced crosshairs, volume, 12 indicators/overlays, 14 drawing tools and bar replay.",
    tags: ["10 timeframes", "14 drawing tools", "1–4 charts", "Bar replay"],
    featured: true,
  },
  {
    icon: Layers,
    title: "Structure you can audit",
    body: "A deterministic engine labels swings (HH/HL/LH/LL), breaks of structure and CHoCH, fair value gaps, inverse FVGs, order blocks, breakers, liquidity sweeps and premium/discount zones — with causal pivots, no repainting tricks.",
  },
  {
    icon: Radar,
    title: "A scanner with a paper trail",
    body: "Every scan row shows the exact checklist that produced its score: structure event, trend, SMA20/50, RSI(14), active FVGs, premium/discount and recent sweeps. No black-box ratings.",
  },
  {
    icon: BellRing,
    title: "Alerts that behave like logic",
    body: "Price, candle close, 24h change, RSI, moving-average crosses and BOS/CHoCH alerts. Edge-triggered so you are notified once per crossing, with a full trigger history.",
  },
  {
    icon: NotebookPen,
    title: "Journal → analytics, not screenshots in a folder",
    body: "Log entries, exits, stops and targets; tag setups, notes and screenshots. Win rate, profit factor, expectancy, average R and drawdown are computed from your actual trades.",
  },
  {
    icon: FlaskConical,
    title: "Backtest with honest frictions",
    body: "Strategy presets simulated bar-by-bar on historical candles: signals fill at the next bar's open, fees and slippage in basis points, stop/target taken intrabar, full equity curve and trade log.",
  },
  {
    icon: Brain,
    title: "AI that only knows what it was given",
    body: "The assistant receives a computed JSON context — latest candles, indicator values, structure zones and multi-timeframe reads — and is instructed not to invent prices. Streaming answers, saved conversations.",
  },
  {
    icon: ShieldCheck,
    title: "Yours, with real access control",
    body: "Optional Supabase accounts with row-level security on every table. Without credentials the whole workspace runs locally in your browser — no silent fallbacks, data labels always visible.",
  },
];

const DATA_CARDS = [
  { status: "live" as const, label: "Live", title: "Binance spot", body: "Public exchange data for crypto pairs. Clearly badged as live wherever it appears." },
  { status: "delayed" as const, label: "Delayed", title: "Yahoo Finance", body: "Forex, indices, commodities and stocks via an unofficial, delayed endpoint — always labelled as delayed." },
  { status: "sample" as const, label: "Sample data", title: "Local generator", body: "Deterministic synthetic series for development and demos. Clearly marked as sample data, never presented as real prices." },
];

const PROCESS = [
  { n: "01", icon: Radar, title: "Scan", body: "Run the deterministic scanner on crypto or macro instruments. Filter by bias and minimum score, save presets." },
  { n: "02", icon: ChartCandlestick, title: "Investigate", body: "Open any row straight into the chart with structure overlays, your indicators and drawings in place. Replay bar-by-bar." },
  { n: "03", icon: Sparkles, title: "Interrogate", body: "Ask the AI analyst to weigh the computed context, or keep it purely deterministic in the Insights view." },
  { n: "04", icon: NotebookPen, title: "Execute & review", body: "Set alerts, log the trade in your journal, and let Performance and Backtesting tell you whether the edge is real." },
];

const PRINCIPLES = [
  { icon: ShieldCheck, title: "No fabricated signals", body: "Structure events, scanner scores, alerts and analytics are calculated with readable, deterministic formulas you can inspect in the codebase." },
  { icon: Brain, title: "AI with a seatbelt", body: "The model receives a fenced JSON context built from real candles and indicator output. Missing Groq credentials disable only the AI chat — everything else works." },
  { icon: Star, title: "Analysis, not execution", body: "Vantick has no brokerage connectivity and places no orders. It is a research and review workspace, and nothing in it is financial advice." },
];

const FAQ = [
  {
    q: "Is Vantick free?",
    a: "Yes. Every chart, indicator, drawing tool, alert, journal entry and backtest works in the browser with no sign-up wall. A Supabase account is optional and only adds cloud sync across devices.",
  },
  {
    q: "Do I need API keys to use it?",
    a: "No for the workspace itself — charts, structure, scanner, alerts, journal, performance and backtesting all run without keys. A server-side GROQ_API_KEY enables live AI chat, and Supabase credentials enable accounts and sync.",
  },
  {
    q: "Where does market data come from?",
    a: "Crypto comes from Binance spot with live candles. Forex, indices, commodities and stocks come from Yahoo Finance and are labelled delayed. Sample series are generated locally and always marked as sample data.",
  },
  {
    q: "What does the AI see?",
    a: "Only the computed context actually sent: recent candles, indicator snapshots, structure zones, your visible drawings and latest quotes for the active chart. It has no access to news, fundamentals or other markets.",
  },
  {
    q: "Can Vantick place trades for me?",
    a: "No. Vantick has no brokerage connection and places no orders. It is an educational research and review workspace, and nothing in it is financial advice.",
  },
];

/** Deterministic decorative candle series for the hero illustration (never live data). */
function heroSeries() {
  let seed = 20261224;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  let price = 108;
  const candles: Array<{ x: number; o: number; c: number; h: number; l: number }> = [];
  const n = 56;
  for (let i = 0; i < n; i++) {
    const drift = i < 16 ? -0.55 : i < 38 ? 0.95 : 0.35;
    const open = price;
    const close = open + drift + (rand() - 0.5) * 4.6;
    const high = Math.max(open, close) + rand() * 2.4;
    const low = Math.min(open, close) - rand() * 2.4;
    candles.push({ x: 22 + i * 15.4, o: open, c: close, h: high, l: low });
    price = close;
  }
  const min = Math.min(...candles.map((c) => c.l));
  const max = Math.max(...candles.map((c) => c.h));
  const y = (v: number) => 34 + ((max - v) / (max - min)) * 300;
  const sma: Array<{ x: number; y: number }> = [];
  for (let i = 6; i < n; i++) {
    const window = candles.slice(i - 6, i + 1);
    const avg = window.reduce((s, c) => s + c.c, 0) / window.length;
    sma.push({ x: candles[i]!.x, y: y(avg) });
  }
  return { candles, y, sma, last: candles[n - 1]!, min, max };
}

export default function LandingPage() {
  const indicatorCount = INDICATOR_DEFS.length;
  const alertCount = ALERT_CONDITIONS.length;
  const chart = heroSeries();
  const smaPath = chart.sma.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  return (
    <div className="landing min-h-screen overflow-x-hidden font-sans">
      {/* Announcement bar */}
      <div className="flex h-11 items-center justify-center gap-2 border-b border-line px-4 text-[13px] text-muted">
        <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold leading-4 text-white">New</span>
        <span className="hidden truncate sm:inline">Charts, deterministic structure, alerts, journal and chart-aware AI are live in Vantick.</span>
        <span className="truncate sm:hidden">Charts, structure, alerts and AI are live.</span>
        <a href="#features" className="shrink-0 font-medium text-[#448aff] transition hover:text-white">
          See what&apos;s new
        </a>
      </div>

      {/* Navigation */}
      <header className="sticky top-0 z-40 border-b border-line bg-[#131722]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] w-full max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-6">
          <Link href="/" className="focus-ring flex shrink-0 items-center gap-2.5 rounded-lg" aria-label="Vantick home">
            <BrandMark size={34} />
            <span className="text-[20px] font-semibold tracking-tight text-ink">Vantick</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Landing sections">
            {[
              { href: "#features", label: "Product" },
              { href: "#process", label: "How it works" },
              { href: "#data", label: "Data" },
              { href: "#plans", label: "Access" },
              { href: "#faq", label: "FAQ" },
            ].map((item) => (
              <a key={item.href} href={item.href} className="rounded-lg px-3.5 py-2 text-[15px] text-muted transition hover:text-ink">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Link href="/login" className="focus-ring hidden rounded-lg px-2 py-2 text-[15px] font-medium text-muted transition hover:text-ink sm:inline-flex">
              Log in
            </Link>
            <Link
              href="/signup"
              className="focus-ring inline-flex h-10 items-center rounded-[10px] bg-accent px-4 text-[14.5px] font-medium text-white shadow-[0_8px_30px_-10px_#2962ff] transition hover:bg-accent-strong"
            >
              Start free
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -top-32 left-1/2 h-[440px] w-[860px] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
          style={{ background: "radial-gradient(ellipse at center, rgba(11,92,255,0.22), transparent 65%)" }}
          aria-hidden="true"
        />
        <div className="relative mx-auto w-full max-w-[1200px] px-5 pb-16 pt-20 text-center sm:px-6 sm:pt-24 lg:pb-20">
          <h1 className="mx-auto max-w-[1000px] text-[40px] font-medium leading-[1.06] tracking-[-0.035em] text-ink sm:text-[54px] lg:text-[62px]">
            Your charts, your alerts,
            <br />
            <span className="text-[#9aa0ac]">your journal. One app.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[640px] text-[16px] leading-[1.6] text-muted sm:text-[17px]">
            Vantick is a free charting platform with drawing tools, bar replay, deterministic market structure and price alerts. Connect a Supabase account to add cloud sync, a trade journal and
            chart-aware AI.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="focus-ring inline-flex h-[46px] items-center gap-2 rounded-[10px] bg-accent px-5 text-[15px] font-medium text-white shadow-[0_10px_40px_-12px_#2962ff] transition hover:bg-accent-strong"
            >
              Create free account <ArrowRight size={16} />
            </Link>
            <Link
              href="/charts"
              className="focus-ring inline-flex h-[46px] items-center gap-2 rounded-[10px] border border-white/10 bg-white/[0.05] px-5 text-[15px] font-medium text-ink transition hover:bg-white/[0.09]"
            >
              Open the charts
            </Link>
          </div>
          <p className="mt-5 text-[13px] text-faint">
            Free, with no card.{" "}
            <a href="#plans" className="text-[#448aff] transition hover:text-white">
              See what works in local mode
            </a>
          </p>

          {/* App preview illustration */}
          <div className="relative mx-auto mt-14 max-w-[1120px] text-left sm:mt-16">
            <div className="overflow-hidden rounded-[14px] border border-white/10 bg-surface p-1.5 shadow-[0_50px_120px_-50px_rgba(0,0,0,0.95)]">
              <div className="overflow-hidden rounded-[10px] border border-line bg-[#131722]">
                {/* mock tabbar */}
                <div className="flex h-8 items-center gap-1.5 border-b border-line bg-[#1e222d] px-2.5 text-[11px]">
                  <span className="h-4 w-4 rounded-[5px] bg-gradient-to-br from-accent to-[#0ea5e9]" />
                  <span className="flex h-[23px] items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2 font-semibold text-ink">
                    BTCUSDT <span className="font-normal text-muted">1H</span>
                  </span>
                  <span className="text-faint">+</span>
                </div>
                {/* mock toolbar */}
                <div className="flex h-10 items-center gap-2 border-b border-line bg-surface px-2.5 text-[11px] text-muted">
                  <span className="flex h-7 w-[104px] items-center justify-between rounded-[8px] border border-line bg-surface px-2 text-[11.5px] font-semibold text-ink">
                    BTCUSDT <ChevronDown size={11} />
                  </span>
                  <span className="hidden items-center gap-1 sm:flex">
                    <Waves size={12} /> Bar replay
                  </span>
                  <span className="hidden items-center gap-1 md:flex">
                    <Sparkles size={12} /> Indicators
                  </span>
                  <span className="hidden h-7 items-center rounded-[7px] border border-line px-2 sm:flex">Save layout</span>
                  <div className="min-w-0 flex-1" />
                  <span className="hidden items-center gap-1 lg:flex">
                    {["5m", "15m", "1H", "4H", "1D"].map((tf) => (
                      <span key={tf} className={tf === "1H" ? "rounded-[6px] bg-surface-3 px-1.5 py-1 font-semibold text-ink" : "px-1"}>
                        {tf}
                      </span>
                    ))}
                  </span>
                  <span className="rounded-[6px] bg-accent px-2 py-1 text-[10.5px] font-semibold text-white">Create free account</span>
                </div>
                <div className="flex">
                  {/* mock drawing rail */}
                  <div className="hidden w-9 shrink-0 flex-col items-center gap-2 border-r border-line py-2.5 text-faint sm:flex">
                    <span className="rounded-md bg-surface-3 p-1.5 text-ink">
                      <Sparkles size={12} />
                    </span>
                    <Layers size={12} />
                    <ChartCandlestick size={12} />
                    <Waves size={12} />
                    <Star size={12} />
                    <BellRing size={12} />
                  </div>
                  {/* mock chart */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 px-3 pt-2 text-[10.5px] text-muted">
                      <span className="rounded bg-surface-3 px-1 text-[9px] font-bold text-ink">BT</span>
                      <span className="font-semibold text-ink">BTCUSDT</span>
                      <span className="text-faint">·</span> 1H <span className="text-faint">·</span> Binance
                      <span className="ml-1 flex items-center gap-1 text-up">
                        <span className="h-1.5 w-1.5 rounded-full bg-up" /> Live
                      </span>
                    </div>
                    <svg viewBox="0 0 900 400" className="h-auto w-full" role="img" aria-label="Decorative illustration of a candlestick chart with structure overlays">
                      <defs>
                        <linearGradient id="heroUp" x1="0" x2="1">
                          <stop offset="0%" stopColor="#089981" stopOpacity="0.16" />
                          <stop offset="100%" stopColor="#089981" stopOpacity="0.02" />
                        </linearGradient>
                        <linearGradient id="heroDown" x1="0" x2="1">
                          <stop offset="0%" stopColor="#f23645" stopOpacity="0.14" />
                          <stop offset="100%" stopColor="#f23645" stopOpacity="0.02" />
                        </linearGradient>
                      </defs>
                      {[60, 120, 180, 240, 300, 360].map((y) => (
                        <line key={y} x1="0" y1={y} x2="900" y2={y} stroke="rgba(255,255,255,0.045)" />
                      ))}
                      {[120, 240, 360, 480, 600, 720, 840].map((x) => (
                        <line key={x} x1={x} y1="0" x2={x} y2="400" stroke="rgba(255,255,255,0.03)" />
                      ))}
                      {/* illustrative FVG / order block zones */}
                      <rect x="236" y="232" width="560" height="26" fill="url(#heroUp)" />
                      <line x1="236" y1="232" x2="796" y2="232" stroke="#089981" strokeOpacity="0.45" strokeDasharray="4 4" />
                      <rect x="326" y="124" width="440" height="22" fill="url(#heroDown)" />
                      <line x1="326" y1="146" x2="766" y2="146" stroke="#f23645" strokeOpacity="0.4" strokeDasharray="4 4" />
                      {/* candles from deterministic series */}
                      {chart.candles.map((c, i) => {
                        const up = c.c >= c.o;
                        const col = up ? "#089981" : "#f23645";
                        const yO = chart.y(c.o);
                        const yC = chart.y(c.c);
                        const top = Math.min(yO, yC);
                        const h = Math.max(1.5, Math.abs(yC - yO));
                        return (
                          <g key={i}>
                            <line x1={c.x} y1={chart.y(c.h)} x2={c.x} y2={chart.y(c.l)} stroke={col} strokeWidth="1" opacity="0.85" />
                            <rect x={c.x - 3.6} y={top} width="7.2" height={h} rx="0.8" fill={col} />
                          </g>
                        );
                      })}
                      {/* moving average */}
                      <path d={smaPath} fill="none" stroke="#448aff" strokeWidth="1.4" opacity="0.8" />
                      {/* BOS marker */}
                      <line x1="470" y1="112" x2="836" y2="112" stroke="#2962ff" strokeWidth="1" strokeDasharray="3 3" opacity="0.85" />
                      <circle cx="742" cy="112" r="3" fill="#2962ff" />
                      <text x="750" y="109" fontSize="9" fontWeight="700" fill="#448aff">
                        BOS
                      </text>
                      <text x="330" y="250" fontSize="8.5" fontWeight="600" fill="#089981" opacity="0.9">
                        FVG ▲
                      </text>
                      {/* last price tag (illustrative) */}
                      <line x1={chart.last.x} y1={chart.y(chart.last.c)} x2="900" y2={chart.y(chart.last.c)} stroke="#089981" strokeDasharray="3 3" opacity="0.6" />
                      <rect x="846" y={chart.y(chart.last.c) - 10} width="46" height="20" rx="4" fill="#089981" />
                      <text x="869" y={chart.y(chart.last.c) + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#06120f">
                        illus.
                      </text>
                      <text x="16" y="388" fontSize="8.5" fill="#6f7787">
                        Decorative illustration · simulated series · not live market data
                      </text>
                    </svg>
                  </div>
                  {/* mock dock */}
                  <div className="hidden w-[188px] shrink-0 border-l border-line px-3 py-2.5 text-[11px] lg:block">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink">Watchlist</span>
                      <span className="flex items-center gap-1 text-[10px] text-up">
                        <span className="h-1.5 w-1.5 rounded-full bg-up" /> Live
                      </span>
                    </div>
                    <div className="mt-2.5 grid grid-cols-[1fr_auto] gap-y-2 border-b border-line pb-1.5 text-[9.5px] uppercase tracking-wide text-faint">
                      <span>Symbol</span>
                      <span>Chg%</span>
                    </div>
                    {[
                      ["BTCUSDT", "+1.24%", true],
                      ["ETHUSDT", "+0.86%", true],
                      ["SOLUSDT", "−0.42%", false],
                      ["EURUSD", "+0.06%", true],
                      ["XAUUSD", "+0.48%", true],
                      ["NAS100", "−0.17%", false],
                    ].map(([sym, pct, up]) => (
                      <div key={sym as string} className="flex items-center justify-between py-1.5">
                        <span className="font-medium text-ink">{sym}</span>
                        <span className={up ? "tabular text-up" : "tabular text-down"}>{pct}</span>
                      </div>
                    ))}
                    <p className="mt-2 border-t border-line pt-2 text-[9.5px] leading-relaxed text-faint">Illustration — simulated values, not live quotes.</p>
                  </div>
                </div>
              </div>
            </div>
            <p className="mt-2 px-1 text-[10.5px] text-faint">Product illustration — simulated values throughout, not live market data.</p>
          </div>
        </div>
      </section>

      {/* Instruments strip */}
      <section className="border-y border-line">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-center gap-x-7 gap-y-2 px-5 py-5 text-[12.5px] text-faint sm:px-6">
          <span className="font-medium uppercase tracking-[0.16em]">One workspace for</span>
          <span className="font-medium text-muted">Crypto · Binance spot</span>
          <span className="text-line-strong">/</span>
          <span className="font-medium text-muted">Forex, indices, commodities &amp; stocks · delayed</span>
          <span className="text-line-strong">/</span>
          <span className="font-medium text-muted">{INSTRUMENTS.length} catalogued instruments</span>
        </div>
      </section>

      {/* Features bento */}
      <section id="features" className="scroll-mt-20">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-6 lg:py-28">
          <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr] lg:items-end">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-[#448aff]">Everything in one loop</p>
              <h2 className="mt-3 text-[32px] font-medium leading-[1.08] tracking-[-0.03em] text-ink sm:text-[40px] lg:text-[46px]">
                A full charting platform,
                <br />
                free.
              </h2>
            </div>
            <p className="max-w-[480px] text-[15px] leading-[1.65] text-muted lg:justify-self-end">
              Most tools stop at a chart. Vantick closes the loop: spot setups, mark up the chart, set an alert, log the trade, then measure what actually worked — with {indicatorCount} indicators and{" "}
              {alertCount} alert conditions built in.
            </p>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <article
                key={f.title}
                className={
                  f.featured
                    ? "group relative flex flex-col justify-between gap-6 overflow-hidden rounded-[14px] border border-line bg-surface p-6 transition hover:border-accent/40 sm:col-span-2 lg:p-8"
                    : "group flex flex-col rounded-[14px] border border-line bg-surface p-6 transition hover:border-accent/40"
                }
              >
                {f.featured ? (
                  <div
                    className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-70 blur-3xl"
                    style={{ background: "radial-gradient(circle, rgba(11,92,255,0.25), transparent 65%)" }}
                    aria-hidden="true"
                  />
                ) : null}
                <div className="relative">
                  <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-surface-2 text-[#448aff]">
                    <f.icon size={17} />
                  </div>
                  <h3 className={f.featured ? "text-[22px] font-medium leading-[1.15] tracking-[-0.02em] text-ink sm:text-[26px]" : "text-[18px] font-medium leading-[1.25] tracking-[-0.015em] text-ink"}>
                    {f.title}
                  </h3>
                  <p className={f.featured ? "mt-3 max-w-[560px] text-[15px] leading-[1.65] text-muted" : "mt-2.5 text-[13.5px] leading-[1.65] text-muted"}>{f.body}</p>
                </div>
                {f.featured && f.tags ? (
                  <div className="relative flex flex-wrap gap-2">
                    {f.tags.map((tag) => (
                      <span key={tag} className="rounded-full border border-line bg-surface-2 px-3 py-1 text-[12px] text-muted">
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Process */}
      <section id="process" className="scroll-mt-20 border-y border-line bg-bg-soft">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-6 lg:py-28">
          <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-start">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-[#448aff]">The loop</p>
              <h2 className="mt-3 text-[32px] font-medium leading-[1.08] tracking-[-0.03em] text-ink sm:text-[40px] lg:text-[46px]">The Process.</h2>
            </div>
            <p className="max-w-[480px] text-[15px] leading-[1.65] text-muted lg:justify-self-end">
              Each step writes to the same local (or synced) dataset, so the context you give the AI is the same context you review later.
            </p>
          </div>

          <ol className="relative mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            <div className="pointer-events-none absolute left-0 right-0 top-[13px] hidden h-px bg-line lg:block" aria-hidden="true" />
            {PROCESS.map((step, i) => (
              <li key={step.n} className="relative">
                <div className="relative z-10 flex items-center gap-3">
                  <span
                    className={
                      i === PROCESS.length - 1
                        ? "flex h-[27px] w-[27px] items-center justify-center rounded-full border border-[#448aff]/40 bg-[#2962ff]/15 text-[#448aff]"
                        : "flex h-[27px] w-[27px] items-center justify-center rounded-full border border-line bg-surface text-faint"
                    }
                  >
                    <span className={i === PROCESS.length - 1 ? "h-2 w-2 rounded-full bg-accent" : "h-1.5 w-1.5 rounded-full bg-line-strong"} />
                  </span>
                  <span className="font-mono text-[11px] font-semibold tracking-wide text-faint">{step.n}</span>
                </div>
                <h3 className="mt-6 flex items-center gap-2 text-[19px] font-medium tracking-[-0.015em] text-ink">
                  <step.icon size={16} className="text-[#448aff]" /> {step.title}
                </h3>
                <p className="mt-2.5 max-w-[270px] text-[14px] leading-[1.65] text-muted">{step.body}</p>
              </li>
            ))}
          </ol>

          <div className="mt-12 flex flex-wrap items-center gap-4">
            <Link href="/charts" className="focus-ring inline-flex h-[46px] items-center gap-2 rounded-[10px] bg-accent px-5 text-[15px] font-medium text-white transition hover:bg-accent-strong">
              Try the workspace now <ArrowRight size={16} />
            </Link>
            <Link href="/scanner" className="focus-ring inline-flex h-[46px] items-center gap-2 rounded-[10px] border border-white/10 bg-white/[0.05] px-5 text-[15px] font-medium text-ink transition hover:bg-white/[0.09]">
              Open the scanner
            </Link>
          </div>
        </div>
      </section>

      {/* Data trust */}
      <section id="data" className="scroll-mt-20">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-6 lg:py-28">
          <div className="max-w-[640px]">
            <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-[#448aff]">Radical clarity about data</p>
            <h2 className="mt-3 text-[32px] font-medium leading-[1.08] tracking-[-0.03em] text-ink sm:text-[40px] lg:text-[46px]">Live, delayed or sample — always labelled.</h2>
            <p className="mt-4 text-[15px] leading-[1.65] text-muted">
              Every chart, quote, scan row and AI answer carries its data status. If a source is unavailable, Vantick tells you instead of quietly showing something else.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {DATA_CARDS.map((d) => (
              <article key={d.label} className="rounded-[14px] border border-line bg-surface p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-surface-2 text-[#448aff]">
                    {d.status === "live" ? <Waves size={17} /> : d.status === "delayed" ? <Cloud size={17} /> : <FlaskConical size={17} />}
                  </div>
                  <StatusPill status={d.status} label={d.label} />
                </div>
                <h3 className="mt-5 text-[18px] font-medium tracking-[-0.015em] text-ink">{d.title}</h3>
                <p className="mt-2 text-[13.5px] leading-[1.65] text-muted">{d.body}</p>
              </article>
            ))}
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {PRINCIPLES.map((p) => (
              <div key={p.title} className="rounded-[14px] border border-line bg-bg-soft p-6">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-[9px] border border-line bg-surface text-[#448aff]">
                    <p.icon size={15} />
                  </span>
                  <h3 className="text-[15px] font-medium text-ink">{p.title}</h3>
                </div>
                <p className="mt-3 text-[13.5px] leading-[1.65] text-muted">{p.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Access / plans */}
      <section id="plans" className="scroll-mt-20 border-y border-line bg-bg-soft">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-6 lg:py-28">
          <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-start">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-[#448aff]">Simple access</p>
              <h2 className="mt-3 text-[32px] font-medium leading-[1.08] tracking-[-0.03em] text-ink sm:text-[40px] lg:text-[46px]">
                Chart for free.
                <br />
                Sync when you want.
              </h2>
            </div>
            <p className="max-w-[480px] text-[15px] leading-[1.65] text-muted lg:justify-self-end">
              Pick how you want to run Vantick: entirely in your browser with no account, or connected to your own Supabase project for accounts and multi-device sync. No paid tier, no brokerage connection.
            </p>
          </div>

          <div className="mt-12 grid gap-4 lg:grid-cols-2">
            <article className="rounded-[16px] border border-line bg-surface p-7 sm:p-9">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-[20px] font-medium text-ink">Local workspace</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">The full charting and review platform, for as long as you like.</p>
                </div>
                <span className="shrink-0 rounded-full border border-line bg-surface-2 px-3 py-1 text-[12px] font-medium text-muted">No account</span>
              </div>
              <div className="mt-7 flex items-baseline gap-2">
                <span className="text-[46px] font-medium leading-none tracking-[-0.03em] text-ink">$0</span>
                <span className="text-[14px] text-muted">forever</span>
              </div>
              <p className="mt-2 text-[12.5px] text-faint">No card needed. Data is saved in this browser.</p>
              <Link
                href="/dashboard"
                className="focus-ring mt-6 flex h-[46px] w-full items-center justify-center rounded-[10px] bg-white/[0.06] text-[15px] font-medium text-ink transition hover:bg-white/[0.1]"
              >
                Open the workspace
              </Link>
              <p className="mt-7 text-[12px] font-medium uppercase tracking-[0.14em] text-faint">What you get</p>
              <ul className="mt-3 divide-y divide-line">
                {[
                  "Live charts on Binance spot, delayed Yahoo markets and sample data",
                  "10 timeframes, 5 chart types, 1–4 chart layouts and bar replay",
                  `${indicatorCount} indicators, 14 drawing tools and SMC structure overlays`,
                  `Deterministic scanner, ${alertCount} alert conditions, journal, performance and backtesting`,
                  "Everything persists locally — layouts, drawings, watchlists and preferences",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5 py-3 text-[13.5px] leading-relaxed text-muted">
                    <Check size={15} className="mt-0.5 shrink-0 text-[#448aff]" /> {line}
                  </li>
                ))}
              </ul>
            </article>

            <article className="relative overflow-hidden rounded-[16px] border border-accent/45 bg-[linear-gradient(180deg,rgba(41,98,255,0.16),rgba(19,23,34,0.92)_42%)] p-7 sm:p-9">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-[20px] font-medium text-ink">Cloud account</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">Optional Supabase sync for accounts, layouts, drawings and journal.</p>
                </div>
                <span className="shrink-0 rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-[12px] font-medium text-[#9db9ff]">Bring your own Supabase</span>
              </div>
              <div className="mt-7 flex items-baseline gap-2">
                <span className="text-[46px] font-medium leading-none tracking-[-0.03em] text-ink">$0</span>
                <span className="text-[14px] text-muted">with your Supabase project</span>
              </div>
              <p className="mt-2 text-[12.5px] text-faint">Free tier is enough for personal use. You control the database.</p>
              <Link
                href="/signup"
                className="focus-ring mt-6 flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-accent text-[15px] font-medium text-white transition hover:bg-accent-strong"
              >
                Create free account <ArrowRight size={16} />
              </Link>
              <p className="mt-7 text-[12px] font-medium uppercase tracking-[0.14em] text-faint">Everything in local, plus</p>
              <ul className="mt-3 divide-y divide-line">
                {[
                  "Email sign-up, sign-in, password reset and auth callbacks",
                  "Row-level security on every table — each user sees only their data",
                  "Layouts, drawings, watchlists, journal, alert rules and presets synced across devices",
                  "AI chat history saved per chart context",
                  "No vendor lock-in: export and import your workspace as JSON",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5 py-3 text-[13.5px] leading-relaxed text-muted">
                    <Check size={15} className="mt-0.5 shrink-0 text-[#9db9ff]" /> {line}
                  </li>
                ))}
              </ul>
            </article>
          </div>
          <p className="mt-5 text-[12px] leading-relaxed text-faint">
            AI chat requires a server-side <span className="font-mono text-[11px] text-muted">GROQ_API_KEY</span>. Without it, every deterministic chart, structure, alert, journal and backtesting feature still works.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20">
        <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-5 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:py-28">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-[#448aff]">Questions</p>
            <h2 className="mt-3 text-[32px] font-medium leading-[1.08] tracking-[-0.03em] text-ink sm:text-[40px] lg:text-[46px]">Built with trust in mind.</h2>
            <p className="mt-4 max-w-[360px] text-[15px] leading-[1.65] text-muted">Straight answers about data, accounts, the AI analyst and what Vantick will never do.</p>
          </div>
          <div className="space-y-2.5">
            {FAQ.map((item) => (
              <details key={item.q} className="group rounded-[14px] border border-line bg-surface open:border-line-strong">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[15.5px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <ChevronDown size={17} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
                </summary>
                <p className="px-5 pb-5 text-[14px] leading-[1.7] text-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="relative overflow-hidden border-t border-line">
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: "radial-gradient(ellipse at top center, rgba(11,92,255,0.3), transparent 62%)" }}
          aria-hidden="true"
        />
        <div className="relative mx-auto w-full max-w-[1200px] px-5 pt-24 text-center sm:px-6 lg:pt-28">
          <h2 className="mx-auto max-w-[820px] text-[34px] font-medium leading-[1.08] tracking-[-0.03em] text-ink sm:text-[44px] lg:text-[46px]">Let the workspace do the waiting.</h2>
          <p className="mx-auto mt-4 max-w-[520px] text-[15px] leading-[1.65] text-muted">
            Open the charts, set an alert, log the trade, and let the process repeat. Free, with no card.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="focus-ring inline-flex h-[46px] items-center gap-2 rounded-[10px] bg-accent px-5 text-[15px] font-medium text-white shadow-[0_10px_40px_-12px_#2962ff] transition hover:bg-accent-strong"
            >
              Open the workspace <ArrowRight size={16} />
            </Link>
            <Link
              href="/charts"
              className="focus-ring inline-flex h-[46px] items-center rounded-[10px] border border-white/10 bg-white/[0.05] px-5 text-[15px] font-medium text-ink transition hover:bg-white/[0.09]"
            >
              Launch the charts
            </Link>
          </div>
          <div aria-hidden="true" className="pointer-events-none mt-16 select-none overflow-hidden">
            <p className="whitespace-nowrap text-center text-[19vw] font-semibold leading-[0.8] tracking-[-0.06em] text-transparent [-webkit-text-stroke:1px_rgba(255,255,255,0.07)]">
              VANTICK
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-10 sm:px-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-[360px]">
              <Link href="/" className="focus-ring inline-flex items-center gap-2.5 rounded-lg" aria-label="Vantick home">
                <BrandMark size={26} />
                <span className="text-[16px] font-semibold tracking-tight text-ink">Vantick</span>
              </Link>
              <p className="mt-3 text-[12px] leading-relaxed text-faint">
                Vantick is an educational market-analysis workspace. Nothing here is financial advice or a solicitation to trade. Markets involve risk; simulated and historical results do not guarantee future performance.
              </p>
            </div>
            <nav className="grid grid-cols-2 gap-x-10 gap-y-2 text-[13px] text-muted sm:grid-cols-3" aria-label="Footer">
              <Link href="/charts" className="transition hover:text-ink">Charts</Link>
              <Link href="/scanner" className="transition hover:text-ink">Scanner</Link>
              <Link href="/alerts" className="transition hover:text-ink">Alerts</Link>
              <Link href="/journal" className="transition hover:text-ink">Journal</Link>
              <Link href="/intelligence" className="transition hover:text-ink">Intelligence</Link>
              <Link href="/assistant" className="transition hover:text-ink">AI Assistant</Link>
              <Link href="/settings" className="transition hover:text-ink">Settings</Link>
              <Link href="/login" className="transition hover:text-ink">Sign in</Link>
              <Link href="/signup" className="transition hover:text-ink">Create account</Link>
            </nav>
          </div>
          <div className="mt-8 flex flex-col gap-2 border-t border-line pt-5 text-[11.5px] text-faint sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Vantick. Research and review only — no brokerage connection.</p>
            <p>Market data: Binance spot (live) · Yahoo Finance (delayed) · local sample generator.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
