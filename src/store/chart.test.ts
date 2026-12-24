import { beforeEach, describe, expect, it } from "vitest";
import {
  CHART_TIMEZONES,
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  useChart,
} from "./chart";

const initialState = useChart.getState();

beforeEach(() => {
  useChart.setState({ ...initialState, appearance: { ...DEFAULT_APPEARANCE } });
});

describe("chart store — layout and slots", () => {
  it("starts with a single clean chart slot", () => {
    const s = useChart.getState();
    expect(s.layout).toBe(1);
    expect(s.slots[0]).toEqual({ provider: "binance", symbol: "BTCUSDT", timeframe: "1h" });
    expect(s.indicators).toEqual([]);
    expect(s.autoScale).toBe(true);
    expect(s.priceScaleLocked).toBe(false);
  });

  it("clamps the active slot when shrinking the layout", () => {
    const s = useChart.getState();
    s.setLayout(4);
    s.setActiveSlot(3);
    expect(useChart.getState().activeSlot).toBe(3);
    s.setLayout(2);
    expect(useChart.getState().activeSlot).toBe(1);
    s.setActiveSlot(5);
    expect(useChart.getState().activeSlot).toBe(1);
  });

  it("resets the symbol when switching provider without a symbol patch", () => {
    const s = useChart.getState();
    s.updateSlot(0, { provider: "yahoo" });
    expect(useChart.getState().slots[0]!.symbol).toBe("AAPL");
    s.updateSlot(0, { provider: "demo" });
    expect(useChart.getState().slots[0]!.symbol).toBe("DEMO-BTC");
  });

  it("updates instrument and timeframe per slot", () => {
    const s = useChart.getState();
    s.setSlotInstrument(1, "yahoo", "EURUSD=X");
    s.setSlotTimeframe(1, "4h");
    expect(useChart.getState().slots[1]).toEqual({ provider: "yahoo", symbol: "EURUSD=X", timeframe: "4h" });
    expect(useChart.getState().slots[0]!.symbol).toBe("BTCUSDT");
  });
});

describe("chart store — indicators and appearance", () => {
  it("adds, toggles, parameterises and removes indicators", () => {
    const s = useChart.getState();
    s.addIndicator("rsi");
    const added = useChart.getState().indicators[0]!;
    expect(added.type).toBe("rsi");
    expect(added.visible).toBe(true);
    expect(added.params.period).toBe(14);
    s.addIndicator("rsi");
    expect(useChart.getState().indicators).toHaveLength(1);
    s.addIndicator("sma");
    s.addIndicator("sma");
    expect(useChart.getState().indicators.filter((i) => i.type === "sma")).toHaveLength(2);
    s.setIndicatorParams(added.id, { period: 21 });
    expect(useChart.getState().indicators.find((i) => i.id === added.id)!.params.period).toBe(21);
    s.toggleIndicator(added.id);
    expect(useChart.getState().indicators.find((i) => i.id === added.id)!.visible).toBe(false);
    s.removeIndicator(added.id);
    expect(useChart.getState().indicators.some((i) => i.id === added.id)).toBe(false);
  });

  it("stores the full appearance settings and clamps numeric ranges", () => {
    const s = useChart.getState();
    s.updateAppearance({
      chartType: "heikinAshi",
      backgroundColor: "#0b0d10",
      gridHorizontalColor: "#222222",
      crosshairStyle: "dotted",
      pricePrecision: 4,
      scaleTop: 0.9,
      scaleBottom: -0.2,
      timezone: "Asia/Tokyo",
      sessions: true,
      candleBorder: true,
    });
    const app = useChart.getState().appearance;
    expect(app.chartType).toBe("heikinAshi");
    expect(app.backgroundColor).toBe("#0b0d10");
    expect(app.gridHorizontalColor).toBe("#222222");
    expect(app.crosshairStyle).toBe("dotted");
    expect(app.pricePrecision).toBe(4);
    expect(app.scaleTop).toBe(0.5);
    expect(app.scaleBottom).toBe(0);
    expect(app.timezone).toBe("Asia/Tokyo");
    expect(app.sessions).toBe(true);
    expect(app.candleBorder).toBe(true);
    s.resetAppearance();
    expect(useChart.getState().appearance).toEqual(DEFAULT_APPEARANCE);
  });

  it("normalizes partial or legacy appearance objects", () => {
    const normalized = normalizeAppearance({ upColor: "#123456", pricePrecision: 99, scaleTop: Number.NaN });
    expect(normalized.upColor).toBe("#123456");
    expect(normalized.pricePrecision).toBe(8);
    expect(normalized.scaleTop).toBe(0);
    expect(normalized.gridHorizontal).toBe(true);
    expect(normalized.crosshairStyle).toBe("dashed");
    expect(CHART_TIMEZONES.some((z) => z.value === normalized.timezone)).toBe(true);
  });
});

