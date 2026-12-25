import { beforeEach, describe, expect, it } from "vitest";
import { encodeEmojiGlyph, encodeIconGlyph, SLK_EMOJIS } from "@/lib/slk-glyphs";
import { DEFAULT_FAVOURITES_BAR_POSITION, snapshotConfig, useChart, type ChartConfig, type Drawing } from "./chart";

const KEY = "binance:BTCUSDT:1h";
const OTHER = "yahoo:EURUSD=X:1h";

function makeDrawing(patch: Partial<Drawing> = {}): Omit<Drawing, "id" | "createdAt"> {
  return {
    kind: "trend",
    points: [
      { time: 1_700_000_000, price: 100 },
      { time: 1_700_003_600, price: 110 },
    ],
    color: "#2962ff",
    width: 1.4,
    ...patch,
  };
}

beforeEach(() => {
  useChart.setState({
    drawings: {},
    drawingUpdatedAt: {},
    drawingTemplates: [],
    defaultDrawingTemplateId: null,
    drawingClipboard: null,
    past: [],
    future: [],
    toolStyles: {},
    recentGlyphs: [],
    favouriteTools: [],
    favouritesBarVisible: true,
    favouritesBarOrientation: "horizontal",
    favouritesBarSize: "regular",
    favouritesBarPosition: { ...DEFAULT_FAVOURITES_BAR_POSITION },
  });
});

describe("drawing mutations", () => {
  it("stamps created/updated timestamps and per-context sync timestamps", () => {
    const st = useChart.getState();
    const id = st.addDrawing(KEY, makeDrawing());
    const added = useChart.getState().drawings[KEY]![0]!;
    expect(added.updatedAt).toBe(added.createdAt);
    expect(useChart.getState().drawingUpdatedAt[KEY]).toBeGreaterThan(0);

    const before = useChart.getState().drawingUpdatedAt[KEY]!;
    useChart.getState().updateDrawing(KEY, id, { color: "#ff0000" }, false);
    expect(useChart.getState().drawings[KEY]![0]!.color).toBe("#ff0000");
    expect(useChart.getState().drawingUpdatedAt[KEY]).toBeGreaterThanOrEqual(before);
  });

  it("duplicates a drawing with a new id and a deep-copied settings object", () => {
    const id = useChart.getState().addDrawing(KEY, makeDrawing({ kind: "fib", extra: { fib: { reverse: true, backgroundOpacity: 20 } } }));
    const cloneId = useChart.getState().duplicateDrawing(KEY, id);
    expect(cloneId).toBeTruthy();
    expect(cloneId).not.toBe(id);
    const list = useChart.getState().drawings[KEY]!;
    expect(list).toHaveLength(2);
    list[0]!.extra!.fib!.reverse = false;
    expect(list[1]!.extra!.fib!.reverse).toBe(true);
  });

  it("copies to the in-memory clipboard and pastes with an optional offset", () => {
    const id = useChart.getState().addDrawing(KEY, makeDrawing({ locked: true, hidden: true }));
    expect(useChart.getState().copyDrawing(KEY, id)).toBe(true);
    expect(useChart.getState().drawingClipboard?.locked).toBeUndefined();
    const pasted = useChart.getState().pasteDrawing(KEY, { dt: 3600, dp: 5 });
    expect(pasted).toBeTruthy();
    const copy = useChart.getState().drawings[KEY]!.find((d) => d.id === pasted)!;
    expect(copy.points[0]).toEqual({ time: 1_700_003_600, price: 105 });
    expect(copy.locked).toBeUndefined();
  });

  it("keeps emptied contexts on clear-all so the clear can sync, and undo restores them", () => {
    useChart.getState().addDrawing(KEY, makeDrawing());
    useChart.getState().addDrawing(OTHER, makeDrawing());
    useChart.getState().clearAllDrawings();
    const drawings = useChart.getState().drawings;
    expect(drawings[KEY]).toEqual([]);
    expect(drawings[OTHER]).toEqual([]);
    useChart.getState().undoDrawings();
    expect(useChart.getState().drawings[KEY]).toHaveLength(1);
  });
});

