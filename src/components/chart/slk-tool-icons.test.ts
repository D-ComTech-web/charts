import { describe, expect, it } from "vitest";
import { DRAWING_TOOLS } from "@/store/chart";
import { SLK_TOOL_GLYPHS } from "./slk-tool-glyphs";
import { SLK_UI_GLYPHS } from "./slk-ui-glyphs";
import { hasSlkToolGlyph } from "./slk-tool-icons";

describe("SLK Radar glyph parity", () => {
  it("has SLK's own 28×28 glyph for every drawing tool, cursor and eraser", () => {
    for (const tool of DRAWING_TOOLS) {
      expect(hasSlkToolGlyph(tool.kind)).toBe(true);
      if (tool.kind === "icon") continue;
      const markup = SLK_TOOL_GLYPHS[tool.kind];
      expect(markup).toMatch(/^<svg [^>]*viewBox="0 0 28 28"/);
      expect(markup).toContain("currentColor");
      expect(markup).not.toContain("undefined");
    }
    for (const extra of ["cursor", "eraser"] as const) {
      expect(SLK_TOOL_GLYPHS[extra]).toMatch(/^<svg [^>]*viewBox="0 0 28 28"/);
    }
    // Every key corresponds to a real tool, so nothing stale lingers after a catalogue change.
    expect(Object.keys(SLK_TOOL_GLYPHS).sort()).toEqual(
      [...DRAWING_TOOLS.map((t) => t.kind).filter((k) => k !== "icon"), "cursor", "eraser"].sort(),
    );
  });

  it("keeps the SLK rail and toolbar chrome glyphs", () => {
    for (const name of [
      "undo",
      "redo",
      "magnet",
      "keepDrawing",
      "lockAll",
      "hideAll",
      "removeDrawings",
      "hideRail",
      "favourites",
      "flyoutArrow",
      "chartType",
      "snapshot",
      "chartSettings",
      "fullscreen",
      "allTimeframes",
      "compare",
      "replay",
      "indicators",
      "saveLayout",
      "theme",
      "zoomIn",
      "zoomOut",
      "resetView",
      "watchlist",
      "alerts",
      "biasAlerts",
      "news",
      "lotSize",
      "objectTree",
    ] as const) {
      expect(SLK_UI_GLYPHS[name]).toMatch(/^<svg [^>]*viewBox="0 0 \d+ \d+"/);
    }
  });
});