describe("chart store — view controls", () => {
  it("toggles auto scale and price scale lock", () => {
    useChart.getState().setAutoScale(false);
    expect(useChart.getState().autoScale).toBe(false);
    useChart.getState().setPriceScaleLocked(true);
    expect(useChart.getState().priceScaleLocked).toBe(true);
  });

  it("persists pane stretch factors with a minimum factor", () => {
    useChart.getState().setPaneStretch("binance:BTCUSDT:1h|ind:rsi", [1, 0.34]);
    expect(useChart.getState().paneStretch["binance:BTCUSDT:1h|ind:rsi"]).toEqual([1, 0.34]);
    useChart.getState().setPaneStretch("k", [0, 2]);
    expect(useChart.getState().paneStretch["k"]).toEqual([0.05, 2]);
  });
});

describe("chart store — drawings", () => {
  const key = "binance:BTCUSDT:1h";
  const point = { time: 1_700_000_000, price: 100 };

  it("adds drawings and supports undo/redo", () => {
    const s = useChart.getState();
    const id = s.addDrawing(key, { kind: "horizontal", points: [point], color: "#fff", width: 1 });
    expect(useChart.getState().drawings[key]).toHaveLength(1);
    expect(useChart.getState().past.length).toBe(1);
    useChart.getState().undoDrawings();
    expect(useChart.getState().drawings[key] ?? []).toHaveLength(0);
    useChart.getState().redoDrawings();
    expect(useChart.getState().drawings[key]).toHaveLength(1);
    useChart.getState().updateDrawing(key, id, { color: "#f00" });
    expect(useChart.getState().drawings[key]![0]!.color).toBe("#f00");
    useChart.getState().removeDrawing(key, id);
    expect(useChart.getState().drawings[key]).toHaveLength(0);
  });

  it("updates without history when dragging and clears a context", () => {
    const s = useChart.getState();
    const id = s.addDrawing(key, { kind: "trend", points: [point, { time: point.time + 60, price: 101 }], color: "#fff", width: 1 });
    const pastLen = useChart.getState().past.length;
    useChart.getState().updateDrawing(key, id, { points: [point, { time: point.time + 120, price: 102 }] }, false);
    expect(useChart.getState().past.length).toBe(pastLen);
    expect(useChart.getState().drawings[key]![0]!.points[1]!.price).toBe(102);
    useChart.getState().clearContextDrawings(key);
    expect(useChart.getState().drawings[key]).toHaveLength(0);
    expect(useChart.getState().past.length).toBe(pastLen + 1);
  });
});

describe("chart store — saved layouts and persistence", () => {
  it("saves, restores and deletes layouts with the new appearance fields", () => {
    const s = useChart.getState();
    s.setSlotInstrument(0, "yahoo", "EURUSD=X");
    s.updateAppearance({ chartType: "hollow", timezone: "Europe/London", sessions: true, scaleTop: 0.12 });
    const id = s.saveLayout("FX layout");
    const saved = useChart.getState().savedLayouts.find((l) => l.id === id)!;
    expect(saved.name).toBe("FX layout");
    expect(saved.config.appearance.timezone).toBe("Europe/London");
    expect(saved.config.appearance.sessions).toBe(true);

    s.setSlotInstrument(0, "binance", "BTCUSDT");
    s.updateAppearance({ chartType: "candles", timezone: "UTC", sessions: false });
    s.restoreLayout(id);
    const restored = useChart.getState();
    expect(restored.slots[0]).toEqual({ provider: "yahoo", symbol: "EURUSD=X", timeframe: "1h" });
    expect(restored.appearance.chartType).toBe("hollow");
    expect(restored.appearance.timezone).toBe("Europe/London");
    expect(restored.appearance.scaleTop).toBe(0.12);

    s.deleteLayout(id);
    expect(useChart.getState().savedLayouts).toHaveLength(0);
  });

  it("persists v3 state without undo history", () => {
    useChart.getState().setAutoScale(false);
    useChart.getState().setPaneStretch("p", [1, 0.5]);
    const raw = localStorage.getItem("vantick.chart.v1");
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { version: number; state: Record<string, unknown> };
    expect(parsed.version).toBe(3);
    expect(parsed.state.autoScale).toBe(false);
    expect(parsed.state.paneStretch).toEqual({ p: [1, 0.5] });
    expect(parsed.state.past).toBeUndefined();
    expect(parsed.state.future).toBeUndefined();
  });
});