describe("Recently used glyphs", () => {
  it("keeps picked emoji/icon glyphs most recent first, deduped, and ignores plain text", () => {
    const heart = encodeIconGlyph("heart");
    const rocket = encodeEmojiGlyph("1f680");
    const st = useChart.getState();

    st.pushRecentGlyph(heart);
    st.pushRecentGlyph(rocket);
    st.pushRecentGlyph(heart);
    st.pushRecentGlyph(" \u25B2 ");
    st.pushRecentGlyph("emoji:not-a-codepoint");

    expect(useChart.getState().recentGlyphs).toEqual([heart, rocket]);
  });

  it("caps the list at 18 glyphs", () => {
    const st = useChart.getState();
    const glyphs = SLK_EMOJIS.slice(0, 20).map((e) => encodeEmojiGlyph(e.id));
    for (const glyph of glyphs) st.pushRecentGlyph(glyph);
    const recent = useChart.getState().recentGlyphs;
    expect(recent).toHaveLength(18);
    expect(recent[0]).toBe(glyphs[19]);
    expect(recent).not.toContain(glyphs[0]);
  });
});

describe("drawing templates", () => {
  it("saves, lists, applies and deletes templates with a persistent default", () => {
    const id = useChart.getState().addDrawing(KEY, makeDrawing({ kind: "trend", color: "#00aa00", width: 2.5 }));
    const source = useChart.getState().drawings[KEY]![0]!;
    const templateId = useChart.getState().saveDrawingTemplate(source, "Green trend");
    expect(useChart.getState().drawingTemplates[0]).toMatchObject({ id: templateId, name: "Green trend", kind: "trend", color: "#00aa00", width: 2.5 });
    useChart.getState().setDefaultDrawingTemplate(templateId);
    expect(useChart.getState().defaultDrawingTemplateId).toBe(templateId);

    useChart.getState().updateDrawing(KEY, id, { color: "#ff0000", width: 1 });
    useChart.getState().applyTemplateToDrawing(KEY, id, templateId);
    expect(useChart.getState().drawings[KEY]![0]!.color).toBe("#00aa00");
    expect(useChart.getState().drawings[KEY]![0]!.width).toBe(2.5);

    useChart.getState().deleteDrawingTemplate(templateId);
    expect(useChart.getState().drawingTemplates).toHaveLength(0);
    expect(useChart.getState().defaultDrawingTemplateId).toBeNull();
  });

  it("refuses to apply a template captured from another tool", () => {
    const id = useChart.getState().addDrawing(KEY, makeDrawing({ kind: "fib", extra: { fib: { reverse: true } } }));
    const fib = useChart.getState().drawings[KEY]![0]!;
    const templateId = useChart.getState().saveDrawingTemplate(fib, "Fib");
    const rectId = useChart.getState().addDrawing(KEY, makeDrawing({ kind: "rect", color: "#111111" }));
    useChart.getState().applyTemplateToDrawing(KEY, rectId, templateId);
    expect(useChart.getState().drawings[KEY]!.find((d) => d.id === rectId)!.color).toBe("#111111");
    expect(id).toBeTruthy();
  });
});

