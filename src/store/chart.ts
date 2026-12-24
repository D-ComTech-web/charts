"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { defaultIndicatorParams, type IndicatorType } from "@/lib/indicators";
import type { LineStyleKind } from "@/lib/drawing-geometry";
import { DEFAULT_VOLUME_PROFILE, type VolumeProfileSettings } from "@/lib/volume-profile";
import { DEFAULT_STRUCTURE_OPTIONS, type StructureOptions } from "@/lib/structure";
import { uid } from "@/lib/format";
import type { ProviderId, Timeframe } from "@/lib/types";

export type ChartType = "candles" | "bars" | "line" | "area" | "baseline";
export type LayoutCount = 1 | 2 | 3 | 4;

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
  /** Optional override for the primary series colour. */
  color?: string;
  /** Optional override for line width (1–3). */
  lineWidth?: number;
}

export interface IndicatorPreset {
  id: string;
  name: string;
  createdAt: string;
  indicators: ChartIndicator[];
}

export interface Appearance {
  chartType: ChartType;
  showVolume: boolean;
  upColor: string;
  downColor: string;
  wickUpColor: string;
  wickDownColor: string;
  lineColor: string;
  areaTopColor: string;
  areaBottomColor: string;
  grid: boolean;
  crosshair: boolean;
  watermark: boolean;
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
  | "ellipse"
  | "triangle"
  | "pitchfork"
  | "fib"
  | "fibExt"
  | "fibChannel"
  | "fibTimeZone"
  | "text"
  | "arrow"
  | "callout"
  | "brush"
  | "long"
  | "short"
  | "measure"
  | "dateRange"
  | "priceRange"
  | "abcd";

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
  lineStyle?: LineStyleKind;
  text?: string;
  locked?: boolean;
  hidden?: boolean;
  extra?: { rr?: number };
  createdAt: string;
}

export interface ToolStyle {
  color: string;
  width: number;
  lineStyle: LineStyleKind;
}

export type DrawingMap = Record<string, Drawing[]>;

export type DrawingGroup = "Lines" | "Channels & shapes" | "Fibonacci" | "Patterns" | "Positions & measure" | "Annotation";

export interface DrawingToolMeta {
  kind: DrawingKind;
  label: string;
  hint: string;
  /** Number of anchor points; 0 = freehand drag tool. */
  points: number;
  group: DrawingGroup;
}

