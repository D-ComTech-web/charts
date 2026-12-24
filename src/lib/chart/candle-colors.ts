import type { ThemeMode } from "@/store/preferences";

/** SLK Radar candle bodies: teal-green up, red down. */
export const SLK_CANDLE_UP = "#089981";
export const SLK_CANDLE_DOWN = "#f23645";

export interface CandleColorOverrides {
  upColor: string;
  downColor: string;
  wickUpColor: string | null;
  wickDownColor: string | null;
  borderUpColor: string | null;
  borderDownColor: string | null;
}

export interface CandleColors {
  up: string;
  down: string;
  wickUp: string;
  wickDown: string;
  borderUp: string;
  borderDown: string;
}

/** SLK outlines candles in black on the light canvas and in the body colour on the dark canvas. */
export function slkCandleOutline(theme: ThemeMode): { up: string; down: string } {
  return theme === "light"
    ? { up: "#000000", down: "#000000" }
    : { up: SLK_CANDLE_UP, down: SLK_CANDLE_DOWN };
}

/** Resolve stored appearance overrides to concrete colours; null wick/border values follow the theme. */
export function resolveCandleColors(app: CandleColorOverrides, theme: ThemeMode): CandleColors {
  const outline = slkCandleOutline(theme);
  return {
    up: app.upColor,
    down: app.downColor,
    wickUp: app.wickUpColor ?? outline.up,
    wickDown: app.wickDownColor ?? outline.down,
    borderUp: app.borderUpColor ?? outline.up,
    borderDown: app.borderDownColor ?? outline.down,
  };
}
