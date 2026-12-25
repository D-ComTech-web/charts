import { describe, expect, it } from "vitest";
import type { Drawing as LibDrawing, NewDrawing as LibNewDrawing } from "lightweight-charts-drawing";
import { DRAWING_TOOLS, type Drawing, type DrawingKind } from "@/store/chart";
import {
  LIB_KIND_BY_TOOL,
  fromLibDrawing,
  libKindForTool,
  toLibDrawing,
  toolKindForLib,
} from "./library-drawings";

const T0 = 1_700_000_000;

function drawing(kind: DrawingKind, points: Array<[number, number]>, extra?: Drawing["extra"]): Drawing {
  return {
    id: `d-${kind}`,
    kind,
    points: points.map(([time, price]) => ({ time, price })),
    color: "#2962ff",
    width: 2,
    lineStyle: "solid",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...(extra ? { extra } : {}),
  };
}

const SAMPLE_POINTS: Record<DrawingKind, Array<[number, number]>> = {
  trend: [[T0, 100], [T0 + 3600, 110]],
  ray: [[T0, 100], [T0 + 3600, 110]],
  infoLine: [[T0, 100], [T0 + 3600, 110]],
  extended: [[T0, 100], [T0 + 3600, 110]],
  trendAngle: [[T0, 100], [T0 + 3600, 110]],
  horizontal: [[T0, 100]],
  horizontalRay: [[T0, 100]],
  vertical: [[T0, 100]],
  crossLine: [[T0, 100]],
  channel: [[T0, 100], [T0 + 3600, 110]],
  regressionTrend: [[T0, 100], [T0 + 7200, 112]],
  flatTopBottom: [[T0, 100], [T0 + 3600, 110], [T0, 108]],
  disjointChannel: [[T0, 100], [T0 + 3600, 110], [T0, 104]],
  pitchfork: [[T0, 100], [T0 + 3600, 110], [T0 + 3600, 95]],
  schiffPitchfork: [[T0, 100], [T0 + 3600, 110], [T0 + 3600, 95]],
  fib: [[T0, 100], [T0 + 3600, 110]],
  fibExt: [[T0, 100], [T0 + 3600, 110]],
  fibChannel: [[T0, 100], [T0 + 3600, 110], [T0, 104]],
  fibTimeZone: [[T0, 100], [T0 + 3600, 100]],
  gannBox: [[T0, 100], [T0 + 3600, 110]],
  gannFan: [[T0, 100], [T0 + 3600, 110]],
  xabcd: [[T0, 100], [T0 + 600, 110], [T0 + 1200, 104], [T0 + 1800, 108], [T0 + 2400, 106]],
  headShoulders: [[T0, 100], [T0 + 600, 110], [T0 + 1200, 104], [T0 + 1800, 112], [T0 + 2400, 101]],
  abcd: [[T0, 100], [T0 + 600, 110], [T0 + 1200, 104], [T0 + 1800, 112]],
  trianglePattern: [[T0, 100], [T0 + 600, 110], [T0 + 1200, 104], [T0 + 1800, 108], [T0 + 2400, 106]],
  threeDrives: [[T0, 100], [T0 + 600, 110], [T0 + 1200, 104], [T0 + 1800, 112], [T0 + 2400, 106]],
  elliottImpulse: [[T0, 100], [T0 + 400, 105], [T0 + 800, 102], [T0 + 1200, 110], [T0 + 1600, 106], [T0 + 2000, 115]],
  elliottCorrection: [[T0, 100], [T0 + 400, 105], [T0 + 800, 102], [T0 + 1200, 106]],
  long: [[T0, 100], [T0 + 3600, 96]],
  short: [[T0, 100], [T0 + 3600, 104]],
  anchoredVwap: [[T0, 100]],
  fixedRangeVolumeProfile: [[T0, 100], [T0 + 3600, 110]],
  anchoredVolumeProfile: [[T0, 100]],
  priceRange: [[T0, 100], [T0 + 3600, 110]],
  dateRange: [[T0, 100], [T0 + 3600, 100]],
  datePriceRange: [[T0, 100], [T0 + 3600, 110]],
  measure: [[T0, 100], [T0 + 3600, 110]],
  brush: [[T0, 100], [T0 + 600, 104], [T0 + 1200, 102]],
  highlighter: [[T0, 100], [T0 + 600, 104], [T0 + 1200, 102]],
  arrowMarker: [[T0, 100]],
  arrow: [[T0, 100], [T0 + 3600, 110]],
  arrowUp: [[T0, 100]],
  arrowDown: [[T0, 100]],
  rect: [[T0, 100], [T0 + 3600, 110]],
  rotatedRect: [[T0, 100], [T0 + 3600, 110], [T0 + 1200, 105]],
  path: [[T0, 100], [T0 + 600, 104], [T0 + 1200, 102]],
  circle: [[T0, 100], [T0 + 1200, 100]],
  ellipse: [[T0, 100], [T0 + 3600, 110]],
  polyline: [[T0, 100], [T0 + 600, 104], [T0 + 1200, 102]],
  triangle: [[T0, 100], [T0 + 600, 110], [T0 + 1200, 100]],
  arc: [[T0, 100], [T0 + 600, 110], [T0 + 1200, 100]],
  curve: [[T0, 100], [T0 + 600, 110], [T0 + 1200, 104]],
  text: [[T0, 100]],
  note: [[T0, 100]],
  priceNote: [[T0, 100]],
  callout: [[T0, 100], [T0 + 600, 108]],
  priceLabel: [[T0, 100]],
  flagMark: [[T0, 100]],
  icon: [[T0, 100]],
};