describe("cloud drawing merge", () => {
  it("adopts newer remote contexts, keeps newer local edits and records remote timestamps", () => {
    useChart.setState({
      drawings: { [KEY]: [{ ...makeDrawing(), id: "local", createdAt: "2026-01-01T00:00:00.000Z" }] },
      drawingUpdatedAt: { [KEY]: 2000 },
    });
    useChart.getState().mergeCloudDrawings(
      {
        [KEY]: [{ ...makeDrawing({ color: "#222222" }), id: "remote", createdAt: "2026-01-02T00:00:00.000Z" }],
        [OTHER]: [{ ...makeDrawing(), id: "remote-only", createdAt: "2026-01-02T00:00:00.000Z" }],
      },
      { [KEY]: 3000, [OTHER]: 1000 },
    );
    const s = useChart.getState();
    expect(s.drawings[KEY]![0]!.id).toBe("remote");
    expect(s.drawingUpdatedAt[KEY]).toBe(3000);
    expect(s.drawings[OTHER]![0]!.id).toBe("remote-only");
    expect(s.drawingUpdatedAt[OTHER]).toBe(1000);
  });

  it("does not let an older remote snapshot overwrite a newer local edit", () => {
    useChart.setState({
      drawings: { [KEY]: [{ ...makeDrawing({ color: "#00ff00" }), id: "local", createdAt: "2026-01-01T00:00:00.000Z" }] },
      drawingUpdatedAt: { [KEY]: 9000 },
    });
    useChart.getState().mergeCloudDrawings({ [KEY]: [{ ...makeDrawing({ color: "#ff0000" }), id: "remote", createdAt: "2026-01-01T00:00:00.000Z" }] }, { [KEY]: 1000 });
    expect(useChart.getState().drawings[KEY]![0]!.id).toBe("local");
    expect(useChart.getState().drawingUpdatedAt[KEY]).toBe(9000);
  });

  it("adopts a newer remote clear", () => {
    useChart.setState({
      drawings: { [KEY]: [{ ...makeDrawing(), id: "local", createdAt: "2026-01-01T00:00:00.000Z" }] },
      drawingUpdatedAt: { [KEY]: 1000 },
    });
    useChart.getState().mergeCloudDrawings({ [KEY]: [] }, { [KEY]: 5000 });
    expect(useChart.getState().drawings[KEY]).toEqual([]);
    expect(useChart.getState().drawingUpdatedAt[KEY]).toBe(5000);
  });
});

describe("chart tabs", () => {
  function resetTabs() {
    const base = {
      layout: 1 as const,
      slots: [
        { provider: "binance" as const, symbol: "BTCUSDT", timeframe: "1h" as const },
        { provider: "binance" as const, symbol: "ETHUSDT", timeframe: "15m" as const },
        { provider: "binance" as const, symbol: "SOLUSDT", timeframe: "4h" as const },
        { provider: "yahoo" as const, symbol: "EURUSD=X", timeframe: "1d" as const },
      ],
      activeSlot: 0,
    };
    const current = useChart.getState();
    const config: ChartConfig = snapshotConfig({
      ...base,
      indicators: [],
      appearance: current.appearance,
      smc: current.smc,
    });
    useChart.setState({
      ...base,
      indicators: [],
      tabs: [{ id: "main", config }],
      activeTabId: "main",
    });
  }

  beforeEach(resetTabs);

  it("adds a tab that clones the active chart right after it and becomes active", () => {
    const id = useChart.getState().addTab();
    const st = useChart.getState();
    expect(st.tabs.map((t) => t.id)).toEqual(["main", id]);
    expect(st.activeTabId).toBe(id);
    expect(st.tabs[1]!.config.slots[0]).toEqual({ provider: "binance", symbol: "BTCUSDT", timeframe: "1h" });
  });

  it("keeps timeframe, layout and indicators independent per tab", () => {
    const first = useChart.getState().addTab();
    useChart.getState().setSlotTimeframe(0, "4h");
    useChart.getState().addIndicator("rsi");
    useChart.getState().setLayout(2);

    useChart.getState().setActiveTab("main");
    expect(useChart.getState().slots[0]).toEqual({ provider: "binance", symbol: "BTCUSDT", timeframe: "1h" });
    expect(useChart.getState().indicators).toHaveLength(0);
    expect(useChart.getState().layout).toBe(1);

    useChart.getState().setActiveTab(first);
    expect(useChart.getState().slots[0]!.timeframe).toBe("4h");
    expect(useChart.getState().indicators.map((i) => i.type)).toEqual(["rsi"]);
    expect(useChart.getState().layout).toBe(2);
  });

  it("selects the next tab when the active one closes, else the previous, and never closes the last tab", () => {
    const a = useChart.getState().addTab();
    const b = useChart.getState().addTab();

    useChart.getState().setActiveTab(a);
    useChart.getState().closeTab(a);
    expect(useChart.getState().tabs.map((t) => t.id)).toEqual(["main", b]);
    expect(useChart.getState().activeTabId).toBe(b);

    useChart.getState().closeTab(b);
    expect(useChart.getState().tabs.map((t) => t.id)).toEqual(["main"]);
    expect(useChart.getState().activeTabId).toBe("main");

    useChart.getState().closeTab("main");
    expect(useChart.getState().tabs).toHaveLength(1);
  });

  it("duplicates a tab after it without copying the custom name and activates the copy", () => {
    const a = useChart.getState().addTab();
    useChart.getState().renameTab(a, "Scalps");
    useChart.getState().setSlotTimeframe(0, "15m");

    useChart.getState().duplicateTab(a);
    const st = useChart.getState();
    expect(st.tabs).toHaveLength(3);
    expect(st.tabs[1]!.id).toBe(a);
    expect(st.tabs[1]!.name).toBe("Scalps");
    expect(st.tabs[2]!.id).not.toBe(a);
    expect(st.tabs[2]!.name).toBeUndefined();
    expect(st.activeTabId).toBe(st.tabs[2]!.id);
    expect(st.slots[0]!.timeframe).toBe("15m");
  });

  it("renames a tab, clears the name when empty, and closeOtherTabs activates the kept tab", () => {
    const a = useChart.getState().addTab();
    useChart.getState().renameTab(a, "  My EUR  ");
    expect(useChart.getState().tabs.find((t) => t.id === a)?.name).toBe("My EUR");
    useChart.getState().renameTab(a, "   ");
    expect(useChart.getState().tabs.find((t) => t.id === a)?.name).toBeUndefined();

    useChart.getState().addTab();
    useChart.getState().closeOtherTabs("main");
    expect(useChart.getState().tabs.map((t) => t.id)).toEqual(["main"]);
    expect(useChart.getState().activeTabId).toBe("main");
  });

  it("cycles tabs forwards and backwards with wraparound", () => {
    const a = useChart.getState().addTab();
    useChart.getState().addTab();
    useChart.getState().setActiveTab("main");
    useChart.getState().cycleTab(1);
    expect(useChart.getState().activeTabId).toBe(a);
    useChart.getState().cycleTab(-1);
    expect(useChart.getState().activeTabId).toBe("main");
  });
});

