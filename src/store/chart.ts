"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { defaultIndicatorParams, indicatorDefaultColors, indicatorDef, type IndicatorType } from "@/lib/indicators";
import { normalizeIndicatorStyle, type IndicatorStyle } from "@/lib/indicator-style";
import { validateCustomIndicator, customScriptDefaults, type CustomIndicatorScript } from "@/lib/indicator-dsl";
import {
  cloneChartIndicator,
  normalizeChartIndicators,
  type ChartIndicator,
  type IndicatorPreset,
} from "@/lib/chart/indicator-model";
import { clamp, uid } from "@/lib/format";
import { DEFAULT_STRUCTURE_OPTIONS, isValidSessionTimezone, type StructureOptions } from "@/lib/structure";
import { isTimeframe, type ProviderId, type Timeframe } from "@/lib/types";
import {
  CURSOR_TOOLS,
  DEFAULT_FAVORITE_TOOLS,
  DRAWING_FONT_SIZES,
  DRAWING_GROUPS,
  DRAWING_LINE_STYLES,
  DRAWING_TOOLS,
  DRAWING_WIDTHS,
  drawingToolMeta,
  supportsFill,
  supportsLineStyle,
  supportsText,
  type CursorTool,
  type Drawing,
  type DrawingKind,
  type DrawingLineStyle,
  type DrawingMap,
  type DrawingPoint,
  type DrawingStyle,
  type DrawingTemplate,
  type DrawingTool,
  type DrawingToolMeta,
} from "@/lib/chart/drawing-catalog";
import { mergeRemoteDrawings, type RemoteDrawingContext } from "@/lib/chart/drawing-sync";

export {
  CURSOR_TOOLS,
  DRAWING_FONT_SIZES,
  DRAWING_GROUPS,
  DRAWING_LINE_STYLES,
  DRAWING_TOOLS,
  DRAWING_WIDTHS,
  drawingToolMeta,
  supportsFill,
  supportsLineStyle,
  supportsText,
};
export type { CursorTool, Drawing, DrawingKind, DrawingLineStyle, DrawingMap, DrawingPoint, DrawingStyle, DrawingTemplate, DrawingTool, DrawingToolMeta };
export type { ChartIndicator, IndicatorPreset, CustomIndicatorScript, IndicatorStyle };

export type ChartType = "candles" | "hollow" | "heikinAshi" | "bars" | "line" | "area" | "baseline" | "renko";
export type LayoutCount = 1 | 2 | 3 | 4;
export type CrosshairStyle = "solid" | "dashed" | "dotted";
export type PricePrecision = "auto" | number;

export const PRICE_PRECISION_OPTIONS: Array<{ value: PricePrecision; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: 0, label: "0" },
  { value: 1, label: "1" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5" },
  { value: 6, label: "6" },
  { value: 7, label: "7" },
  { value: 8, label: "8" },
];

export const CHART_TIMEZONES: Array<{ value: string; label: string }> = [
  { value: "local", label: "Local time" },
  { value: "UTC", label: "UTC" },
  { value: "America/New_York", label: "New York (UTC-5/-4)" },
  { value: "America/Chicago", label: "Chicago (UTC-6/-5)" },
  { value: "Europe/London", label: "London (UTC+0/+1)" },
  { value: "Europe/Berlin", label: "Berlin (UTC+1/+2)" },
  { value: "Asia/Dubai", label: "Dubai (UTC+4)" },
  { value: "Asia/Singapore", label: "Singapore (UTC+8)" },
  { value: "Asia/Tokyo", label: "Tokyo (UTC+9)" },
  { value: "Australia/Sydney", label: "Sydney (UTC+10/+11)" },
];

export interface ChartSlot {
  provider: ProviderId;
  symbol: string;
  timeframe: Timeframe;
}

export interface Appearance {
  chartType: ChartType;
  showVolume: boolean;
  upColor: string;
  downColor: string;
  wickUpColor: string;
  wickDownColor: string;
  wickVisible: boolean;
  candleBorder: boolean;
  borderUpColor: string;
  borderDownColor: string;
  lineColor: string;
  areaTopColor: string;
  areaBottomColor: string;
  /** Empty string follows the active theme background. */
  backgroundColor: string;
  grid: boolean;
  gridHorizontal: boolean;
  gridVertical: boolean;
  /** Empty string follows the active theme grid colour. */
  gridHorizontalColor: string;
  gridVerticalColor: string;
  crosshair: boolean;
  /** Empty string follows the active theme accent. */
  crosshairColor: string;
  crosshairStyle: CrosshairStyle;
  watermark: boolean;
  legend: boolean;
  lastPriceLine: boolean;
  lastPriceLabel: boolean;
  pricePrecision: PricePrecision;
  /** "local", "UTC" or an IANA time zone name. */
  timezone: string;
  sessions: boolean;
  /** Price-scale margins as fractions of the pane height (0–0.5). */
  scaleTop: number;
  scaleBottom: number;
}

