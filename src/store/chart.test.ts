import { beforeEach, describe, expect, it } from "vitest";
import {
  CHART_TIMEZONES,
  DEFAULT_APPEARANCE,
  DEFAULT_SMC,
  DEFAULT_SMC_OPTIONS,
  normalizeAppearance,
  normalizeSmcSettings,
  structureOptionsFromSmc,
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

describe("chart store — Phase 2 drawing management", () => {
  const key = "binance:BTCUSDT:1h";
  const p1 = { time: 1_700_000_000, price: 100 };
  const p2 = { time: 1_700_003_600, price: 110 };

  beforeEach(() => {
    useChart.setState({
      drawings: {},
      drawingUpdatedAt: {},
      past: [],
      future: [],
      activeTool: "pointer",
      favoriteTools: ["trend", "horizontal"],
      toolDefaults: {},
      drawingTemplates: [],
    });
  });

  it("tracks per-context timestamps for merge-safe sync", () => {
    const s = useChart.getState();
    const id = s.addDrawing(key, { kind: "trend", points: [p1, p2], color: "#fff", width: 1.5 });
    const firstStamp = useChart.getState().drawingUpdatedAt[key];
    expect(firstStamp).toBeGreaterThan(0);
    useChart.getState().updateDrawing(key, id, { color: "#f00" });
    expect(useChart.getState().drawingUpdatedAt[key]).toBeGreaterThanOrEqual(firstStamp!);
    useChart.getState().undoDrawings();
    expect(useChart.getState().drawingUpdatedAt[key]).toBeGreaterThanOrEqual(firstStamp!);
  });

  it("supports multi-select update, duplicate, delete and z-order", () => {
    const s = useChart.getState();
    const a = s.addDrawing(key, { kind: "horizontal", points: [p1], color: "#fff", width: 1 });
    const b = s.addDrawing(key, { kind: "vertical", points: [p2], color: "#fff", width: 1 });
    useChart.getState().updateDrawings(key, [a, b], { locked: true, width: 2.5 });
    expect(useChart.getState().drawings[key]!.every((d) => d.locked && d.width === 2.5)).toBe(true);
    const copies = useChart.getState().duplicateDrawings(key, [a, b]);
    expect(copies).toHaveLength(2);
    expect(new Set(copies).size).toBe(2);
    expect(useChart.getState().drawings[key]).toHaveLength(4);
    expect(useChart.getState().drawings[key]!.find((d) => d.id === copies[0])!.locked).toBe(false);
    useChart.getState().removeDrawings(key, copies);
    expect(useChart.getState().drawings[key]).toHaveLength(2);

    useChart.getState().reorderDrawing(key, a, "forward");
    expect(useChart.getState().drawings[key]!.map((d) => d.id)).toEqual([b, a]);
    useChart.getState().reorderDrawing(key, a, "forward");
    expect(useChart.getState().drawings[key]!.map((d) => d.id)).toEqual([b, a]);
    useChart.getState().reorderDrawing(key, a, "backward");
    expect(useChart.getState().drawings[key]!.map((d) => d.id)).toEqual([a, b]);
  });

  it("hides and locks all drawings on a chart with undo support", () => {
    const s = useChart.getState();
    s.addDrawing(key, { kind: "horizontal", points: [p1], color: "#fff", width: 1 });
    s.addDrawing(key, { kind: "vertical", points: [p2], color: "#fff", width: 1 });
    useChart.getState().setAllHidden(key, true);
    expect(useChart.getState().drawings[key]!.every((d) => d.hidden)).toBe(true);
    useChart.getState().setAllLocked(key, true);
    expect(useChart.getState().drawings[key]!.every((d) => d.locked)).toBe(true);
    const pastLen = useChart.getState().past.length;
    useChart.getState().setAllLocked(key, true);
    expect(useChart.getState().past.length).toBe(pastLen);
    useChart.getState().undoDrawings();
    expect(useChart.getState().drawings[key]!.every((d) => d.locked)).toBe(false);
  });

  it("manages favourite tools, per-tool defaults and templates", () => {
    useChart.getState().toggleFavoriteTool("fib");
    expect(useChart.getState().favoriteTools).toContain("fib");
    useChart.getState().toggleFavoriteTool("fib");
    expect(useChart.getState().favoriteTools).not.toContain("fib");

    useChart.getState().setToolDefault("rect", { color: "#123456", lineStyle: "dashed", fillOpacity: 0.3 });
    expect(useChart.getState().toolDefaults.rect).toEqual({ color: "#123456", lineStyle: "dashed", fillOpacity: 0.3 });
    useChart.getState().resetToolDefault("rect");
    expect(useChart.getState().toolDefaults.rect).toBeUndefined();

    const id = useChart.getState().addDrawing(key, { kind: "rect", points: [p1, p2], color: "#fff", width: 1 });
    const tpl = useChart.getState().saveDrawingTemplate("My zone", "rect", { color: "#00ff00", width: 2.5, lineStyle: "dotted", fillOpacity: 0.4, fontSize: 14, textColor: "#00ff00" });
    expect(useChart.getState().drawingTemplates).toHaveLength(1);
    useChart.getState().applyTemplate(key, [id], tpl);
    const applied = useChart.getState().drawings[key]![0]!;
    expect(applied).toMatchObject({ color: "#00ff00", width: 2.5, lineStyle: "dotted", fillOpacity: 0.4, fontSize: 14, textColor: "#00ff00" });
    useChart.getState().undoDrawings();
    expect(useChart.getState().drawings[key]![0]!.color).toBe("#fff");
    useChart.getState().deleteDrawingTemplate(tpl);
    expect(useChart.getState().drawingTemplates).toHaveLength(0);
  });

  it("merges cloud drawings by timestamp without clobbering newer local edits", () => {
    const localId = useChart.getState().addDrawing(key, { kind: "horizontal", points: [p1], color: "#fff", width: 1 });
    const otherKey = "yahoo:AAPL:1d";
    const remoteNewer = { drawings: [{ id: "remote-1", kind: "trend" as const, points: [p1, p2], color: "#f00", width: 1, createdAt: "2026-01-01T00:00:00.000Z" }], updatedAt: Date.now() + 10_000 };
    const remoteOlder = { drawings: [{ id: "remote-2", kind: "trend" as const, points: [p1, p2], color: "#0f0", width: 1, createdAt: "2026-01-01T00:00:00.000Z" }], updatedAt: 1 };
    useChart.getState().mergeCloudDrawings({ [key]: remoteOlder, [otherKey]: remoteNewer });
    expect(useChart.getState().drawings[key]!.map((d) => d.id)).toEqual([localId]);
    expect(useChart.getState().drawings[otherKey]![0]!.id).toBe("remote-1");
    expect(useChart.getState().drawingUpdatedAt[otherKey]).toBe(remoteNewer.updatedAt);
  });

  it("migrates legacy v3 state to v4 defaults", () => {
    const migrate = useChart.persist.getOptions().migrate;
    expect(migrate).toBeTruthy();
    const legacy = {
      activeTool: "cursor",
      drawings: { [key]: [{ id: "old", kind: "channel", points: [p1, p2], color: "#fff", width: 1, createdAt: "2025-01-01T00:00:00.000Z" }] },
      appearance: DEFAULT_APPEARANCE,
    };
    const migrated = migrate!(legacy, 3) as Partial<ReturnType<typeof useChart.getState>>;
    expect(migrated.activeTool).toBe("pointer");
    expect(migrated.favoriteTools?.length).toBeGreaterThan(0);
    expect(migrated.toolDefaults).toEqual({});
    expect(migrated.drawingTemplates).toEqual([]);
    expect(migrated.drawingUpdatedAt?.[key]).toBeGreaterThan(0);
  });
});

describe("chart store — Phase 4 SMC settings migration", () => {
  it("keeps legacy seven-toggle settings and fills new controls with defaults", () => {
    const legacy = { swings: true, labels: true, events: true, fvg: true, orderBlocks: false, liquidity: true, dealingRange: false };
    const normalized = normalizeSmcSettings(legacy);
    expect(normalized.swings).toBe(true);
    expect(normalized.labels).toBe(true);
    expect(normalized.events).toBe(true);
    expect(normalized.fvg).toBe(true);
    expect(normalized.orderBlocks).toBe(false);
    expect(normalized.liquidity).toBe(true);
    expect(normalized.dealingRange).toBe(false);
    expect(normalized.internalStructure).toBe(false);
    expect(normalized.fvgMidpoint).toBe(false);
    expect(normalized.options).toEqual(DEFAULT_SMC_OPTIONS);
    expect(normalized.colors).toEqual(DEFAULT_SMC.colors);
    expect(normalized.timeframes).toEqual([]);
  });

  it("clamps malformed options, timezones, colours and timeframes", () => {
    const normalized = normalizeSmcSettings({
      swings: "yes",
      killZones: true,
      colors: { bullish: " #abcdef ", bearish: 5 },
      options: {
        swingLength: 999,
        internalSwingLength: 0,
        equalTolerancePct: -3,
        rangeLookback: 2,
        displacementAtr: "oops",
        voidAtrMultiple: 100,
        openingRangeMinutes: 500,
        historicalDepth: -10,
        sessionTimezone: "Bad/Zone",
      },
      timeframes: ["1h", "nope", "4h"],
    });
    expect(normalized.swings).toBe(false);
    expect(normalized.killZones).toBe(true);
    expect(normalized.colors.bullish).toBe("#abcdef");
    expect(normalized.colors.bearish).toBe("");
    expect(normalized.options.swingLength).toBe(50);
    expect(normalized.options.internalSwingLength).toBe(1);
    expect(normalized.options.equalTolerancePct).toBe(0);
    expect(normalized.options.rangeLookback).toBe(5);
    expect(normalized.options.displacementAtr).toBe(DEFAULT_SMC_OPTIONS.displacementAtr);
    expect(normalized.options.voidAtrMultiple).toBe(20);
    expect(normalized.options.openingRangeMinutes).toBe(240);
    expect(normalized.options.historicalDepth).toBe(0);
    expect(normalized.options.sessionTimezone).toBe("America/New_York");
    expect(normalized.timeframes).toEqual(["1h", "4h"]);
    expect(normalizeSmcSettings(null)).toEqual(DEFAULT_SMC);
  });

  it("updates nested SMC options without dropping sibling fields and resets cleanly", () => {
    useChart.getState().updateSmc({ fvg: true, options: { ...DEFAULT_SMC_OPTIONS, swingLength: 5 } });
    useChart.getState().updateSmc({ colors: { bullish: "#00ff00", bearish: "", zone: "", neutral: "" } });
    const smc = useChart.getState().smc;
    expect(smc.fvg).toBe(true);
    expect(smc.options.swingLength).toBe(5);
    expect(smc.options.rangeLookback).toBe(DEFAULT_SMC_OPTIONS.rangeLookback);
    expect(smc.colors.bullish).toBe("#00ff00");
    const opts = structureOptionsFromSmc(smc, "1h");
    expect(opts.swingLength).toBe(5);
    expect(opts.timeframe).toBe("1h");
    expect(opts.timeframes).toEqual([]);
    useChart.getState().resetSmc();
    expect(useChart.getState().smc).toEqual(DEFAULT_SMC);
  });

  it("migrates v5 persisted state and saved layouts to the v6 SMC shape", () => {
    const migrate = useChart.persist.getOptions().migrate;
    expect(migrate).toBeTruthy();
    const legacySmc = { swings: true, labels: false, events: true, fvg: true, orderBlocks: true, liquidity: false, dealingRange: true };
    const legacy = {
      activeTool: "pointer",
      appearance: DEFAULT_APPEARANCE,
      smc: legacySmc,
      savedLayouts: [
        {
          id: "lay-1",
          name: "Legacy",
          savedAt: "2025-01-01T00:00:00.000Z",
          config: {
            layout: 1,
            slots: [{ provider: "binance", symbol: "BTCUSDT", timeframe: "1h" }],
            activeSlot: 0,
            indicators: [],
            appearance: DEFAULT_APPEARANCE,
            smc: legacySmc,
          },
        },
      ],
    };
    const migrated = migrate!(legacy, 5) as Partial<ReturnType<typeof useChart.getState>>;
    expect(migrated.smc?.swings).toBe(true);
    expect(migrated.smc?.dealingRange).toBe(true);
    expect(migrated.smc?.options).toEqual(DEFAULT_SMC_OPTIONS);
    expect(migrated.smc?.timeframes).toEqual([]);
    expect(migrated.savedLayouts?.[0]?.config.smc.swings).toBe(true);
    expect(migrated.savedLayouts?.[0]?.config.smc.options).toEqual(DEFAULT_SMC_OPTIONS);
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

  it("persists v6 state without undo history", () => {
    useChart.getState().setAutoScale(false);
    useChart.getState().setPaneStretch("p", [1, 0.5]);
    useChart.getState().toggleFavoriteTool("fibTimeZones");
    const raw = localStorage.getItem("vantick.chart.v1");
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { version: number; state: Record<string, unknown> };
    expect(parsed.version).toBe(6);
    expect(parsed.state.autoScale).toBe(false);
    expect(parsed.state.paneStretch).toEqual({ p: [1, 0.5] });
    expect(parsed.state.favoriteTools).toContain("fibTimeZones");
    expect(parsed.state.indicatorPresets).toEqual([]);
    expect(parsed.state.customScripts).toEqual([]);
    expect(parsed.state.drawingUpdatedAt).toBeDefined();
    expect(parsed.state.toolDefaults).toBeDefined();
    expect(parsed.state.drawingTemplates).toBeDefined();
    expect(parsed.state.past).toBeUndefined();
    expect(parsed.state.future).toBeUndefined();
  });
});

describe("chart store — indicator styling, presets and custom scripts", () => {
  const SCRIPT = "pane: overlay\ninput length = 10 min 2 max 100\nplot ma = sma(close, length)\nplot gap = ma - close";

  it("adds indicators with normalized default styles and instance colours", () => {
    const s = useChart.getState();
    const first = s.addIndicator("sma");
    const second = s.addIndicator("sma");
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    const list = useChart.getState().indicators;
    expect(list).toHaveLength(2);
    expect(list[0]!.style.colors).toEqual(["#2962ff"]);
    expect(list[1]!.style.colors).toEqual(["#f59e0b"]);
    expect(list[0]!.style.lineWidth).toBe(2);
    expect(list[0]!.style.pane).toBe("auto");
    expect(s.addIndicator("custom")).toBeUndefined();
    expect(useChart.getState().indicators).toHaveLength(2);
  });

  it("updates per-instance colours, width, line style, opacity, plot visibility and pane", () => {
    const id = useChart.getState().addIndicator("rsi")!;
    const s = useChart.getState();
    s.setIndicatorStyle(id, { colors: ["#123456"], lineWidth: 99, opacity: 0, lineStyle: "dashed", plots: { rsi: false }, pane: "own" });
    let ind = useChart.getState().indicators.find((i) => i.id === id)!;
    expect(ind.style).toMatchObject({ colors: ["#123456"], lineWidth: 4, opacity: 0.1, lineStyle: "dashed", plots: { rsi: false }, pane: "own" });
    useChart.getState().setIndicatorStyle(id, { lineWidth: 3 });
    ind = useChart.getState().indicators.find((i) => i.id === id)!;
    expect(ind.style.lineWidth).toBe(3);
    expect(ind.style.colors).toEqual(["#123456"]);
    expect(ind.style.plots).toEqual({ rsi: false });
    expect(ind.style.pane).toBe("own");
  });

  it("reorders indicators up and down", () => {
    const s = useChart.getState();
    s.addIndicator("sma");
    s.addIndicator("rsi");
    s.addIndicator("atr");
    const [a, b, c] = useChart.getState().indicators;
    s.reorderIndicator(c!.id, "up");
    expect(useChart.getState().indicators.map((i) => i.id)).toEqual([a!.id, c!.id, b!.id]);
    s.reorderIndicator(c!.id, "down");
    expect(useChart.getState().indicators.map((i) => i.id)).toEqual([a!.id, b!.id, c!.id]);
    s.reorderIndicator(a!.id, "up");
    s.reorderIndicator(c!.id, "down");
    expect(useChart.getState().indicators.map((i) => i.id)).toEqual([a!.id, b!.id, c!.id]);
  });

  it("saves, restores, deletes and cloud-replaces indicator presets", () => {
    const s = useChart.getState();
    expect(s.saveIndicatorPreset("Empty")).toBeNull();
    const smaId = s.addIndicator("sma")!;
    s.addIndicator("vwap");
    s.setIndicatorStyle(smaId, { colors: ["#00ff00"], lineWidth: 3, pane: "own", plots: { sma: true } });
    const presetId = s.saveIndicatorPreset("  My stack ");
    expect(presetId).toBeTruthy();
    expect(useChart.getState().indicatorPresets).toHaveLength(1);
    expect(useChart.getState().indicatorPresets[0]!.name).toBe("My stack");
    expect(useChart.getState().indicatorPresets[0]!.indicators).toHaveLength(2);
    expect(s.saveIndicatorPreset("   ")).toBeNull();

    // Mutate the live chart, then restore the preset.
    useChart.setState({ indicators: [] });
    expect(useChart.getState().restoreIndicatorPreset(presetId!)).toBe(true);
    const restored = useChart.getState().indicators;
    expect(restored.map((i) => i.type)).toEqual(["sma", "vwap"]);
    expect(restored[0]!.style).toMatchObject({ colors: ["#00ff00"], lineWidth: 3, pane: "own" });
    expect(useChart.getState().restoreIndicatorPreset("missing")).toBe(false);

    useChart.getState().deleteIndicatorPreset(presetId!);
    expect(useChart.getState().indicatorPresets).toHaveLength(0);

    useChart.getState().replaceIndicatorPresets([
      {
        id: "cloud",
        name: "Cloud preset",
        indicators: [{ id: "x", type: "rsi", params: { period: 21 }, visible: true, style: { colors: ["#abcdef"], lineWidth: 2, lineStyle: "solid", opacity: 1, plots: {}, pane: "auto" } }],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    expect(useChart.getState().indicatorPresets[0]!.id).toBe("cloud");
    expect(useChart.getState().indicatorPresets[0]!.indicators[0]!.params.period).toBe(21);
  });

  it("validates, saves, updates and deletes custom scripts and their chart instances", () => {
    const s = useChart.getState();
    expect(s.saveCustomScript({ name: "Broken", source: "plot a = sma(close, 0)" })).toBeNull();
    expect(s.saveCustomScript({ name: "   ", source: SCRIPT })).toBeNull();

    const id = s.saveCustomScript({ name: "My MA", description: "Two plots", source: SCRIPT });
    expect(id).toBeTruthy();
    expect(useChart.getState().customScripts).toHaveLength(1);
    expect(useChart.getState().customScripts[0]).toMatchObject({ id, name: "My MA", description: "Two plots", source: SCRIPT });
    const createdAt = useChart.getState().customScripts[0]!.createdAt;

    const updatedId = useChart.getState().saveCustomScript({ id: id!, name: "My MA v2", description: "Updated", source: SCRIPT });
    expect(updatedId).toBe(id);
    expect(useChart.getState().customScripts).toHaveLength(1);
    expect(useChart.getState().customScripts[0]!.name).toBe("My MA v2");
    expect(useChart.getState().customScripts[0]!.createdAt).toBe(createdAt);

    const indId = useChart.getState().addCustomIndicator(id!);
    expect(indId).toBeTruthy();
    const ind = useChart.getState().indicators.find((i) => i.id === indId)!;
    expect(ind.type).toBe("custom");
    expect(ind.scriptId).toBe(id);
    expect(ind.params.length).toBe(10);

    useChart.getState().addIndicator("sma");
    useChart.getState().deleteCustomScript(id!);
    expect(useChart.getState().customScripts).toHaveLength(0);
    expect(useChart.getState().indicators.some((i) => i.type === "custom")).toBe(false);
    expect(useChart.getState().indicators.some((i) => i.type === "sma")).toBe(true);
    expect(useChart.getState().addCustomIndicator("missing")).toBeUndefined();
  });
});
