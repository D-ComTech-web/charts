import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { Candle } from "@/lib/types";
import type { ChartSlot } from "@/store/chart";

// The canvas engine only runs in effects; stub it so the component can be
// server-rendered in Node as a render smoke test.
vi.mock("lightweight-charts", () => ({
  ColorType: { Solid: "solid" },
  CrosshairMode: { Normal: 0, Hidden: 2 },
  LineStyle: { Solid: 0, Dotted: 1, Dashed: 2, LargeDashed: 3, SparseDotted: 4 },
  TickMarkType: { Year: 0, Month: 1, DayOfMonth: 2, Time: 3, TimeWithSeconds: 4 },
  CandlestickSeries: {},
  BarSeries: {},
  LineSeries: {},
  AreaSeries: {},
  BaselineSeries: {},
  HistogramSeries: {},
  createChart: () => {
    throw new Error("createChart must not run during server rendering");
  },
}));

const { PriceChart } = await import("./PriceChart");

const slot: ChartSlot = { provider: "binance", symbol: "BTCUSDT", timeframe: "1h" };
const candles: Candle[] = [1, 2, 3].map((n) => ({
  time: 1_766_580_000 + n * 3600,
  open: 100 + n,
  high: 102 + n,
  low: 99 + n,
  close: 101 + n,
  volume: 10 * n,
}));

function render(overrides: Partial<Parameters<typeof PriceChart>[0]> = {}) {
  return renderToString(
    <PriceChart
      slot={slot}
      candles={candles}
      paneIndex={0}
      isActive
      onActivate={() => {}}
      selectedDrawingId={null}
      onSelectDrawing={() => {}}
      {...overrides}
    />,
  );
}

describe("PriceChart render smoke", () => {
  it("renders the legend, OHLC readout and chart canvas host", () => {
    const html = render();
    expect(html).toContain("BTCUSDT");
    expect(html).toContain("data-chart-canvas");
    expect(html).toContain("Binance");
    // Latest close (104) is formatted in the legend readout.
    expect(html).toContain("104.00");
    expect(html).toContain("Zoom in");
    expect(html).toContain("Toggle auto scale");
    expect(html).toContain("Toggle price scale lock");
    expect(html).toContain("Go to latest bars");
    expect(html).toContain("Toggle crosshair");
  });

  it("renders loading, error and empty states", () => {
    const loading = render({ candles: [], loading: true });
    expect(loading).toContain("Loading");
    expect(loading).toContain("animate-spin");
    const errored = render({ candles: [], error: "Provider unavailable", onRetry: () => {} });
    expect(errored).toContain("Could not load");
    expect(errored).toContain("Try again");
    expect(render({ candles: [] })).toContain("No candles returned");
  });

  it("renders the replay badge when replaying", () => {
    expect(render({ replay: true })).toContain("Replay");
  });
});