export interface SmcEngineOptions {
  swingLength: number;
  internalSwingLength: number;
  equalTolerancePct: number;
  rangeLookback: number;
  displacementAtr: number;
  voidAtrMultiple: number;
  openingRangeMinutes: number;
  sessionTimezone: string;
  historicalDepth: number;
}

export interface SmcColors {
  /** Empty string follows the active theme colour. */
  bullish: string;
  bearish: string;
  zone: string;
  neutral: string;
}

export interface SmcSettings {
  /** Visibility toggles (existing seven plus Phase 4 additions). */
  swings: boolean;
  labels: boolean;
  events: boolean;
  fvg: boolean;
  orderBlocks: boolean;
  liquidity: boolean;
  dealingRange: boolean;
  internalStructure: boolean;
  fvgMidpoint: boolean;
  liquidityVoids: boolean;
  supplyDemand: boolean;
  mitigationBlocks: boolean;
  inducement: boolean;
  displacement: boolean;
  killZones: boolean;
  openingRanges: boolean;
  previousLevels: boolean;
  sessionLevels: boolean;
  ote: boolean;
  colors: SmcColors;
  options: SmcEngineOptions;
  /** Timeframes where structure overlays draw (empty = every timeframe). */
  timeframes: Timeframe[];
}

export interface ChartConfig {
  layout: LayoutCount;
  slots: ChartSlot[];
  activeSlot: number;
  indicators: ChartIndicator[];
  appearance: Appearance;
  smc: SmcSettings;
}

export interface SavedLayout {
  id: string;
  name: string;
  savedAt: string;
  config: ChartConfig;
}

export function drawingContextKey(slot: Pick<ChartSlot, "provider" | "symbol" | "timeframe">): string {
  return `${slot.provider}:${slot.symbol}:${slot.timeframe}`;
}

const DEFAULT_SLOTS: ChartSlot[] = [
  { provider: "binance", symbol: "BTCUSDT", timeframe: "1h" },
  { provider: "binance", symbol: "ETHUSDT", timeframe: "15m" },
  { provider: "binance", symbol: "SOLUSDT", timeframe: "4h" },
  { provider: "yahoo", symbol: "EURUSD=X", timeframe: "1d" },
];

export const DEFAULT_APPEARANCE: Appearance = {
  chartType: "candles",
  showVolume: false,
  upColor: "#089981",
  downColor: "#f23645",
  wickUpColor: "#089981",
  wickDownColor: "#f23645",
  wickVisible: true,
  candleBorder: false,
  borderUpColor: "#089981",
  borderDownColor: "#f23645",
  lineColor: "#2962ff",
  areaTopColor: "rgba(41, 98, 255, 0.28)",
  areaBottomColor: "rgba(41, 98, 255, 0.02)",
  backgroundColor: "",
  grid: true,
  gridHorizontal: true,
  gridVertical: true,
  gridHorizontalColor: "",
  gridVerticalColor: "",
  crosshair: true,
  crosshairColor: "",
  crosshairStyle: "dashed",
  watermark: true,
  legend: true,
  lastPriceLine: false,
  lastPriceLabel: true,
  pricePrecision: "auto",
  timezone: "local",
  sessions: false,
  scaleTop: 0.08,
  scaleBottom: 0.08,
};

/** Merge persisted appearance with defaults so new settings survive upgrades. */
export function normalizeAppearance(input: Partial<Appearance> | undefined): Appearance {
  const merged = { ...DEFAULT_APPEARANCE, ...(input ?? {}) };
  const precision = merged.pricePrecision;
  merged.pricePrecision = precision === "auto" ? "auto" : clamp(Math.round(Number(precision) || 0), 0, 8);
  merged.scaleTop = clamp(Number(merged.scaleTop) || 0, 0, 0.5);
  merged.scaleBottom = clamp(Number(merged.scaleBottom) || 0, 0, 0.5);
  return merged;
}

export const DEFAULT_SMC_COLORS: SmcColors = {
  bullish: "",
  bearish: "",
  zone: "",
  neutral: "",
};

export const DEFAULT_SMC_OPTIONS: SmcEngineOptions = { ...DEFAULT_STRUCTURE_OPTIONS };

export const DEFAULT_SMC: SmcSettings = {
  swings: false,
  labels: false,
  events: false,
  fvg: false,
  orderBlocks: false,
  liquidity: false,
  dealingRange: false,
  internalStructure: false,
  fvgMidpoint: false,
  liquidityVoids: false,
  supplyDemand: false,
  mitigationBlocks: false,
  inducement: false,
  displacement: false,
  killZones: false,
  openingRanges: false,
  previousLevels: false,
  sessionLevels: false,
  ote: false,
  colors: { ...DEFAULT_SMC_COLORS },
  options: { ...DEFAULT_SMC_OPTIONS },
  timeframes: [],
};

/**
 * Merge persisted or imported SMC settings with defaults so the legacy seven-toggle
 * shape (Phase 3 and earlier) keeps its values while new controls receive defaults.
 */
