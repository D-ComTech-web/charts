import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  Brain,
  ChartCandlestick,
  CheckCircle2,
  Cloud,
  FlaskConical,
  Gauge,
  Layers,
  NotebookPen,
  Radar,
  ShieldCheck,
  Sparkles,
  Star,
  Waves,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { StatusPill } from "@/components/ui";
import { ALERT_CONDITIONS } from "@/lib/alerts";
import { INDICATOR_DEFS } from "@/lib/indicators";
import { INSTRUMENTS } from "@/lib/market/instruments";

const FEATURES = [
  {
    icon: ChartCandlestick,
    title: "A terminal-grade chart workspace",
    body: "Candles, bars, line, area and baseline charts on 10 timeframes, with 1–4 chart layouts, synced crosshairs, volume, 12 indicators/overlays, 14 drawing tools and bar replay.",
  },
  {
    icon: Waves,
    title: "Structure you can audit",
    body: "Our deterministic engine labels swings (HH/HL/LH/LL), breaks of structure and CHoCH, fair value gaps, inverse FVGs, order blocks, breakers, liquidity sweeps and premium/discount zones — with causal pivots, no repainting tricks.",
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

export default function LandingPage() {
  const indicatorCount = INDICATOR_DEFS.length;
  const alertCount = ALERT_CONDITIONS.length;
  return (
    <div className="min-h-screen bg-bg">
      <header className="glass sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Brand />
          <nav className="hidden items-center gap-6 text-sm text-muted md:flex" aria-label="Landing">
            <a href="#features" className="transition hover:text-ink">Features</a>
            <a href="#workflow" className="transition hover:text-ink">Workflow</a>
            <a href="#data" className="transition hover:text-ink">Data labels</a>
            <a href="#principles" className="transition hover:text-ink">Principles</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="focus-ring rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink">
              Sign in
            </Link>
            <Link href="/dashboard" className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong">
              Open workspace <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
        <div className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:px-8 lg:py-20">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
              <Sparkles size={13} /> AI-assisted market analysis workspace
            </span>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.4rem]">
              Read the market.
              <br />
              <span className="bg-gradient-to-r from-accent to-[#38bdf8] bg-clip-text text-transparent">Keep the receipts.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
              Vantick brings charts, deterministic market structure, a transparent scanner, alerts, a trade journal, performance analytics and backtesting into one focused workspace — then grounds an AI analyst in the numbers it actually computed.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/dashboard" className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong">
                Open the workspace <ArrowRight size={16} />
              </Link>
              <Link href="/charts" className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-5 text-sm font-semibold text-ink transition hover:bg-surface-2">
                <ChartCandlestick size={16} className="text-accent" /> Explore the chart terminal
              </Link>
            </div>
            <div className="mt-8 grid max-w-lg grid-cols-2 gap-x-6 gap-y-3 text-xs text-muted sm:grid-cols-4">
              <div><span className="tabular block text-lg font-semibold text-ink">10</span>timeframes</div>
              <div><span className="tabular block text-lg font-semibold text-ink">{indicatorCount}</span>indicators &amp; overlays</div>
              <div><span className="tabular block text-lg font-semibold text-ink">14</span>drawing tools</div>
              <div><span className="tabular block text-lg font-semibold text-ink">{alertCount}</span>alert conditions</div>
            </div>
            <p className="mt-5 flex items-center gap-2 text-xs text-faint">
              <CheckCircle2 size={13} className="text-up" /> Works immediately in local mode — no account or API keys required.
            </p>
          </div>

          {/* Decorative app preview */}
          <div className="relative">
            <div className="overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-[0_40px_80px_-40px_rgba(0,0,0,0.8)]">
              <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-down/70" />
                  <span className="h-2 w-2 rounded-full bg-warn/70" />
                  <span className="h-2 w-2 rounded-full bg-up/70" />
                  <span className="ml-2 text-xs font-semibold text-ink">BTCUSDT <span className="font-normal text-faint">· 1H</span></span>
                  <StatusPill status="live" />
                </div>
                <span className="hidden rounded-md border border-line bg-surface-2 px-2 py-0.5 text-[10px] text-faint sm:inline">Illustration — not live prices</span>
              </div>
              <div className="grid grid-cols-[40px_1fr]">
                <div className="flex flex-col items-center gap-2.5 border-r border-line py-3 text-faint">
                  <span className="rounded-md bg-accent/15 p-1.5 text-accent"><ChartCandlestick size={14} /></span>
                  <span className="p-1.5"><Layers size={14} /></span>
                  <span className="p-1.5"><Waves size={14} /></span>
                  <span className="p-1.5"><Gauge size={14} /></span>
                  <span className="p-1.5"><NotebookPen size={14} /></span>
                </div>
                <div className="relative">
                  <div className="flex items-center justify-between px-3 pt-2.5 text-[11px]">
                    <div className="flex items-center gap-2.5 text-faint">
                      <span className="font-semibold text-muted">SMA 20</span>
                      <span>EMA 50</span>
                      <span className="hidden sm:inline">RSI 14</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded border border-up/30 bg-up/10 px-1.5 py-0.5 text-[10px] font-medium text-up">FVG</span>
                      <span className="rounded border border-info/30 bg-info/10 px-1.5 py-0.5 text-[10px] font-medium text-info">BOS</span>
                      <span className="rounded border border-warn/30 bg-warn/10 px-1.5 py-0.5 text-[10px] font-medium text-warn">Liq.</span>
                    </div>
                  </div>
                  <svg viewBox="0 0 520 300" className="h-auto w-full" role="img" aria-label="Stylised candlestick chart illustration">
                    <defs>
                      <linearGradient id="heroFvg" x1="0" x2="1">
                        <stop offset="0%" stopColor="var(--c-up)" stopOpacity="0.18" />
                        <stop offset="100%" stopColor="var(--c-up)" stopOpacity="0.04" />
                      </linearGradient>
                      <linearGradient id="heroFvgRed" x1="0" x2="1">
                        <stop offset="0%" stopColor="var(--c-down)" stopOpacity="0.16" />
                        <stop offset="100%" stopColor="var(--c-down)" stopOpacity="0.03" />
                      </linearGradient>
                    </defs>
                    {[40, 90, 140, 190, 240, 280].map((y) => (
                      <line key={y} x1="0" y1={y} x2="520" y2={y} stroke="var(--c-line)" strokeOpacity="0.45" strokeDasharray="3 5" />
                    ))}
                    {[70, 150, 230, 310, 390, 470].map((x) => (
                      <line key={x} x1={x} y1="0" x2={x} y2="300" stroke="var(--c-line)" strokeOpacity="0.35" />
                    ))}
                    <rect x="60" y="168" width="400" height="34" fill="url(#heroFvg)" />
                    <line x1="60" y1="168" x2="460" y2="168" stroke="var(--c-up)" strokeOpacity="0.55" strokeDasharray="4 4" />
                    <rect x="108" y="84" width="250" height="26" fill="url(#heroFvgRed)" />
                    <line x1="108" y1="110" x2="435" y2="110" stroke="var(--c-down)" strokeOpacity="0.5" strokeDasharray="4 4" />
                    {/* Candles (decorative) */}
                    {[
                      [66, 226, 208, 212, 232, true], [82, 212, 190, 200, 220, true], [98, 196, 188, 182, 204, false],
                      [114, 190, 170, 176, 196, true], [130, 172, 162, 148, 176, false], [146, 164, 150, 140, 170, false],
                      [162, 150, 142, 126, 152, false], [178, 140, 132, 118, 144, false], [194, 134, 116, 128, 138, true],
                      [210, 118, 104, 112, 126, true], [226, 108, 100, 92, 112, false], [242, 100, 92, 78, 104, false],
                      [258, 94, 84, 86, 100, true], [274, 88, 90, 70, 92, true], [290, 90, 80, 84, 96, false],
                      [306, 82, 74, 70, 86, true], [322, 76, 72, 58, 80, false], [338, 74, 66, 62, 78, true],
                      [354, 68, 60, 56, 74, true], [370, 62, 58, 52, 66, false], [386, 60, 66, 52, 68, true],
                      [402, 66, 62, 58, 72, true], [418, 64, 74, 60, 78, false], [434, 74, 80, 68, 84, false],
                    ].map(([cx, top, bottom, wickTop, wickBottom, bull], i) => (
                      <g key={i}>
                        <line x1={Number(cx)} y1={Number(wickTop)} x2={Number(cx)} y2={Number(wickBottom)} stroke={bull ? "var(--c-up)" : "var(--c-down)"} strokeWidth="1.2" />
                        <rect x={Number(cx) - 3.5} y={Number(top)} width="7" height={Math.max(3, Number(bottom) - Number(top))} rx="0.8" fill={bull ? "var(--c-up)" : "var(--c-down)"} />
                      </g>
                    ))}
                    {/* SMA curves */}
                    <path d="M60 222 C120 200 150 160 200 140 S300 96 460 68" fill="none" stroke="#38bdf8" strokeWidth="1.6" opacity="0.85" />
                    <path d="M60 232 C140 214 190 176 260 138 S360 92 460 72" fill="none" stroke="#f59e0b" strokeWidth="1.4" opacity="0.75" />
                    {/* BOS marker */}
                    <line x1="150" y1="116" x2="300" y2="116" stroke="var(--c-accent)" strokeWidth="1" strokeDasharray="2 3" />
                    <circle cx="278" cy="116" r="3" fill="var(--c-accent)" />
                    <text x="286" y="113" fontSize="9" fill="var(--c-accent)" fontWeight="600">BOS</text>
                    {/* Price tag */}
                    <line x1="438" y1="72" x2="520" y2="72" stroke="var(--c-accent)" strokeDasharray="3 3" strokeOpacity="0.6" />
                    <rect x="462" y="60" width="48" height="17" rx="4" fill="var(--c-accent)" />
                    <text x="486" y="72" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--c-accent-ink)">68,420</text>
                    <text x="12" y="292" fontSize="8.5" fill="var(--c-faint)">Decorative illustration · not real market data</text>
                  </svg>
                  <div className="mx-3 mb-3 mt-1 rounded-lg border border-line bg-surface-2 px-3 py-2">
                    <div className="mb-1.5 flex items-center justify-between text-[10px] text-faint"><span>RSI (14)</span><span>illustrative</span></div>
                    <svg viewBox="0 0 460 46" className="h-10 w-full" aria-hidden="true">
                      <line x1="0" y1="12" x2="460" y2="12" stroke="var(--c-line)" strokeDasharray="2 4" />
                      <line x1="0" y1="34" x2="460" y2="34" stroke="var(--c-line)" strokeDasharray="2 4" />
                      <path d="M0 30 C40 26 60 18 90 22 S150 10 190 14 S250 8 290 12 S350 18 400 8 S440 12 460 10" fill="none" stroke="#c084fc" strokeWidth="1.6" />
                    </svg>
                  </div>
                </div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-4 hidden w-[230px] rounded-xl border border-line-strong bg-surface p-3 shadow-2xl sm:block">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-accent"><Sparkles size={13} /> Grounded AI summary</div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">“Last close 68,420.00. BOS bullish confirmed 14 bars ago at 66,150.00 — context supplied, nothing invented.”</p>
              <p className="mt-1.5 text-[10px] text-faint">Illustrative example output</p>
            </div>
          </div>
        </div>
      </section>

      {/* Logos / instruments strip */}
      <section className="border-b border-line bg-surface/50">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-8 gap-y-2 px-4 py-5 text-xs text-faint sm:px-6 lg:px-8">
          <span className="font-medium uppercase tracking-[0.14em]">One workspace for</span>
          <span className="font-medium text-muted">Crypto · Binance spot</span>
          <span className="text-line-strong">/</span>
          <span className="font-medium text-muted">Forex, indices, commodities &amp; stocks · delayed</span>
          <span className="text-line-strong">/</span>
          <span className="font-medium text-muted">{INSTRUMENTS.length} catalogued instruments</span>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Everything in one loop</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">From first glance to reviewed trade.</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Most tools stop at a chart. Vantick closes the loop: spot setups, mark up the chart, set an alert, log the trade, then measure what actually worked.
          </p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="group rounded-2xl border border-line bg-surface p-5 transition hover:border-accent/30 hover:bg-surface-2/60">
              <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
                <f.icon size={17} />
              </div>
              <h3 className="text-sm font-semibold tracking-tight text-ink">{f.title}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Workflow */}
      <section id="workflow" className="border-y border-line bg-surface/40">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">The loop</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Four moves, one workspace.</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Each step writes to the same local (or synced) dataset, so the context you give the AI is the same context you review later.
              </p>
              <Link href="/dashboard" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-accent transition hover:text-accent-strong">
                Try the workspace now <ArrowRight size={15} />
              </Link>
            </div>
            <ol className="grid gap-4 sm:grid-cols-2">
              {[
                { n: "01", icon: Radar, title: "Scan", body: "Run the deterministic scanner on crypto or macro instruments. Filter by bias and minimum score, save presets." },
                { n: "02", icon: ChartCandlestick, title: "Investigate", body: "Open any row straight into the chart with structure overlays, your indicators and drawings in place. Replay bar-by-bar." },
                { n: "03", icon: Sparkles, title: "Interrogate", body: "Ask the AI analyst to weigh the computed context, or keep it purely deterministic in the Insights view." },
                { n: "04", icon: NotebookPen, title: "Execute & review", body: "Set alerts, log the trade in your journal, and let Performance and Backtesting tell you whether the edge is real." },
              ].map((s) => (
                <li key={s.n} className="relative rounded-2xl border border-line bg-surface p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-accent">{s.n}</span>
                    <s.icon size={17} className="text-faint" />
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-ink">{s.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Data labels */}
      <section id="data" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Radical clarity about data</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Live, delayed or sample — always labelled.</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Every chart, quote, scan row and AI answer carries its data status. If a source is unavailable, Vantick tells you instead of quietly showing something else.
          </p>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {DATA_CARDS.map((d) => (
            <div key={d.label} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-2 text-muted">
                  {d.status === "live" ? <Waves size={17} /> : d.status === "delayed" ? <Cloud size={17} /> : <FlaskConical size={17} />}
                </div>
                <StatusPill status={d.status} label={d.label} />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-ink">{d.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{d.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Principles */}
      <section id="principles" className="border-t border-line bg-surface/40">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-3 lg:px-8">
          {[
            { icon: ShieldCheck, title: "No fabricated signals", body: "Structure events, scanner scores, alerts and analytics are calculated with readable, deterministic formulas you can inspect in the codebase." },
            { icon: Brain, title: "AI with a seatbelt", body: "The model receives a fenced JSON context built from real candles and indicator output. Missing Groq credentials disable only the AI chat — everything else works." },
            { icon: Star, title: "Analysis, not execution", body: "Vantick has no brokerage connectivity and places no orders. It is a research and review workspace, and nothing in it is financial advice." },
          ].map((p) => (
            <div key={p.title} className="flex gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
                <p.icon size={18} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink">{p.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{p.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/12 via-surface to-surface p-8 sm:p-12">
          <div className="bg-grid pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />
          <div className="relative flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Open your workspace. It takes one click.</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                No sign-up wall. Explore with live Binance data or clearly marked sample data, and connect a Supabase account later when you want your journal and layouts on every device.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/dashboard" className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong">
                Open dashboard <ArrowRight size={16} />
              </Link>
              <Link href="/charts" className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-5 text-sm font-semibold text-ink transition hover:bg-surface-2">
                Launch charts
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Brand />
          </div>
          <p className="max-w-xl leading-relaxed">
            Vantick is an educational market-analysis workspace. Nothing here is financial advice or a solicitation to trade. Markets involve risk; simulated and historical results do not guarantee future performance.
          </p>
          <div className="flex items-center gap-4">
            <Link href="/login" className="transition hover:text-ink">Sign in</Link>
            <Link href="/settings" className="transition hover:text-ink">Settings</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
