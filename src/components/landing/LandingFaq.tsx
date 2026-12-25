import { ChevronDown } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";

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
    q: "How does the structure engine work?",
    a: "Swings, breaks of structure, CHoCH, fair value gaps, inverse FVGs, order blocks, breakers, liquidity sweeps and premium/discount zones are computed from closed candles by published rules. Pivots are causal: a swing is only labelled once its pivot bar closes.",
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

export function LandingFaq() {
  return (
    <section id="faq" className="scroll-mt-24">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-6 lg:py-28">
        <SectionHeading
          eyebrow="FAQ"
          title="Key points to know"
          accent="before you start."
          description="Straight answers about data, accounts, the AI analyst and what Vantick will never do."
        />

        <div className="mx-auto mt-12 max-w-[860px] space-y-2.5">
          {FAQ.map((item) => (
            <details key={item.q} className="group rounded-[18px] border border-line bg-surface transition open:border-line-strong">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4.5 text-[15.5px] font-medium text-ink [&::-webkit-details-marker]:hidden sm:px-6">
                {item.q}
                <ChevronDown size={18} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="px-5 pb-5 text-[14px] leading-[1.7] text-muted sm:px-6">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