export function normalizeSmcSettings(input: unknown): SmcSettings {
  const raw = input && typeof input === "object" ? (input as Partial<SmcSettings> & Record<string, unknown>) : {};
  const rawColors = raw.colors && typeof raw.colors === "object" ? (raw.colors as Partial<SmcColors>) : {};
  const rawOptions = raw.options && typeof raw.options === "object" ? (raw.options as Partial<SmcEngineOptions>) : {};
  const bool = (key: keyof SmcSettings): boolean => (typeof raw[key] === "boolean" ? (raw[key] as boolean) : Boolean(DEFAULT_SMC[key]));
  const color = (key: keyof SmcColors): string => (typeof rawColors[key] === "string" ? (rawColors[key] as string).trim() : DEFAULT_SMC_COLORS[key]);
  const num = (key: keyof SmcEngineOptions, min: number, max: number, round = false): number => {
    const value = rawOptions[key];
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) return DEFAULT_SMC_OPTIONS[key] as number;
    const clamped = Math.min(max, Math.max(min, n));
    return round ? Math.round(clamped) : clamped;
  };
  const tz = rawOptions.sessionTimezone;
  return {
    swings: bool("swings"),
    labels: bool("labels"),
    events: bool("events"),
    fvg: bool("fvg"),
    orderBlocks: bool("orderBlocks"),
    liquidity: bool("liquidity"),
    dealingRange: bool("dealingRange"),
    internalStructure: bool("internalStructure"),
    fvgMidpoint: bool("fvgMidpoint"),
    liquidityVoids: bool("liquidityVoids"),
    supplyDemand: bool("supplyDemand"),
    mitigationBlocks: bool("mitigationBlocks"),
    inducement: bool("inducement"),
    displacement: bool("displacement"),
    killZones: bool("killZones"),
    openingRanges: bool("openingRanges"),
    previousLevels: bool("previousLevels"),
    sessionLevels: bool("sessionLevels"),
    ote: bool("ote"),
    colors: {
      bullish: color("bullish"),
      bearish: color("bearish"),
      zone: color("zone"),
      neutral: color("neutral"),
    },
    options: {
      swingLength: num("swingLength", 1, 50, true),
      internalSwingLength: num("internalSwingLength", 1, 25, true),
      equalTolerancePct: num("equalTolerancePct", 0, 5),
      rangeLookback: num("rangeLookback", 5, 1000, true),
      displacementAtr: num("displacementAtr", 0.2, 10),
      voidAtrMultiple: num("voidAtrMultiple", 0.5, 20),
      openingRangeMinutes: num("openingRangeMinutes", 5, 240, true),
      sessionTimezone: isValidSessionTimezone(tz) ? tz : DEFAULT_SMC_OPTIONS.sessionTimezone,
      historicalDepth: num("historicalDepth", 0, 5000, true),
    },
    timeframes: Array.isArray(raw.timeframes) ? raw.timeframes.filter((t): t is Timeframe => isTimeframe(t)) : [],
  };
}

export function cloneSmcSettings(smc: SmcSettings): SmcSettings {
  return {
    ...smc,
    colors: { ...smc.colors },
    options: { ...smc.options },
    timeframes: [...smc.timeframes],
  };
}

/** Translate persisted SMC settings into structure-engine options for one timeframe. */
export function structureOptionsFromSmc(smc: SmcSettings, timeframe?: Timeframe): StructureOptions {
  const opts: StructureOptions = { ...smc.options, timeframes: smc.timeframes };
  if (timeframe) opts.timeframe = timeframe;
  return opts;
}

export const SMC_TIMEZONES: { value: string; label: string }[] = [
  { value: "America/New_York", label: "New York (ICT default)" },
  { value: "UTC", label: "UTC" },
  { value: "Europe/London", label: "London" },
  { value: "Europe/Berlin", label: "Frankfurt" },
  { value: "Asia/Tokyo", label: "Tokyo" },
  { value: "Asia/Singapore", label: "Singapore" },
  { value: "Australia/Sydney", label: "Sydney" },
];

/** Charts start clean like the SLK reference: no indicators, no volume pane. */
export const DEFAULT_INDICATORS: ChartIndicator[] = [];

const MAX_HISTORY = 40;

export interface ChartState {
  layout: LayoutCount;
  slots: ChartSlot[];
  activeSlot: number;
  indicators: ChartIndicator[];
  indicatorPresets: IndicatorPreset[];
  customScripts: CustomIndicatorScript[];
  appearance: Appearance;
  smc: SmcSettings;
  activeTool: DrawingTool;
  magnet: boolean;
  keepDrawing: boolean;
  drawings: DrawingMap;
  /** Last local mutation timestamp (epoch ms) per chart context; drives merge-safe cloud sync. */
  drawingUpdatedAt: Record<string, number>;
  past: DrawingMap[];
  future: DrawingMap[];
  savedLayouts: SavedLayout[];
  autoScale: boolean;
  priceScaleLocked: boolean;
  /** Persisted pane stretch factors keyed by `slotKey|indicatorStructureSig`. */
  paneStretch: Record<string, number[]>;
  /** Tools pinned to the drawing toolbar. */
  favoriteTools: DrawingKind[];
  /** Per-tool default style applied to new drawings of that kind. */
  toolDefaults: Partial<Record<DrawingKind, Partial<DrawingStyle>>>;
  /** Saved drawing style templates that can be applied to existing drawings. */
  drawingTemplates: DrawingTemplate[];

