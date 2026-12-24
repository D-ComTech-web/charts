import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { analyzeStructure } from "@/lib/structure";
import type { Candle } from "@/lib/types";
import { DEFAULT_SMC, normalizeSmcSettings, type SmcSettings } from "@/store/chart";
import { getChartPalette } from "./palette";
import { SmcOverlay } from "./smc-overlay";

const START = Date.UTC(2026, 0, 5, 0, 0, 0) / 1000;
const HOUR = 3600;

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randomWalk(count: number): Candle[] {
  const rng = seeded(7);
  const out: Candle[] = [];
  let price = 100;
  for (let i = 0; i < count; i++) {
    const open = price;
    const close = Math.max(1, open + (rng() - 0.5) * 2.6);
    out.push({
      time: START + i * HOUR,
      open,
      high: Math.max(open, close) + rng() * 0.7,
      low: Math.min(open, close) - rng() * 0.7,
      close,
      volume: 1000,
    });
    price = close;
  }
  return out;
}

const candles = randomWalk(220);
const structure = analyzeStructure(candles, {
  swingLength: 2,
  internalSwingLength: 1,
  sessionTimezone: "UTC",
  displacementAtr: 0.8,
  voidAtrMultiple: 1,
  openingRangeMinutes: 60,
});
const palette = getChartPalette("dark");
const geom = { W: 900, H: 420 };
const xOfTime = (time: number) => ((time - START) / HOUR) * 4;
const yOfPrice = (price: number) => 400 - (price - 80) * 6;

function render(overrides: Partial<SmcSettings> = {}) {
  const settings = normalizeSmcSettings({ ...DEFAULT_SMC, labels: true, ...overrides });
  return renderToString(
    <svg>
      <SmcOverlay structure={structure} candles={candles} geom={geom} palette={palette} settings={settings} xOfTime={xOfTime} yOfPrice={yOfPrice} />
    </svg>,
  );
}

describe("SmcOverlay", () => {
  it("renders nothing when every toggle is off", () => {
    const html = render();
    expect(html).toContain('data-smc-layer="true"');
    expect(html).not.toContain("<rect");
    expect(html).not.toContain("<line");
  });

  it("draws each overlay group when its toggle is enabled", () => {
    const off = render();
    const all = render({
      swings: true,
      events: true,
      internalStructure: true,
      fvg: true,
      fvgMidpoint: true,
      liquidityVoids: true,
      orderBlocks: true,
      mitigationBlocks: true,
      supplyDemand: true,
      liquidity: true,
      displacement: true,
      inducement: true,
      dealingRange: true,
      ote: true,
      killZones: true,
      openingRanges: true,
      previousLevels: true,
      sessionLevels: true,
    });
    // React splits adjacent text nodes with comment markers; strip them for label checks.
    const text = all.replace(/<!-- -->/g, "");
    expect(text).toContain("PREMIUM");
    expect(text).toContain("DISCOUNT");
    expect(text).toContain("OTE 0.62–0.79");
    expect(text).toContain("FVG");
    expect(text).toContain("DISP");
    expect(text).toContain("London");
    expect(structure.events.length).toBeGreaterThan(0);
    expect(text.includes("BOS") || text.includes("CHoCH")).toBe(true);
    expect(structure.openingRanges.length).toBeGreaterThan(0);
    expect(structure.previousLevels.day).not.toBeNull();
    expect(text).toContain("OR");
    const rects = (html: string) => (html.match(/<(rect|line|path|circle|polygon)/g) ?? []).length;
    const baseline = rects(off);
    expect(rects(all)).toBeGreaterThan(baseline + 15);
    // Midpoint (CE) lines are drawn when fvgMidpoint is on.
    expect(all).toContain('stroke-dasharray="2 2"');
    // Representative single toggles each add their own geometry when data exists.
    const singles: Array<Partial<SmcSettings>> = [
      { killZones: true },
      { openingRanges: true },
      { previousLevels: true },
      { ote: true },
      { fvg: true },
      { internalStructure: true },
      { swings: true },
      { events: true },
      { displacement: true },
      { liquidity: true },
    ];
    for (const toggle of singles) {
      expect(rects(render(toggle)), JSON.stringify(toggle)).toBeGreaterThan(baseline);
    }
  });

  it("renders OTE and mitigation blocks even when their parent toggle is off", () => {
    const oteOnly = render({ ote: true });
    expect(oteOnly).toContain("OTE 0.62–0.79");
    const mbOnly = render({ mitigationBlocks: true });
    expect(mbOnly).toContain("MB");
  });

  it("applies custom colours instead of the theme palette", () => {
    const html = render({ swings: true, colors: { bullish: "#123456", bearish: "#654321", zone: "#abcdef", neutral: "#fedcba" } });
    expect(html).toContain("#123456");
  });
});