export const DRAWING_TOOLS: DrawingToolMeta[] = [
  { kind: "trend", label: "Trend line", hint: "Click start and end points.", points: 2, group: "Lines" },
  { kind: "ray", label: "Ray", hint: "Click an origin and a direction point.", points: 2, group: "Lines" },
  { kind: "extended", label: "Extended line", hint: "Click two points; line extends both ways.", points: 2, group: "Lines" },
  { kind: "horizontal", label: "Horizontal line", hint: "Click a price level.", points: 1, group: "Lines" },
  { kind: "vertical", label: "Vertical line", hint: "Click a time.", points: 1, group: "Lines" },
  { kind: "channel", label: "Parallel channel", hint: "Click two points along the channel.", points: 2, group: "Channels & shapes" },
  { kind: "rect", label: "Rectangle", hint: "Click two opposite corners.", points: 2, group: "Channels & shapes" },
  { kind: "ellipse", label: "Ellipse", hint: "Click two opposite corners of the bounding box.", points: 2, group: "Channels & shapes" },
  { kind: "triangle", label: "Triangle", hint: "Click three corners of the triangle.", points: 3, group: "Channels & shapes" },
  { kind: "pitchfork", label: "Pitchfork", hint: "Click the pivot, then two swing points for the tines.", points: 3, group: "Channels & shapes" },
  { kind: "fib", label: "Fib retracement", hint: "Click swing start and swing end.", points: 2, group: "Fibonacci" },
  { kind: "fibExt", label: "Fib extension", hint: "Click swing start and swing end.", points: 2, group: "Fibonacci" },
  { kind: "fibChannel", label: "Fib channel", hint: "Click trend start, trend end, then the channel width point.", points: 3, group: "Fibonacci" },
  { kind: "fibTimeZone", label: "Fib time zone", hint: "Click the start and end of the time unit.", points: 2, group: "Fibonacci" },
  { kind: "abcd", label: "ABCD pattern", hint: "Click A, B, C then D to complete the pattern.", points: 4, group: "Patterns" },
  { kind: "long", label: "Long position", hint: "Click entry, then stop-loss. Target uses R:R from properties.", points: 2, group: "Positions & measure" },
  { kind: "short", label: "Short position", hint: "Click entry, then stop-loss. Target uses R:R from properties.", points: 2, group: "Positions & measure" },
  { kind: "measure", label: "Measure", hint: "Click start and end to measure move, %, and bars.", points: 2, group: "Positions & measure" },
  { kind: "priceRange", label: "Price range", hint: "Click two prices to measure the range and percentage.", points: 2, group: "Positions & measure" },
  { kind: "dateRange", label: "Date range", hint: "Click the start and end dates to measure duration and bars.", points: 2, group: "Positions & measure" },
  { kind: "arrow", label: "Arrow", hint: "Click start and arrow tip.", points: 2, group: "Annotation" },
  { kind: "text", label: "Text note", hint: "Click a location, then type inline or edit in properties.", points: 1, group: "Annotation" },
  { kind: "callout", label: "Callout", hint: "Click the chart point, then the label position.", points: 2, group: "Annotation" },
  { kind: "brush", label: "Brush", hint: "Click and drag to draw a freehand line.", points: 0, group: "Annotation" },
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
  lineColor: "#2962ff",
  areaTopColor: "rgba(41, 98, 255, 0.28)",
  areaBottomColor: "rgba(41, 98, 255, 0.02)",
  grid: true,
  crosshair: true,
  watermark: true,
};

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
  indicatorPresets: IndicatorPreset[];
  volumeProfile: VolumeProfileSettings;
  appearance: Appearance;
  smc: SmcSettings;
  smcOptions: Required<StructureOptions>;
  activeTool: DrawingTool;
  magnet: boolean;
  keepDrawing: boolean;
  drawings: DrawingMap;
  /** Last used style per tool, so new drawings of the same kind reuse it. */
  toolStyles: Partial<Record<DrawingKind, ToolStyle>>;
  past: DrawingMap[];
  future: DrawingMap[];
  savedLayouts: SavedLayout[];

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
  setIndicatorStyle: (id: string, patch: Pick<Partial<ChartIndicator>, "color" | "lineWidth">) => void;
  saveIndicatorPreset: (name: string) => string;
  applyIndicatorPreset: (id: string) => void;
  deleteIndicatorPreset: (id: string) => void;
  updateVolumeProfile: (patch: Partial<VolumeProfileSettings>) => void;
  updateAppearance: (patch: Partial<Appearance>) => void;
  resetAppearance: () => void;
  updateSmc: (patch: Partial<SmcSettings>) => void;
  updateSmcOptions: (patch: Partial<StructureOptions>) => void;

  setActiveTool: (tool: DrawingTool) => void;
  setMagnet: (on: boolean) => void;
  setKeepDrawing: (on: boolean) => void;
  setToolStyle: (kind: DrawingKind, patch: Partial<ToolStyle>) => void;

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
      indicatorPresets: [],
      volumeProfile: { ...DEFAULT_VOLUME_PROFILE },
      appearance: { ...DEFAULT_APPEARANCE },
      smc: { ...DEFAULT_SMC },
      smcOptions: { ...DEFAULT_STRUCTURE_OPTIONS },
      activeTool: "cursor",
      magnet: false,
      keepDrawing: false,
      drawings: {},
      toolStyles: {},
      past: [],
      future: [],
      savedLayouts: [],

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
      setIndicatorStyle: (id, patch) =>
        set({ indicators: get().indicators.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
      saveIndicatorPreset: (name) => {
        const id = uid("ip");
        const preset: IndicatorPreset = {
          id,
          name: name.trim().slice(0, 60) || `Preset ${get().indicatorPresets.length + 1}`,
          createdAt: new Date().toISOString(),
          indicators: get().indicators.map((i) => ({ ...i, params: { ...i.params } })),
        };
        set({ indicatorPresets: [preset, ...get().indicatorPresets].slice(0, 30) });
        return id;
      },
      applyIndicatorPreset: (id) => {
        const preset = get().indicatorPresets.find((p) => p.id === id);
        if (!preset) return;
        set({ indicators: preset.indicators.map((i) => ({ ...i, params: { ...i.params } })) });
      },
      deleteIndicatorPreset: (id) => set({ indicatorPresets: get().indicatorPresets.filter((p) => p.id !== id) }),
      updateVolumeProfile: (patch) => {
        const next = { ...get().volumeProfile, ...patch };
        next.rows = Math.min(80, Math.max(6, Math.round(next.rows)));
        next.valueAreaPct = Math.min(95, Math.max(50, Math.round(next.valueAreaPct)));
        next.fixedBars = Math.min(500, Math.max(20, Math.round(next.fixedBars)));
        set({ volumeProfile: next });
      },
      updateAppearance: (patch) => set({ appearance: { ...get().appearance, ...patch } }),
      resetAppearance: () => set({ appearance: { ...DEFAULT_APPEARANCE } }),
      updateSmc: (patch) => set({ smc: { ...get().smc, ...patch } }),
      updateSmcOptions: (patch) => {
        const next = { ...get().smcOptions, ...patch };
        next.swingLength = Math.min(20, Math.max(1, Math.round(next.swingLength)));
        next.equalTolerancePct = Math.min(2, Math.max(0, Math.round(next.equalTolerancePct * 100) / 100));
        next.rangeLookback = Math.min(500, Math.max(10, Math.round(next.rangeLookback)));
        set({ smcOptions: next });
      },

      setActiveTool: (tool) => set({ activeTool: tool }),
      setMagnet: (on) => set({ magnet: on }),
      setKeepDrawing: (on) => set({ keepDrawing: on }),
      setToolStyle: (kind, patch) => {
        const prev = get().toolStyles[kind] ?? { color: "#2962ff", width: 1.4, lineStyle: "solid" as LineStyleKind };
        set({ toolStyles: { ...get().toolStyles, [kind]: { ...prev, ...patch } } });
      },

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
          appearance: { ...DEFAULT_APPEARANCE, ...cfg.appearance },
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
      version: 2,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<ChartState>;
        if (version < 2) {
          // v2: charts start clean (SLK reference) — drop the legacy default
          // indicators, volume histogram and structure overlays from saved state.
          return {
            ...state,
            indicators: [],
            appearance: { ...DEFAULT_APPEARANCE, ...state.appearance, showVolume: false },
            smc: { ...DEFAULT_SMC },
          } as ChartState;
        }
        return state as ChartState;
      },
      partialize: (s) => ({
        layout: s.layout,
        slots: s.slots,
        activeSlot: s.activeSlot,
        indicators: s.indicators,
        indicatorPresets: s.indicatorPresets,
        volumeProfile: s.volumeProfile,
        appearance: s.appearance,
        smc: s.smc,
        smcOptions: s.smcOptions,
        activeTool: s.activeTool,
        magnet: s.magnet,
        keepDrawing: s.keepDrawing,
        drawings: s.drawings,
        toolStyles: s.toolStyles,
        savedLayouts: s.savedLayouts,
      }),
    },
  ),
);