  setLayout: (layout: LayoutCount) => void;
  setActiveSlot: (index: number) => void;
  updateSlot: (index: number, patch: Partial<ChartSlot>) => void;
  setSlotInstrument: (index: number, provider: ProviderId, symbol: string) => void;
  setSlotTimeframe: (index: number, timeframe: Timeframe) => void;
  setSlotToActive: (index: number) => void;

  addIndicator: (type: IndicatorType) => string | undefined;
  addCustomIndicator: (scriptId: string) => string | undefined;
  removeIndicator: (id: string) => void;
  toggleIndicator: (id: string) => void;
  setIndicatorParams: (id: string, params: Record<string, number>) => void;
  setIndicatorStyle: (id: string, patch: Partial<IndicatorStyle>) => void;
  reorderIndicator: (id: string, direction: "up" | "down") => void;
  saveCustomScript: (input: { id?: string; name: string; description?: string; source: string }) => string | null;
  deleteCustomScript: (id: string) => void;
  saveIndicatorPreset: (name: string) => string | null;
  restoreIndicatorPreset: (id: string) => boolean;
  deleteIndicatorPreset: (id: string) => void;
  replaceIndicatorPresets: (presets: IndicatorPreset[]) => void;
  updateAppearance: (patch: Partial<Appearance>) => void;
  resetAppearance: () => void;
  updateSmc: (patch: Partial<SmcSettings>) => void;
  resetSmc: () => void;
  setAutoScale: (on: boolean) => void;
  setPriceScaleLocked: (on: boolean) => void;
  setPaneStretch: (key: string, factors: number[]) => void;

  setActiveTool: (tool: DrawingTool) => void;
  setMagnet: (on: boolean) => void;
  setKeepDrawing: (on: boolean) => void;

  snapshotDrawings: () => void;
  addDrawing: (key: string, drawing: Omit<Drawing, "id" | "createdAt">) => string;
  updateDrawing: (key: string, id: string, patch: Partial<Drawing>, history?: boolean) => void;
  updateDrawings: (key: string, ids: string[], patch: Partial<Drawing>, history?: boolean) => void;
  removeDrawing: (key: string, id: string) => void;
  removeDrawings: (key: string, ids: string[]) => void;
  duplicateDrawings: (key: string, ids: string[]) => string[];
  clearContextDrawings: (key: string) => void;
  setAllHidden: (key: string, hidden: boolean) => void;
  setAllLocked: (key: string, locked: boolean) => void;
  reorderDrawing: (key: string, id: string, direction: "forward" | "backward") => void;
  undoDrawings: () => void;
  redoDrawings: () => void;

  toggleFavoriteTool: (kind: DrawingKind) => void;
  setToolDefault: (kind: DrawingKind, patch: Partial<DrawingStyle>) => void;
  resetToolDefault: (kind: DrawingKind) => void;
  saveDrawingTemplate: (name: string, kind: DrawingKind | undefined, style: DrawingStyle) => string;
  deleteDrawingTemplate: (id: string) => void;
  applyTemplate: (key: string, ids: string[], templateId: string) => void;

  saveLayout: (name: string) => string;
  restoreLayout: (id: string) => void;
  deleteLayout: (id: string) => void;
  replaceCloud: (layouts: SavedLayout[], drawings: DrawingMap) => void;
  mergeCloudDrawings: (remote: Record<string, RemoteDrawingContext>) => void;
}

function snapshotConfig(state: Pick<ChartState, "layout" | "slots" | "activeSlot" | "indicators" | "appearance" | "smc">): ChartConfig {
  return {
    layout: state.layout,
    slots: state.slots.map((s) => ({ ...s })),
    activeSlot: state.activeSlot,
    indicators: state.indicators.map((i) => cloneChartIndicator(i)),
    appearance: { ...state.appearance },
    smc: cloneSmcSettings(state.smc),
  };
}

function clampActive(layout: LayoutCount, activeSlot: number): number {
  return Math.min(activeSlot, layout - 1);
}

