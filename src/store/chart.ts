"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { defaultIndicatorParams, type IndicatorType } from "@/lib/indicators";
import { clamp, uid } from "@/lib/format";
import type { ProviderId, Timeframe } from "@/lib/types";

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

export interface ChartIndicator {
  id: string;
  type: IndicatorType;
  params: Record<string, number>;
  visible: boolean;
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

export interface SmcSettings {
  swings: boolean;
  labels: boolean;
  events: boolean;
  fvg: boolean;
  orderBlocks: boolean;
  liquidity: boolean;
  dealingRange: boolean;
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

export type DrawingKind =
  | "trend"
  | "ray"
  | "extended"
  | "horizontal"
  | "vertical"
  | "channel"
  | "rect"
  | "fib"
  | "fibExt"
  | "text"
  | "arrow"
  | "long"
  | "short"
  | "measure";

export type DrawingTool = "cursor" | DrawingKind;

export interface DrawingPoint {
  /** Unix epoch seconds on the chart's time scale. */
  time: number;
  price: number;
}

export interface Drawing {
  id: string;
  kind: DrawingKind;
  points: DrawingPoint[];
  color: string;
  width: number;
  text?: string;
  locked?: boolean;
  hidden?: boolean;
  extra?: { rr?: number };
  createdAt: string;
}

export type DrawingMap = Record<string, Drawing[]>;

export interface DrawingToolMeta {
  kind: DrawingKind;
  label: string;
  hint: string;
  points: 1 | 2;
  group: "Lines" | "Channels & shapes" | "Fibonacci" | "Positions & measure" | "Annotation";
}

export const DRAWING_TOOLS: DrawingToolMeta[] = [
  { kind: "trend", label: "Trend line", hint: "Click start and end points.", points: 2, group: "Lines" },
  { kind: "ray", label: "Ray", hint: "Click an origin and a direction point.", points: 2, group: "Lines" },
  { kind: "extended", label: "Extended line", hint: "Click two points; line extends both ways.", points: 2, group: "Lines" },
  { kind: "horizontal", label: "Horizontal line", hint: "Click a price level.", points: 1, group: "Lines" },
  { kind: "vertical", label: "Vertical line", hint: "Click a time.", points: 1, group: "Lines" },
  { kind: "arrow", label: "Arrow", hint: "Click start and arrow tip.", points: 2, group: "Annotation" },
  { kind: "channel", label: "Parallel channel", hint: "Click two points along the channel.", points: 2, group: "Channels & shapes" },
  { kind: "rect", label: "Rectangle", hint: "Click two opposite corners.", points: 2, group: "Channels & shapes" },
  { kind: "fib", label: "Fib retracement", hint: "Click swing start and swing end.", points: 2, group: "Fibonacci" },
  { kind: "fibExt", label: "Fib extension", hint: "Click swing start and swing end.", points: 2, group: "Fibonacci" },
  { kind: "long", label: "Long position", hint: "Click entry, then stop-loss. Target uses R:R from properties.", points: 2, group: "Positions & measure" },
  { kind: "short", label: "Short position", hint: "Click entry, then stop-loss. Target uses R:R from properties.", points: 2, group: "Positions & measure" },
  { kind: "measure", label: "Measure", hint: "Click start and end to measure move, %, and bars.", points: 2, group: "Positions & measure" },
  { kind: "text", label: "Text note", hint: "Click a location, then edit the text in properties.", points: 1, group: "Annotation" },
];

export function drawingToolMeta(kind: DrawingKind): DrawingToolMeta {
  return DRAWING_TOOLS.find((t) => t.kind === kind) ?? DRAWING_TOOLS[0]!;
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

export const DEFAULT_SMC: SmcSettings = {
  swings: false,
  labels: false,
  events: false,
  fvg: false,
  orderBlocks: false,
  liquidity: false,
  dealingRange: false,
};

/** Charts start clean like the SLK reference: no indicators, no volume pane. */
export const DEFAULT_INDICATORS: ChartIndicator[] = [];

const MAX_HISTORY = 40;

export interface ChartState {
  layout: LayoutCount;
  slots: ChartSlot[];
  activeSlot: number;
  indicators: ChartIndicator[];
  appearance: Appearance;
  smc: SmcSettings;
  activeTool: DrawingTool;
  magnet: boolean;
  keepDrawing: boolean;
  drawings: DrawingMap;
  past: DrawingMap[];
  future: DrawingMap[];
  savedLayouts: SavedLayout[];
  autoScale: boolean;
  priceScaleLocked: boolean;
  /** Persisted pane stretch factors keyed by `slotKey|indicatorStructureSig`. */
  paneStretch: Record<string, number[]>;

  setLayout: (layout: LayoutCount) => void;
  setActiveSlot: (index: number) => void;
  updateSlot: (index: number, patch: Partial<ChartSlot>) => void;
  setSlotInstrument: (index: number, provider: ProviderId, symbol: string) => void;
  setSlotTimeframe: (index: number, timeframe: Timeframe) => void;
  setSlotToActive: (index: number) => void;

  addIndicator: (type: IndicatorType) => void;
  removeIndicator: (id: string) => void;
  toggleIndicator: (id: string) => void;
  setIndicatorParams: (id: string, params: Record<string, number>) => void;
  updateAppearance: (patch: Partial<Appearance>) => void;
  resetAppearance: () => void;
  updateSmc: (patch: Partial<SmcSettings>) => void;
  setAutoScale: (on: boolean) => void;
  setPriceScaleLocked: (on: boolean) => void;
  setPaneStretch: (key: string, factors: number[]) => void;

  setActiveTool: (tool: DrawingTool) => void;
  setMagnet: (on: boolean) => void;
  setKeepDrawing: (on: boolean) => void;

  snapshotDrawings: () => void;
  addDrawing: (key: string, drawing: Omit<Drawing, "id" | "createdAt">) => string;
  updateDrawing: (key: string, id: string, patch: Partial<Drawing>, history?: boolean) => void;
  removeDrawing: (key: string, id: string) => void;
  clearContextDrawings: (key: string) => void;
  undoDrawings: () => void;
  redoDrawings: () => void;

  saveLayout: (name: string) => string;
  restoreLayout: (id: string) => void;
  deleteLayout: (id: string) => void;
  replaceCloud: (layouts: SavedLayout[], drawings: DrawingMap) => void;
}

function snapshotConfig(state: Pick<ChartState, "layout" | "slots" | "activeSlot" | "indicators" | "appearance" | "smc">): ChartConfig {
  return {
    layout: state.layout,
    slots: state.slots.map((s) => ({ ...s })),
    activeSlot: state.activeSlot,
    indicators: state.indicators.map((i) => ({ ...i, params: { ...i.params } })),
    appearance: { ...state.appearance },
    smc: { ...state.smc },
  };
}

function clampActive(layout: LayoutCount, activeSlot: number): number {
  return Math.min(activeSlot, layout - 1);
}

export const useChart = create<ChartState>()(
  persist(
    (set, get) => ({
      layout: 1,
      slots: DEFAULT_SLOTS.map((s) => ({ ...s })),
      activeSlot: 0,
      indicators: [],
      appearance: { ...DEFAULT_APPEARANCE },
      smc: { ...DEFAULT_SMC },
      activeTool: "cursor",
      magnet: false,
      keepDrawing: false,
      drawings: {},
      past: [],
      future: [],
      savedLayouts: [],
      autoScale: true,
      priceScaleLocked: false,
      paneStretch: {},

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
        const exists = get().indicators.some((i) => i.type === type && type !== "sma" && type !== "ema");
        if (exists) return;
        const ind: ChartIndicator = {
          id: uid("ind"),
          type,
          params: defaultIndicatorParams(type),
          visible: true,
        };
        set({ indicators: [...get().indicators, ind] });
      },
      removeIndicator: (id) => set({ indicators: get().indicators.filter((i) => i.id !== id) }),
      toggleIndicator: (id) => set({ indicators: get().indicators.map((i) => (i.id === id ? { ...i, visible: !i.visible } : i)) }),
      setIndicatorParams: (id, params) =>
        set({ indicators: get().indicators.map((i) => (i.id === id ? { ...i, params: { ...i.params, ...params } } : i)) }),
      updateAppearance: (patch) => set({ appearance: normalizeAppearance({ ...get().appearance, ...patch }) }),
      resetAppearance: () => set({ appearance: { ...DEFAULT_APPEARANCE } }),
      updateSmc: (patch) => set({ smc: { ...get().smc, ...patch } }),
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
        const full: Drawing = { ...drawing, id, createdAt: new Date().toISOString() };
        const { drawings, past } = get();
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: { ...drawings, [key]: [...(drawings[key] ?? []), full] },
        });
        return id;
      },
      updateDrawing: (key, id, patch, history = true) => {
        const { drawings, past } = get();
        const list = drawings[key] ?? [];
        if (!list.some((d) => d.id === id)) return;
        const next = { ...drawings, [key]: list.map((d) => (d.id === id ? { ...d, ...patch } : d)) };
        set(history ? { past: [...past, drawings].slice(-MAX_HISTORY), future: [], drawings: next } : { drawings: next });
      },
      removeDrawing: (key, id) => {
        const { drawings, past } = get();
        const list = drawings[key] ?? [];
        if (!list.some((d) => d.id === id)) return;
        set({
          past: [...past, drawings].slice(-MAX_HISTORY),
          future: [],
          drawings: { ...drawings, [key]: list.filter((d) => d.id !== id) },
        });
      },
      clearContextDrawings: (key) => {
        const { drawings, past } = get();
        if ((drawings[key] ?? []).length === 0) return;
        set({ past: [...past, drawings].slice(-MAX_HISTORY), future: [], drawings: { ...drawings, [key]: [] } });
      },
      undoDrawings: () => {
        const { past, future, drawings } = get();
        const prev = past[past.length - 1];
        if (!prev) return;
        set({ drawings: prev, past: past.slice(0, -1), future: [drawings, ...future].slice(0, MAX_HISTORY) });
      },
      redoDrawings: () => {
        const { past, future, drawings } = get();
        const next = future[0];
        if (!next) return;
        set({ drawings: next, past: [...past, drawings].slice(-MAX_HISTORY), future: future.slice(1) });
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
          indicators: cfg.indicators.map((i) => ({ ...i, params: { ...i.params } })),
          appearance: normalizeAppearance(cfg.appearance),
          smc: { ...DEFAULT_SMC, ...cfg.smc },
        });
      },
      deleteLayout: (id) => set({ savedLayouts: get().savedLayouts.filter((l) => l.id !== id) }),
      replaceCloud: (layouts, drawings) =>
        set({
          savedLayouts: layouts ?? [],
          drawings: { ...get().drawings, ...(drawings ?? {}) },
        }),
    }),
    {
      name: "vantick.chart.v1",
      version: 3,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<ChartState>;
        if (version < 2) {
          // v2: charts start clean (SLK reference) — drop the legacy default
          // indicators, volume histogram and structure overlays from saved state.
          return {
            ...state,
            indicators: [],
            appearance: normalizeAppearance({ ...state.appearance, showVolume: false }),
            smc: { ...DEFAULT_SMC },
            autoScale: true,
            priceScaleLocked: false,
            paneStretch: {},
          } as ChartState;
        }
        // v3: chart settings expanded (grid/crosshair colours, borders, precision,
        // timezone, sessions, scale margins) plus auto-scale/lock/pane stretch.
        return {
          ...state,
          appearance: normalizeAppearance(state.appearance),
          autoScale: state.autoScale ?? true,
          priceScaleLocked: state.priceScaleLocked ?? false,
          paneStretch: state.paneStretch ?? {},
        } as ChartState;
      },
      partialize: (s) => ({
        layout: s.layout,
        slots: s.slots,
        activeSlot: s.activeSlot,
        indicators: s.indicators,
        appearance: s.appearance,
        smc: s.smc,
        activeTool: s.activeTool,
        magnet: s.magnet,
        keepDrawing: s.keepDrawing,
        drawings: s.drawings,
        savedLayouts: s.savedLayouts,
        autoScale: s.autoScale,
        priceScaleLocked: s.priceScaleLocked,
        paneStretch: s.paneStretch,
      }),
    },
  ),
);
