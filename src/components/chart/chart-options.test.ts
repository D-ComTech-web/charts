import { describe, expect, it } from "vitest";
import { ColorType, CrosshairMode, LineStyle, TickMarkType, type Time } from "lightweight-charts";
import { DEFAULT_APPEARANCE, normalizeAppearance, type Appearance } from "@/store/chart";
import { applyChartOptions, buildChartOptions, mainSeriesOptions, chartScaleMargins } from "./chart-options";
import { getChartPalette } from "./palette";

const pal = getChartPalette("dark");
const T = Date.UTC(2026, 11, 24, 13, 45, 0) / 1000;

function app(patch: Partial<Appearance> = {}): Appearance {
  return normalizeAppearance({ ...DEFAULT_APPEARANCE, ...patch });
}

describe("buildChartOptions", () => {
  it("uses the theme background by default and a custom background when set", () => {
    const themed = buildChartOptions(app(), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    expect(themed.layout?.background).toEqual({ type: ColorType.Solid, color: pal.bg });
    const custom = buildChartOptions(app({ backgroundColor: "#0b0d10" }), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    expect(custom.layout?.background).toEqual({ type: ColorType.Solid, color: "#0b0d10" });
  });

  it("honours grid visibility and colours, including horizontal/vertical toggles", () => {
    const opts = buildChartOptions(app({ gridHorizontalColor: "#111111", gridVerticalColor: "#222222", gridVertical: false }), pal, {
      intraday: true,
      autoScale: true,
      priceScaleLocked: false,
    });
    expect(opts.grid?.horzLines).toMatchObject({ color: "#111111", visible: true });
    expect(opts.grid?.vertLines).toMatchObject({ color: "#222222", visible: false });
    const off = buildChartOptions(app({ grid: false }), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    expect(off.grid?.horzLines?.visible).toBe(false);
    expect(off.grid?.vertLines?.visible).toBe(false);
  });

  it("maps crosshair visibility, colour and line style", () => {
    const opts = buildChartOptions(app({ crosshairColor: "#ff0000", crosshairStyle: "dotted" }), pal, {
      intraday: true,
      autoScale: true,
      priceScaleLocked: false,
    });
    expect(opts.crosshair?.mode).toBe(CrosshairMode.Normal);
    expect(opts.crosshair?.vertLine).toMatchObject({ color: "#ff0000", style: LineStyle.Dotted });
    expect(opts.crosshair?.horzLine).toMatchObject({ color: "#ff0000", style: LineStyle.Dotted });
    const hidden = buildChartOptions(app({ crosshair: false }), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    expect(hidden.crosshair?.mode).toBe(CrosshairMode.Hidden);
    const solid = buildChartOptions(app({ crosshairStyle: "solid" }), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    expect(solid.crosshair?.vertLine?.style).toBe(LineStyle.Solid);
  });

  it("applies scale margins, auto scale and price scale lock", () => {
    const opts = buildChartOptions(app({ scaleTop: 0.1, scaleBottom: 0.1 }), pal, { intraday: true, autoScale: false, priceScaleLocked: true });
    expect(opts.rightPriceScale).toMatchObject({ autoScale: false, scaleMargins: { top: 0.1, bottom: 0.1 } });
    expect((opts.handleScale as { axisPressedMouseMove?: boolean }).axisPressedMouseMove).toBe(false);
    const withVolume = chartScaleMargins(app({ scaleBottom: 0.1, showVolume: true }));
    expect(withVolume.bottom).toBe(0.24);
    const noVolume = chartScaleMargins(app({ scaleBottom: 0.1, showVolume: false }));
    expect(noVolume.bottom).toBe(0.1);
  });

  it("formats prices with fixed precision and auto precision otherwise", () => {
    const fixed = buildChartOptions(app({ pricePrecision: 3 }), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    const fixedFmt = fixed.localization?.priceFormatter as (p: number) => string;
    expect(fixedFmt(1234.56789)).toBe("1,234.568");
    const auto = buildChartOptions(app({ pricePrecision: "auto" }), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    const autoFmt = auto.localization?.priceFormatter as (p: number) => string;
    expect(autoFmt(1.23456)).toBe("1.2346");
  });

  it("formats crosshair and tick labels in the configured timezone", () => {
    const opts = buildChartOptions(app({ timezone: "UTC" }), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    const timeFmt = opts.localization?.timeFormatter as (t: Time) => string;
    expect(timeFmt(T as Time)).toBe("Dec 24, 13:45");
    const tickFmt = opts.timeScale?.tickMarkFormatter as (t: Time, m: TickMarkType) => string;
    expect(tickFmt(T as Time, TickMarkType.Year)).toBe("2026");
    expect(tickFmt(T as Time, TickMarkType.Time)).toBe("13:45");

    const tokyo = buildChartOptions(app({ timezone: "Asia/Tokyo" }), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    const tokyoFmt = tokyo.localization?.timeFormatter as (t: Time) => string;
    expect(tokyoFmt(T as Time)).toBe("Dec 24, 22:45");
  });

  it("sets time visibility from the timeframe", () => {
    const intraday = buildChartOptions(app(), pal, { intraday: true, autoScale: true, priceScaleLocked: false });
    expect(intraday.timeScale?.timeVisible).toBe(true);
    const daily = buildChartOptions(app(), pal, { intraday: false, autoScale: true, priceScaleLocked: false });
    expect(daily.timeScale?.timeVisible).toBe(false);
  });

  it("applies updates in place through applyChartOptions", () => {
    const calls: Array<Record<string, unknown>> = [];
    const scaleCalls: Array<Record<string, unknown>> = [];
    const fakeChart = {
      applyOptions: (o: Record<string, unknown>) => calls.push(o),
      priceScale: () => ({ applyOptions: (o: Record<string, unknown>) => scaleCalls.push(o) }),
    };
    applyChartOptions(fakeChart as never, app({ grid: false }), pal, { intraday: true, autoScale: false, priceScaleLocked: true });
    expect(calls).toHaveLength(1);
    expect((calls[0]!.grid as { horzLines: { visible: boolean } }).horzLines.visible).toBe(false);
    expect((calls[0]!.handleScale as { axisPressedMouseMove: boolean }).axisPressedMouseMove).toBe(false);
    expect(scaleCalls[0]).toEqual({ autoScale: false });
  });
});

describe("mainSeriesOptions", () => {
  it("builds candlestick options from appearance", () => {
    const opts = mainSeriesOptions("candles", app({ candleBorder: true, lastPriceLine: true, lastPriceLabel: false, pricePrecision: 2 }));
    expect(opts).toMatchObject({
      upColor: "#089981",
      downColor: "#f23645",
      borderVisible: true,
      wickVisible: true,
      priceLineVisible: true,
      lastValueVisible: false,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
  });

  it("makes hollow candles transparent with visible borders", () => {
    const opts = mainSeriesOptions("hollow", app({ candleBorder: false }));
    expect(opts.upColor).toBe("rgba(0, 0, 0, 0)");
    expect(opts.borderVisible).toBe(true);
    expect(opts.downColor).toBe("#f23645");
  });

  it("keeps Heikin Ashi solid and Renko wick-less", () => {
    expect(mainSeriesOptions("heikinAshi", app()).upColor).toBe("#089981");
    expect(mainSeriesOptions("renko", app()).wickVisible).toBe(false);
  });

  it("builds bar, line, area and baseline options", () => {
    const bar = mainSeriesOptions("bars", app());
    expect(bar).toMatchObject({ upColor: "#089981", downColor: "#f23645", thinBars: false });
    const line = mainSeriesOptions("line", app());
    expect(line).toMatchObject({ color: "#2962ff", lineWidth: 2 });
    const area = mainSeriesOptions("area", app());
    expect(area).toMatchObject({ lineColor: "#2962ff" });
    const baseline = mainSeriesOptions("baseline", app(), 123.45);
    expect(baseline.baseValue).toEqual({ type: "price", price: 123.45 });
    expect(baseline.topLineColor).toBe("#089981");
  });
});