export const useChart = create<ChartState>()(
  persist(
    (set, get) => {
      const touchedKeys = (prev: DrawingMap, next: DrawingMap): string[] => {
        const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
        return [...keys].filter((k) => prev[k] !== next[k]);
      };
      const bumpUpdatedAt = (prev: DrawingMap, next: DrawingMap): Record<string, number> => {
        const keys = touchedKeys(prev, next);
        if (keys.length === 0) return get().drawingUpdatedAt;
        const t = Date.now();
        const nextStamps = { ...get().drawingUpdatedAt };
        for (const k of keys) nextStamps[k] = t;
        return nextStamps;
      };
      const scriptExistsFor = (indicator: ChartIndicator): boolean =>
        indicator.type !== "custom" || get().customScripts.some((s) => s.id === indicator.scriptId);
      return {
      layout: 1,
      slots: DEFAULT_SLOTS.map((s) => ({ ...s })),
      activeSlot: 0,
      indicators: [],
      indicatorPresets: [],
      customScripts: [],
      appearance: { ...DEFAULT_APPEARANCE },
      smc: normalizeSmcSettings(DEFAULT_SMC),
      activeTool: "pointer",
      magnet: false,
      keepDrawing: false,
      drawings: {},
      drawingUpdatedAt: {},
      past: [],
      future: [],
      savedLayouts: [],
      autoScale: true,
      priceScaleLocked: false,
      paneStretch: {},
      favoriteTools: [...DEFAULT_FAVORITE_TOOLS],
      toolDefaults: {},
      drawingTemplates: [],

      setLayout: (layout) => set({ layout, activeSlot: clampActive(layout, get().activeSlot) }),
      setActiveSlot: (index) => {
        if (index >= 0 && index < get().layout) set({ activeSlot: index });
      },
      updateSlot: (index, patch) =>
        set({
          slots: get().slots.map((s, i) => {
            if (i !== index) return s;
            const next = { ...s, ...patch };
            if (patch.provider && patch.provider !== s.provider && !patch.symbol) {
              next.symbol = patch.provider === "binance" ? "BTCUSDT" : patch.provider === "yahoo" ? "AAPL" : "DEMO-BTC";
            }
            return next;
          }),
        }),
      setSlotInstrument: (index, provider, symbol) =>
        set({ slots: get().slots.map((s, i) => (i === index ? { ...s, provider, symbol } : s)) }),
      setSlotTimeframe: (index, timeframe) =>
        set({ slots: get().slots.map((s, i) => (i === index ? { ...s, timeframe } : s)) }),
      setSlotToActive: (index) => {
        const active = get().slots[get().activeSlot];
        if (!active) return;
        set({ slots: get().slots.map((s, i) => (i === index ? { ...active } : s)) });
      },

      addIndicator: (type) => {
        if (type === "custom") return undefined;
        const exists = get().indicators.some((i) => i.type === type && type !== "sma" && type !== "ema");
        if (exists) return undefined;
        const instanceIndex = get().indicators.filter((i) => i.type === type).length;
        const ind: ChartIndicator = {
          id: uid("ind"),
          type,
          params: defaultIndicatorParams(type),
          visible: true,
          style: normalizeIndicatorStyle(undefined, indicatorDefaultColors(type, instanceIndex)),
        };
        set({ indicators: [...get().indicators, ind] });
        return ind.id;
      },
      addCustomIndicator: (scriptId) => {
        const script = get().customScripts.find((s) => s.id === scriptId);
        if (!script) return undefined;
        const style = normalizeIndicatorStyle(undefined, indicatorDefaultColors("custom"));
        const ind: ChartIndicator = {
          id: uid("ind"),
          type: "custom",
          scriptId,
          params: customScriptDefaults(null, script.source),
          visible: true,
          style,
        };
        set({ indicators: [...get().indicators, ind] });
        return ind.id;
      },
      removeIndicator: (id) => set({ indicators: get().indicators.filter((i) => i.id !== id) }),
      toggleIndicator: (id) => set({ indicators: get().indicators.map((i) => (i.id === id ? { ...i, visible: !i.visible } : i)) }),
      setIndicatorParams: (id, params) =>
        set({ indicators: get().indicators.map((i) => (i.id === id ? { ...i, params: { ...i.params, ...params } } : i)) }),
      setIndicatorStyle: (id, patch) =>
        set({
          indicators: get().indicators.map((i) => {
            if (i.id !== id) return i;
            const def = indicatorDef(i.type);
            const base = i.style ?? normalizeIndicatorStyle(undefined, indicatorDefaultColors(i.type));
            return { ...i, style: normalizeIndicatorStyle({ ...base, ...patch, colors: patch.colors ?? base.colors, plots: patch.plots ?? base.plots }, def.colors.length > 0 ? def.colors : base.colors) };
          }),
        }),
      reorderIndicator: (id, direction) => {
        const list = [...get().indicators];
        const index = list.findIndex((i) => i.id === id);
        if (index < 0) return;
        const target = direction === "up" ? index - 1 : index + 1;
        if (target < 0 || target >= list.length) return;
        const [item] = list.splice(index, 1);
        if (!item) return;
        list.splice(target, 0, item);
        set({ indicators: list });
      },
      saveCustomScript: (input) => {
        const name = input.name.trim().slice(0, 80);
        if (!name) return null;
        const validation = validateCustomIndicator(input.source);
        if (!validation.ok) return null;
        const nowIso = new Date().toISOString();
        const existing = input.id ? get().customScripts.find((s) => s.id === input.id) : undefined;
        const script: CustomIndicatorScript = {
          id: existing?.id ?? uid("scr"),
          name,
          description: (input.description ?? "").trim().slice(0, 240),
          source: input.source,
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nowIso,
        };
        set({
          customScripts: existing
            ? get().customScripts.map((s) => (s.id === script.id ? script : s))
            : [script, ...get().customScripts].slice(0, 40),
        });
        return script.id;
      },
      deleteCustomScript: (id) =>
        set({
          customScripts: get().customScripts.filter((s) => s.id !== id),
          indicators: get().indicators.filter((i) => !(i.type === "custom" && i.scriptId === id)),
        }),
      saveIndicatorPreset: (name) => {
        const clean = name.trim().slice(0, 60);
        const indicators = get().indicators;
        if (!clean || indicators.length === 0) return null;
        const nowIso = new Date().toISOString();
        const preset: IndicatorPreset = {
          id: uid("ipr"),
          name: clean,
          indicators: indicators.map((i) => cloneChartIndicator(i)),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        set({ indicatorPresets: [preset, ...get().indicatorPresets].slice(0, 30) });
        return preset.id;
      },
      restoreIndicatorPreset: (id) => {
        const preset = get().indicatorPresets.find((p) => p.id === id);
        if (!preset) return false;
        const indicators = normalizeChartIndicators(preset.indicators).filter((i) => scriptExistsFor(i));
        set({ indicators });
        return true;
      },
      deleteIndicatorPreset: (id) => set({ indicatorPresets: get().indicatorPresets.filter((p) => p.id !== id) }),
      replaceIndicatorPresets: (presets) =>
        set({
          indicatorPresets: (Array.isArray(presets) ? presets : []).map((p) => ({
            ...p,
            indicators: normalizeChartIndicators(p.indicators).filter((i) => i.type !== "custom" || Boolean(i.scriptId)),
          })),
        }),
      updateAppearance: (patch) => set({ appearance: normalizeAppearance({ ...get().appearance, ...patch }) }),
      resetAppearance: () => set({ appearance: { ...DEFAULT_APPEARANCE } }),
      updateSmc: (patch) => set({ smc: normalizeSmcSettings({ ...get().smc, ...patch }) }),
      resetSmc: () => set({ smc: normalizeSmcSettings(DEFAULT_SMC) }),
      setAutoScale: (on) => set({ autoScale: on }),
      setPriceScaleLocked: (on) => set({ priceScaleLocked: on }),
      setPaneStretch: (key, factors) =>
        set({ paneStretch: { ...get().paneStretch, [key]: factors.map((f) => Math.max(0.05, Number(f) || 0.05)) } }),

      setActiveTool: (tool) => set({ activeTool: tool }),
      setMagnet: (on) => set({ magnet: on }),
      setKeepDrawing: (on) => set({ keepDrawing: on }),

      snapshotDrawings: () => {
        const { drawings, past } = get();
        set({ past: [...past, drawings].slice(-MAX_HISTORY), future: [] });
      },
      addDrawing: (key, drawing) => {
        const id = uid("dr");
        const nowIso = new Date().toISOString();
        const full: Drawing = { ...drawing, id, createdAt: nowIso, updatedAt: nowIso };
        const { drawings, past } = get();
        const next = { ...drawings, [key]: [...(drawings[key] ?? []), full] };
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: next,
          drawingUpdatedAt: bumpUpdatedAt(drawings, next),
        });
        return id;
      },
      updateDrawing: (key, id, patch, history = true) => {
        get().updateDrawings(key, [id], patch, history);
      },
      updateDrawings: (key, ids, patch, history = true) => {
        if (ids.length === 0) return;
        const { drawings, past } = get();
        const list = drawings[key] ?? [];
        const targets = new Set(ids);
        if (!list.some((d) => targets.has(d.id))) return;
        const next = {
          ...drawings,
          [key]: list.map((d) => (targets.has(d.id) ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d)),
        };
        set(
          history
            ? { past: [...past, drawings].slice(-MAX_HISTORY), future: [], drawings: next, drawingUpdatedAt: bumpUpdatedAt(drawings, next) }
            : { drawings: next, drawingUpdatedAt: bumpUpdatedAt(drawings, next) },
        );
      },
      removeDrawing: (key, id) => {
        get().removeDrawings(key, [id]);
      },
      removeDrawings: (key, ids) => {
        if (ids.length === 0) return;
        const { drawings, past } = get();
        const list = drawings[key] ?? [];
        const targets = new Set(ids);
        if (!list.some((d) => targets.has(d.id))) return;
        const next = { ...drawings, [key]: list.filter((d) => !targets.has(d.id)) };
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: next,
          drawingUpdatedAt: bumpUpdatedAt(drawings, next),
        });
      },
      duplicateDrawings: (key, ids) => {
        const { drawings, past } = get();
        const list = drawings[key] ?? [];
        const targets = new Set(ids);
        const nowIso = new Date().toISOString();
        const clones: Drawing[] = [];
        for (const d of list) {
          if (!targets.has(d.id)) continue;
          clones.push({
            ...d,
            id: uid("dr"),
            points: d.points.map((p) => ({ ...p })),
            extra: d.extra ? { ...d.extra } : undefined,
            locked: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
        if (clones.length === 0) return [];
        const next = { ...drawings, [key]: [...list, ...clones] };
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: next,
          drawingUpdatedAt: bumpUpdatedAt(drawings, next),
        });
        return clones.map((c) => c.id);
      },
      clearContextDrawings: (key) => {
        const { drawings, past } = get();
        if ((drawings[key] ?? []).length === 0) return;
        const next = { ...drawings, [key]: [] };
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: next,
          drawingUpdatedAt: bumpUpdatedAt(drawings, next),
        });
      },
      setAllHidden: (key, hidden) => {
        const { drawings, past } = get();
        const list = drawings[key] ?? [];
        if (list.length === 0 || list.every((d) => Boolean(d.hidden) === hidden)) return;
        const next = { ...drawings, [key]: list.map((d) => ({ ...d, hidden })) };
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: next,
          drawingUpdatedAt: bumpUpdatedAt(drawings, next),
        });
      },
      setAllLocked: (key, locked) => {
        const { drawings, past } = get();
        const list = drawings[key] ?? [];
        if (list.length === 0 || list.every((d) => Boolean(d.locked) === locked)) return;
        const next = { ...drawings, [key]: list.map((d) => ({ ...d, locked })) };
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: next,
          drawingUpdatedAt: bumpUpdatedAt(drawings, next),
        });
      },
      reorderDrawing: (key, id, direction) => {
        const { drawings, past } = get();
        const list = drawings[key] ?? [];
        const index = list.findIndex((d) => d.id === id);
        if (index < 0) return;
        const target = direction === "forward" ? index + 1 : index - 1;
        if (target < 0 || target >= list.length) return;
        const reordered = [...list];
        const [item] = reordered.splice(index, 1);
        reordered.splice(target, 0, item!);
        const next = { ...drawings, [key]: reordered };
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: next,
          drawingUpdatedAt: bumpUpdatedAt(drawings, next),
        });
      },
      undoDrawings: () => {
        const { past, future, drawings } = get();
        const prev = past[past.length - 1];
        if (!prev) return;
        set({
          drawings: prev,
          drawingUpdatedAt: bumpUpdatedAt(drawings, prev),
          past: past.slice(0, -1),
          future: [drawings, ...future].slice(0, MAX_HISTORY),
        });
      },
      redoDrawings: () => {
        const { past, future, drawings } = get();
        const next = future[0];
        if (!next) return;
        set({
          drawings: next,
          drawingUpdatedAt: bumpUpdatedAt(drawings, next),
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: future.slice(1),
        });
      },

      toggleFavoriteTool: (kind) => {
        const current = get().favoriteTools;
        const next = current.includes(kind) ? current.filter((k) => k !== kind) : [...current, kind];
        set({ favoriteTools: next });
      },
      setToolDefault: (kind, patch) => {
        const current = get().toolDefaults[kind] ?? {};
        set({ toolDefaults: { ...get().toolDefaults, [kind]: { ...current, ...patch } } });
      },
      resetToolDefault: (kind) => {
        const next = { ...get().toolDefaults };
        delete next[kind];
        set({ toolDefaults: next });
      },
      saveDrawingTemplate: (name, kind, style) => {
        const id = uid("tpl");
        const template: DrawingTemplate = {
          id,
          name: name.trim().slice(0, 60) || `Template ${get().drawingTemplates.length + 1}`,
          ...(kind ? { kind } : {}),
          style: { ...style },
          createdAt: new Date().toISOString(),
        };
        set({ drawingTemplates: [template, ...get().drawingTemplates].slice(0, 40) });
        return id;
      },
      deleteDrawingTemplate: (id) => set({ drawingTemplates: get().drawingTemplates.filter((t) => t.id !== id) }),
      applyTemplate: (key, ids, templateId) => {
        const template = get().drawingTemplates.find((t) => t.id === templateId);
        if (!template || ids.length === 0) return;
        const { color, width, lineStyle, fillOpacity, fontSize, textColor } = template.style;
        get().updateDrawings(key, ids, { color, width, lineStyle, fillOpacity, fontSize, textColor }, true);
      },

      saveLayout: (name) => {
        const id = uid("lay");
        const saved: SavedLayout = {
          id,
          name: name.trim() || `Layout ${get().savedLayouts.length + 1}`,
          savedAt: new Date().toISOString(),
          config: snapshotConfig(get()),
        };
        set({ savedLayouts: [saved, ...get().savedLayouts].slice(0, 30) });
        return id;
      },
      restoreLayout: (id) => {
        const saved = get().savedLayouts.find((l) => l.id === id);
        if (!saved) return;
        const cfg = saved.config;
        set({
          layout: cfg.layout,
          slots: cfg.slots.map((s) => ({ ...s })),
          activeSlot: clampActive(cfg.layout, cfg.activeSlot),
          indicators: normalizeChartIndicators(cfg.indicators).filter((i) => scriptExistsFor(i)),
          appearance: normalizeAppearance(cfg.appearance),
          smc: normalizeSmcSettings(cfg.smc),
        });
      },
      deleteLayout: (id) => set({ savedLayouts: get().savedLayouts.filter((l) => l.id !== id) }),
      replaceCloud: (layouts, drawings) =>
        set({
          savedLayouts: layouts ?? [],
          drawings: { ...get().drawings, ...(drawings ?? {}) },
        }),
      mergeCloudDrawings: (remote) => {
        const { drawings, drawingUpdatedAt } = get();
        const merged = mergeRemoteDrawings(drawings, drawingUpdatedAt, remote);
        if (!merged.changed) return;
        set({ drawings: merged.drawings, drawingUpdatedAt: merged.updatedAt });
      },
      };
    },
    {
      name: "vantick.chart.v1",
      version: 6,
      migrate: (persisted, version) => {
        let state = (persisted ?? {}) as Partial<ChartState>;
        if (version < 2) {
          // v2: charts start clean (SLK reference) — drop the legacy default
          // indicators, volume histogram and structure overlays from saved state.
          state = {
            ...state,
            indicators: [],
            appearance: normalizeAppearance({ ...state.appearance, showVolume: false }),
            smc: { ...DEFAULT_SMC },
            autoScale: true,
            priceScaleLocked: false,
            paneStretch: {},
          };
        }
        if (version < 3) {
          // v3: chart settings expanded (grid/crosshair colours, borders, precision,
          // timezone, sessions, scale margins) plus auto-scale/lock/pane stretch.
          state = {
            ...state,
            appearance: normalizeAppearance(state.appearance),
            autoScale: state.autoScale ?? true,
            priceScaleLocked: state.priceScaleLocked ?? false,
            paneStretch: state.paneStretch ?? {},
          };
        }
        if (version < 4) {
          // v4: expanded drawing system — cursor tools split from drawing kinds,
          // favourites, per-tool default styles, templates and per-context sync stamps.
          const drawings = (state.drawings ?? {}) as DrawingMap;
          const stamped: Record<string, number> = { ...(state.drawingUpdatedAt ?? {}) };
          const now = Date.now();
          for (const key of Object.keys(drawings)) if (!stamped[key]) stamped[key] = now;
          const legacyTool = state.activeTool as string | undefined;
          state = {
            ...state,
            activeTool: legacyTool === "cursor" || !legacyTool ? "pointer" : state.activeTool,
            favoriteTools: Array.isArray(state.favoriteTools) ? state.favoriteTools : [...DEFAULT_FAVORITE_TOOLS],
            toolDefaults: state.toolDefaults ?? {},
            drawingTemplates: Array.isArray(state.drawingTemplates) ? state.drawingTemplates : [],
            drawingUpdatedAt: stamped,
          };
        }
        if (version < 5) {
          // v5: per-instance indicator styling, presets, custom scripts and expanded
          // indicator library. Existing indicator records get normalised styles.
          const scripts = Array.isArray(state.customScripts)
            ? (state.customScripts as CustomIndicatorScript[]).filter(
                (s) => s && typeof s.id === "string" && typeof s.name === "string" && typeof s.source === "string" && validateCustomIndicator(s.source).ok,
              )
            : [];
          const presets = Array.isArray(state.indicatorPresets)
            ? (state.indicatorPresets as IndicatorPreset[]).map((p) => ({
                ...p,
                indicators: normalizeChartIndicators(p.indicators),
              }))
            : [];
          state = {
            ...state,
            indicators: normalizeChartIndicators(state.indicators),
            indicatorPresets: presets,
            customScripts: scripts,
          };
        }
        if (version < 6) {
          // v6: explicit SMC lifecycle engine — expanded overlay toggles, colours,
          // detection options and timeframe filter. Legacy seven-toggle objects keep
          // their values; saved layouts are normalised the same way.
          const layouts = Array.isArray(state.savedLayouts)
            ? (state.savedLayouts as SavedLayout[]).map((l) =>
                l && l.config ? { ...l, config: { ...l.config, smc: normalizeSmcSettings(l.config.smc) } } : l,
              )
            : [];
          state = {
            ...state,
            smc: normalizeSmcSettings(state.smc),
            savedLayouts: layouts,
          };
        }
        return state as ChartState;
      },
      partialize: (s) => ({
        layout: s.layout,
        slots: s.slots,
        activeSlot: s.activeSlot,
        indicators: s.indicators,
        indicatorPresets: s.indicatorPresets,
        customScripts: s.customScripts,
        appearance: s.appearance,
        smc: s.smc,
        activeTool: s.activeTool,
        magnet: s.magnet,
        keepDrawing: s.keepDrawing,
        drawings: s.drawings,
        drawingUpdatedAt: s.drawingUpdatedAt,
        savedLayouts: s.savedLayouts,
        autoScale: s.autoScale,
        priceScaleLocked: s.priceScaleLocked,
        paneStretch: s.paneStretch,
        favoriteTools: s.favoriteTools,
        toolDefaults: s.toolDefaults,
        drawingTemplates: s.drawingTemplates,
      }),
    },
  ),
);