describe("library drawing adapter", () => {
  it("maps every catalog tool to a library kind and back", () => {
    for (const tool of DRAWING_TOOLS) {
      const libKind = libKindForTool(tool.kind);
      expect(libKind, tool.kind).toBeTruthy();
      expect(LIB_KIND_BY_TOOL[tool.kind]).toBe(libKind);
      if (tool.kind !== "measure") expect(toolKindForLib(libKind), tool.kind).toBe(tool.kind);
    }
  });

  it("converts every tool to a valid library drawing", () => {
    for (const tool of DRAWING_TOOLS) {
      const lib = toLibDrawing(drawing(tool.kind, SAMPLE_POINTS[tool.kind]), { barSeconds: 3600 });
      expect(lib, tool.kind).not.toBeNull();
      expect(lib!.points.length, tool.kind).toBeGreaterThan(0);
      expect(Number.isFinite(lib!.style.color ? 1 : NaN), tool.kind).toBe(true);
      expect(typeof lib!.style.color).toBe("string");
      expect(Number.isFinite(lib!.style.width)).toBe(true);
      expect(["solid", "dashed", "dotted"]).toContain(lib!.style.lineStyle);
    }
  });

  const LEGACY_RESIZED: ReadonlySet<DrawingKind> = new Set<DrawingKind>([
    "long",
    "short",
    "channel",
    "ellipse",
    "note",
    "priceNote",
    "arrowMarker",
    "fibExt",
  ]);

  it("round-trips points and style through the library model", () => {
    for (const tool of DRAWING_TOOLS) {
      if (LEGACY_RESIZED.has(tool.kind)) continue;
      const source = drawing(tool.kind, SAMPLE_POINTS[tool.kind]);
      const lib = toLibDrawing(source, { barSeconds: 3600 })!;
      const round = fromLibDrawing(lib, tool.kind, source);
      expect(round.points, tool.kind).toEqual(source.points);
      expect(round.color, tool.kind).toBe(source.color);
      if (tool.kind !== "fib") expect(round.width, tool.kind).toBe(source.width);
    }
  });

  it("upgrades legacy drawings whose point counts changed in the library", () => {
    expect(toLibDrawing(drawing("channel", [[T0, 100], [T0 + 3600, 110]]))!.points).toHaveLength(3);
    expect(toLibDrawing(drawing("ellipse", [[T0, 100], [T0 + 3600, 110]]))!.points).toHaveLength(3);
    expect(toLibDrawing(drawing("note", [[T0, 100]]))!.points).toHaveLength(2);
    expect(toLibDrawing(drawing("priceNote", [[T0, 100]]))!.points).toHaveLength(2);
    expect(toLibDrawing(drawing("arrowMarker", [[T0, 100]]), { barSeconds: 3600 })!.points).toHaveLength(2);
    expect(toLibDrawing(drawing("fibExt", [[T0, 100], [T0 + 3600, 110]]))!.points).toHaveLength(3);
    const hs = toLibDrawing(drawing("headShoulders", SAMPLE_POINTS.headShoulders))!;
    expect(hs.kind).toBe("polyline");
  });

  it("maps long / short positions between stop price and library offsets", () => {
    const source = drawing("long", [[T0, 100], [T0 + 3600, 96]], { rr: 2 });
    const lib = toLibDrawing(source)!;
    expect(lib.points).toEqual([
      { time: T0, price: 100 },
      { time: T0 + 3600, price: 100 },
    ]);
    expect(lib.style.stopLevel).toBeCloseTo(4);
    expect(lib.style.profitLevel).toBeCloseTo(8);
    const round = fromLibDrawing(lib, "long", source);
    expect(round.points[1]).toEqual({ time: T0 + 3600, price: 96 });
    expect(round.extra?.rr).toBeCloseTo(2);
  });

  it("maps fib retracement settings onto the library level ladder", () => {
    const source = drawing("fib", [[T0, 100], [T0 + 3600, 110]], {
      fib: { reverse: true, prices: false, style: "solid" } as never,
    });
    const lib = toLibDrawing(source)!;
    expect(Array.isArray(lib.style.levels)).toBe(true);
    expect(lib.style.levels!.length).toBeGreaterThan(5);
    expect(lib.style.reverse).toBe(true);
    expect(lib.style.showPrices).toBe(false);
  });

  it("writes the icon glyph onto the font-icon drawing", () => {
    const source = { ...drawing("icon", [[T0, 100]]), text: "★" };
    const lib = toLibDrawing(source)!;
    expect(lib.kind).toBe("font-icon");
    expect((lib as unknown as { glyph?: string }).glyph).toBe("★");
    expect(fromLibDrawing(lib, "icon", source).text).toBe("★");
  });

  it("accepts the manager's own drawing shape on import", () => {
    const asLib = toLibDrawing(drawing("trend", [[T0, 100], [T0 + 3600, 110]]))! as unknown as LibNewDrawing & LibDrawing;
    expect(asLib.id).toBe("d-trend");
    expect(asLib.kind).toBe("trend-line");
  });
});
