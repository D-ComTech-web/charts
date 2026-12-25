import { describe, expect, it } from "vitest";
import type { Drawing } from "@/store/chart";
import {
  FIB_LEVEL_DEFAULTS,
  applyDrawingTemplate,
  captureDrawingStyle,
  defaultFibSettings,
  fibLevelColor,
  fibLevelFraction,
  fibLevelPrice,
  formatFibLabel,
  resolveFibSettings,
  resolvePositionStyle,
  templateMatchesKind,
  type DrawingTemplate,
} from "./drawing-settings";

function drawing(patch: Partial<Drawing> = {}): Drawing {
  return {
    id: "d1",
    kind: "fib",
    points: [
      { time: 1_700_000_000, price: 1.07371 },
      { time: 1_700_100_000, price: 1.06888 },
    ],
    color: "#ffb224",
    width: 1.4,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  };
}

describe("Fib retracement settings", () => {
  it("ships SLK's 24 levels with its default visibility", () => {
    const settings = defaultFibSettings();
    expect(settings.levels).toHaveLength(24);
    expect(settings.levels.slice(0, 11).map((l) => l.value)).toEqual([0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236]);
    expect(settings.levels.slice(0, 11).every((l) => l.enabled)).toBe(true);
    expect(settings.levels.slice(11).every((l) => !l.enabled)).toBe(true);
    expect(settings.background).toBe(true);
    expect(settings.backgroundOpacity).toBe(20);
    expect(settings.reverse).toBe(false);
    expect(settings.prices).toBe(true);
    expect(settings.levelLabels).toBe(true);
    expect(settings.fontSize).toBe(12);
    expect(settings.trendLine).toBe(true);
    expect(settings.extendLeft).toBe(false);
    expect(settings.extendRight).toBe(false);
    expect(settings.levels[0]).not.toBe(FIB_LEVEL_DEFAULTS[0]);
  });

  it("falls back to defaults for missing or malformed persisted settings", () => {
    const base = resolveFibSettings(drawing());
    expect(base.levels).toHaveLength(24);
    const dirty = resolveFibSettings(drawing({ extra: { fib: { backgroundOpacity: 900, fontSize: 1, labelsAcross: "nope" as never, levelsLineStyle: "wavy" as never } } }));
    expect(dirty.backgroundOpacity).toBe(100);
    expect(dirty.fontSize).toBe(8);
    expect(dirty.labelsAcross).toBe("left");
    expect(dirty.levelsLineStyle).toBe("solid");
  });

  it("keeps user-edited levels and colours", () => {
    const custom = resolveFibSettings(
      drawing({
        extra: {
          fib: {
            levels: [
              { value: 0.5, enabled: true, color: "#123456" },
              { value: 0.75, enabled: false, color: "#abcdef" },
            ],
            reverse: true,
            singleColor: "#ff0000",
          },
        },
      }),
    );
    expect(custom.levels).toEqual([
      { value: 0.5, enabled: true, color: "#123456" },
      { value: 0.75, enabled: false, color: "#abcdef" },
    ]);
    expect(custom.reverse).toBe(true);
    expect(fibLevelColor(custom.levels[0]!, custom)).toBe("#ff0000");
    expect(fibLevelColor(custom.levels[0]!, { ...custom, singleColor: null })).toBe("#123456");
  });

  it("puts level 1 on the first anchor like SLK, and flips it when reversed", () => {
    expect(fibLevelFraction(1, false)).toBe(0);
    expect(fibLevelFraction(0, false)).toBe(1);
    expect(fibLevelFraction(0.5, false)).toBe(0.5);
    expect(fibLevelFraction(1, true)).toBe(1);
    expect(fibLevelFraction(0, true)).toBe(0);
    expect(fibLevelPrice(1.07371, 1.06888, 1, false)).toBeCloseTo(1.07371, 8);
    expect(fibLevelPrice(1.07371, 1.06888, 0, false)).toBeCloseTo(1.06888, 8);
    expect(fibLevelPrice(1.07371, 1.06888, 0.382, false)).toBeCloseTo(1.070725, 6);
    expect(fibLevelPrice(1.07371, 1.06888, 0.382, true)).toBeCloseTo(1.071865, 6);
  });

  it("formats labels according to the prices and levels toggles", () => {
    const settings = defaultFibSettings();
    const level = settings.levels[2]!;
    const price = (v: number) => v.toFixed(5);
    expect(formatFibLabel(level, 1.07186, settings, price)).toBe("0.382 (1.07186)");
    expect(formatFibLabel(level, 1.07186, { ...settings, prices: false }, price)).toBe("0.382");
    expect(formatFibLabel(level, 1.07186, { ...settings, levelLabels: false }, price)).toBe("1.07186");
    expect(formatFibLabel(level, 1.07186, { ...settings, prices: false, levelLabels: false }, price)).toBe("");
    expect(formatFibLabel(level, 1.07186, { ...settings, levelsMode: "percent" }, price)).toBe("38.2% (1.07186)");
  });
});

describe("position style", () => {
  it("uses SLK's default stop/target colours and honours overrides", () => {
    expect(resolvePositionStyle(drawing({ kind: "long" }))).toEqual({ stopColor: "#f23645", targetColor: "#089981", showStats: true, showPriceLabels: true });
    expect(resolvePositionStyle(drawing({ kind: "long", extra: { position: { stopColor: "#111111", targetColor: "#222222", showStats: false, showPriceLabels: false } } }))).toEqual({
      stopColor: "#111111",
      targetColor: "#222222",
      showStats: false,
      showPriceLabels: false,
    });
  });
});

describe("drawing templates", () => {
  it("captures style and settings but never geometry", () => {
    const source = drawing({ kind: "fib", extra: { fib: { reverse: true, backgroundOpacity: 35 } } });
    const style = captureDrawingStyle(source);
    expect(style.kind).toBe("fib");
    expect(style.color).toBe("#ffb224");
    expect(style.extra?.fib?.reverse).toBe(true);
    expect(style).not.toHaveProperty("points");
    expect(style).not.toHaveProperty("id");
  });

  it("applies a matching template onto a drawing and keeps its anchors", () => {
    const source = drawing({ kind: "trend", color: "#00ff00", width: 2.5, lineStyle: "dashed" });
    const template: DrawingTemplate = { id: "t1", name: "Green trend", createdAt: "2026-01-01T00:00:00.000Z", ...captureDrawingStyle(source) };
    const target = drawing({ kind: "trend", color: "#ff0000", width: 1 });
    const next = applyDrawingTemplate(target, template);
    expect(next.color).toBe("#00ff00");
    expect(next.width).toBe(2.5);
    expect(next.lineStyle).toBe("dashed");
    expect(next.points).toEqual(target.points);
    expect(next.id).toBe(target.id);
  });

  it("never copies tool-specific settings onto another tool", () => {
    const template: DrawingTemplate = {
      id: "t1",
      name: "Fib look",
      kind: "fib",
      createdAt: "2026-01-01T00:00:00.000Z",
      color: "#ffb224",
      width: 1.4,
      lineStyle: "solid",
      extra: { fib: { reverse: true } },
    };
    const rect = drawing({ kind: "rect", extra: { rr: 2 } });
    const next = applyDrawingTemplate(rect, template);
    expect(next.color).toBe("#ffb224");
    expect(next.extra).toEqual({ rr: 2 });
    expect(templateMatchesKind(template, "rect")).toBe(false);
    expect(templateMatchesKind(template, "fibExt")).toBe(true);
    expect(templateMatchesKind({ ...template, kind: "long" }, "short")).toBe(true);
  });
});
