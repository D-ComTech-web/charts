import { describe, expect, it } from "vitest";
import { colorWithOpacity, defaultIndicatorStyle, isPlotVisible, normalizeIndicatorStyle, plotColor } from "./indicator-style";

describe("indicator style", () => {
  it("builds defaults from the indicator palette", () => {
    expect(defaultIndicatorStyle(["#111111", "#222222"])).toEqual({
      colors: ["#111111", "#222222"],
      lineWidth: 2,
      lineStyle: "solid",
      opacity: 1,
      plots: {},
      pane: "auto",
    });
    expect(defaultIndicatorStyle([]).colors).toEqual(["#2962ff"]);
  });

  it("normalizes partial or malformed styles and clamps ranges", () => {
    const style = normalizeIndicatorStyle(
      {
        colors: ["#abcdef", "", 42 as unknown as string],
        lineWidth: 99,
        lineStyle: "zigzag" as never,
        opacity: 0,
        plots: { rsi: false, "bad key!": true, valid_2: true, nope: "yes" as never },
        pane: "weird" as never,
      },
      ["#111111", "#222222"],
    );
    expect(style.colors).toEqual(["#abcdef", "#222222"]);
    expect(style.lineWidth).toBe(4);
    expect(style.lineStyle).toBe("solid");
    expect(style.opacity).toBe(0.1);
    expect(style.plots).toEqual({ rsi: false, valid_2: true });
    expect(style.pane).toBe("auto");
    expect(isPlotVisible(style, "rsi")).toBe(false);
    expect(isPlotVisible(style, "missing")).toBe(true);
    expect(isPlotVisible(style, "valid_2")).toBe(true);
  });

  it("handles colour opacity for hex, rgb and non-colour strings", () => {
    expect(colorWithOpacity("#ff0000", 0.5)).toBe("rgba(255, 0, 0, 0.5)");
    expect(colorWithOpacity("#0f0", 0.25)).toBe("rgba(0, 255, 0, 0.25)");
    expect(colorWithOpacity("rgb(10, 20, 30)", 0.2)).toBe("rgba(10, 20, 30, 0.2)");
    expect(colorWithOpacity("rgba(10, 20, 30, 0.4)", 0.2)).toBe("rgba(10, 20, 30, 0.2)");
    expect(colorWithOpacity("#123456", 1)).toBe("#123456");
    expect(colorWithOpacity("inherit", 0.5)).toBe("inherit");
  });

  it("resolves per-plot colours with cyclic fallback", () => {
    expect(plotColor({ colors: ["#111111", "#222222"] }, 0, ["#aaaaaa"])).toBe("#111111");
    expect(plotColor({ colors: ["#111111"] }, 1, ["#aaaaaa", "#bbbbbb"])).toBe("#bbbbbb");
    expect(plotColor({ colors: [] }, 5, ["#aaaaaa", "#bbbbbb"])).toBe("#bbbbbb");
    expect(plotColor({ colors: [] }, 5, [])).toBe("#2962ff");
  });
});