describe("favourites bar", () => {
  it("appends starred tools in order and reveals a hidden bar when a tool is added", () => {
    useChart.getState().setFavouritesBarVisible(false);
    useChart.getState().toggleFavouriteTool("trend");
    useChart.getState().toggleFavouriteTool("icon");
    expect(useChart.getState().favouriteTools).toEqual(["trend", "icon"]);
    expect(useChart.getState().favouritesBarVisible).toBe(true);

    useChart.getState().setFavouritesBarVisible(false);
    useChart.getState().toggleFavouriteTool("channel");
    expect(useChart.getState().favouriteTools).toEqual(["trend", "icon", "channel"]);
    expect(useChart.getState().favouritesBarVisible).toBe(true);
  });

  it("removes a starred tool without forcing the bar back on", () => {
    useChart.getState().toggleFavouriteTool("trend");
    useChart.getState().toggleFavouriteTool("channel");
    useChart.getState().setFavouritesBarVisible(false);
    useChart.getState().toggleFavouriteTool("trend");
    expect(useChart.getState().favouriteTools).toEqual(["channel"]);
    expect(useChart.getState().favouritesBarVisible).toBe(false);
  });

  it("remembers orientation, density and clamps the dragged anchor to percentages", () => {
    useChart.getState().setFavouritesBarOrientation("vertical");
    useChart.getState().setFavouritesBarSize("compact");
    useChart.getState().setFavouritesBarPosition({ x: 140, y: -4.567 });
    const st = useChart.getState();
    expect(st.favouritesBarOrientation).toBe("vertical");
    expect(st.favouritesBarSize).toBe("compact");
    expect(st.favouritesBarPosition).toEqual({ x: 100, y: 0 });
  });
});
