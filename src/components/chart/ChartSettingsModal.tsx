"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, LayoutTemplate, RotateCcw } from "lucide-react";
import { Button, Modal, Select } from "@/components/ui";
import { DEFAULT_APPEARANCE, useChart, type Appearance, type ChartType, type LineWidthSetting } from "@/store/chart";
import { usePreferences } from "@/store/preferences";
import type { LineStyleKind } from "@/lib/drawing-geometry";
import { cls } from "@/lib/format";
import { resolveCandleColors, SLK_CANDLE_DOWN, SLK_CANDLE_UP } from "@/lib/chart/candle-colors";
import { getChartPalette } from "./palette";

type SettingsTab = "symbol" | "status" | "canvas" | "events";

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: "symbol", label: "Symbol" },
  { id: "status", label: "Status line" },
  { id: "canvas", label: "Canvas" },
  { id: "events", label: "Events" },
];

const SWATCHES = [
  SLK_CANDLE_UP,
  SLK_CANDLE_DOWN,
  "#0072f5",
  "#ffb224",
  "#bf7af0",
  "#0091ff",
  "#12a594",
  "#ea3e83",
  "#8f8f8f",
  "#c9c9c9",
  "#ededed",
  "#ffffff",
];

const CHART_STYLES: Array<{ value: ChartType; label: string }> = [
  { value: "candles", label: "Candlesticks" },
  { value: "bars", label: "OHLC bars" },
  { value: "line", label: "Line" },
  { value: "area", label: "Area" },
  { value: "baseline", label: "Baseline" },
];

function toHexColor(value: string): string {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
  }
  return "#0072f5";
}

function usePopoverDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  return ref;
}

export function ColorButton({
  label,
  value,
  fallback,
  allowAuto = false,
  onChange,
}: {
  label: string;
  value: string | null;
  fallback: string;
  allowAuto?: boolean;
  onChange: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const shown = value ?? fallback;
  const matches = (hex: string) => (value ?? "").toLowerCase() === hex.toLowerCase();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const close = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function openPicker() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect && typeof window !== "undefined") {
      const width = 196;
      const height = 148;
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
      const top = window.innerHeight - rect.bottom > height + 12 ? rect.bottom + 6 : Math.max(8, rect.top - height - 6);
      setPos({ left, top });
    }
    setOpen(true);
  }

  const popover = open && pos
    ? createPortal(
        <div
          ref={popRef}
          role="dialog"
          aria-label={`${label} picker`}
          className="w-[196px] rounded-[8px] border border-line bg-surface p-2 shadow-[var(--c-shadow)] animate-fade-up"
          style={{ position: "fixed", left: pos.left, top: pos.top, zIndex: 130 }}
        >
          <div className="grid grid-cols-6 gap-1.5">
            {SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                title={hex}
                aria-label={`${label} ${hex}`}
                aria-pressed={matches(hex)}
                onClick={() => {
                  onChange(hex);
                  setOpen(false);
                }}
                className={cls(
                  "focus-ring flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] border transition-colors",
                  matches(hex) ? "border-ink" : "border-line/60 hover:border-line-strong",
                )}
                style={{ background: hex }}
              >
                {matches(hex) ? <Check size={11} className="text-white drop-shadow" /> : null}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2">
            <label className="flex cursor-pointer items-center gap-1.5 text-[10.5px] text-muted">
              <input
                type="color"
                value={toHexColor(shown)}
                onChange={(e) => onChange(e.target.value)}
                aria-label={`Custom colour for ${label}`}
                className="h-6 w-7 cursor-pointer rounded border border-line bg-transparent p-0.5"
              />
              Custom
            </label>
            {allowAuto ? (
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
                title="Use the theme default colour"
                className="focus-ring inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] border border-line px-1.5 py-1 text-[10.5px] text-muted transition-colors hover:border-line-strong hover:text-ink"
              >
                <span className="block h-3 w-3 rounded-[3px] border border-line/70" style={{ background: fallback }} />
                Auto
              </button>
            ) : null}
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openPicker}
        className={cls(
          "focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] border transition-colors",
          open ? "border-line-strong bg-surface-2" : "border-transparent hover:bg-surface-2",
        )}
      >
        <span
          className="block h-[20px] w-[20px] rounded-[5px] border border-line-strong/70"
          style={{
            background:
              allowAuto && value === null
                ? `linear-gradient(135deg, transparent 42%, var(--c-line-strong) 42%, var(--c-line-strong) 58%, transparent 58%), ${shown}`
                : shown,
          }}
        />
      </button>
      {popover}
    </div>
  );
}

function SlkSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h4 className="pb-0.5 pt-1 text-[11px] font-medium text-faint">{title}</h4>
      {children}
    </section>
  );
}

function SlkCheck({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={cls("flex cursor-pointer items-center gap-2.5 text-[13px] text-ink", disabled && "cursor-not-allowed opacity-45")}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        className={cls(
          "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent/50",
          checked ? "border-accent bg-accent text-accent-ink" : "border-line-strong bg-surface",
        )}
      >
        {checked ? <Check size={12} strokeWidth={3} /> : null}
      </span>
      <span>{label}</span>
    </label>
  );
}

function SlkColorRow({
  label,
  colorLabel,
  value,
  fallback,
  allowAuto,
  onChange,
}: {
  label: string;
  colorLabel?: string;
  value: string | null;
  fallback: string;
  allowAuto?: boolean;
  onChange: (value: string | null) => void;
}) {
  const ariaLabel = colorLabel ?? (/(colour|color)$/i.test(label) ? label : `${label} colour`);
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <span className="text-[13px] text-ink">{label}</span>
      <ColorButton label={ariaLabel} value={value} fallback={fallback} allowAuto={allowAuto} onChange={onChange} />
    </div>
  );
}

function SlkCheckColorRow({
  label,
  checked,
  onCheckedChange,
  colorLabel,
  colorValue,
  colorFallback,
  allowAuto = true,
  onColorChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  colorLabel: string;
  colorValue: string | null;
  colorFallback: string;
  allowAuto?: boolean;
  onColorChange: (value: string | null) => void;
}) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <SlkCheck label={label} checked={checked} onChange={onCheckedChange} />
      <ColorButton label={colorLabel} value={colorValue} fallback={colorFallback} allowAuto={allowAuto} onChange={onColorChange} />
    </div>
  );
}

function SlkSelectRow({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <span className="shrink-0 whitespace-nowrap text-[13px] text-ink">{label}</span>
      <div className="w-[164px] shrink-0">
        <Select
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 w-full rounded-[7px] border-line px-2 text-[12px]"
        >
          {children}
        </Select>
      </div>
    </div>
  );
}

function widthOptions() {
  return [1, 2, 3, 4].map((w) => (
    <option key={w} value={String(w)}>
      {w}px
    </option>
  ));
}

function lineStyleOptions() {
  return (
    <>
      <option value="solid">Solid line</option>
      <option value="dashed">Dashed line</option>
      <option value="dotted">Dotted line</option>
    </>
  );
}

const PRESETS: Array<{ label: string; description: string; patch: Partial<Appearance> }> = [
  {
    label: "SLK Radar defaults",
    description: "Status line + bid/ask lines, 24h UTC",
    patch: { ...DEFAULT_APPEARANCE },
  },
  {
    label: "Compact status line",
    description: "No logo, badge or background strip",
    patch: {
      showLogo: false,
      showMarketStatus: false,
      showChartValues: true,
      showBidAsk: true,
      showSpread: true,
      showBarTimer: true,
      showClock: true,
      statusLineBackground: false,
      statusLineOpacity: 0,
      showIndicatorTitles: false,
      showIndicatorInputs: false,
      showIndicatorValues: true,
    },
  },
  {
    label: "Clean canvas",
    description: "No grid, watermark or bid/ask lines",
    patch: {
      gridVert: false,
      gridHorz: false,
      watermark: false,
      bidAskLines: false,
      sessionBreaks: false,
      statusLineBackground: false,
      statusLineOpacity: 0,
    },
  },
  {
    label: "High-contrast price lines",
    description: "2px solid bid/ask lines with axis labels",
    patch: {
      bidAskLines: true,
      bidAskLineLabels: true,
      bidAskLineWidth: 2,
      bidAskLineStyle: "solid",
      showBidAsk: true,
      showSpread: true,
    },
  },
];

export function AppearanceModal({ open, onClose, onOpenSmc }: { open: boolean; onClose: () => void; onOpenSmc: () => void }) {
  const appearance = useChart((s) => s.appearance);
  const indicators = useChart((s) => s.indicators);
  const update = useChart((s) => s.updateAppearance);
  const theme = usePreferences((s) => s.theme);
  const pal = getChartPalette(theme);
  const candle = resolveCandleColors(appearance, theme);
  const [tab, setTab] = useState<SettingsTab>("symbol");
  const [templateOpen, setTemplateOpen] = useState(false);
  const originalRef = useRef<Appearance | null>(null);
  const templateRef = usePopoverDismiss(templateOpen, () => setTemplateOpen(false));

  useEffect(() => {
    if (!open) return;
    originalRef.current = { ...useChart.getState().appearance };
    setTab("symbol");
    setTemplateOpen(false);
  }, [open]);

  function cancel() {
    if (originalRef.current) update(originalRef.current);
    originalRef.current = null;
    onClose();
  }

  function confirm() {
    originalRef.current = null;
    onClose();
  }

  function applyPreset(patch: Partial<Appearance>) {
    update(patch);
    setTemplateOpen(false);
  }

  const set = (patch: Partial<Appearance>) => update(patch);
  const indicatorCount = indicators.filter((i) => i.visible).length;
  const showBidAskNote = "Live Bid/Ask values come from the Binance order-book stream; delayed and sample feeds show dashes instead.";

  return (
    <Modal
      open={open}
      onClose={cancel}
      title="Chart settings"
      size="md"
      panelClassName="flex max-h-[calc(100dvh-24px)] flex-col"
      bodyClassName="min-h-0 flex-1 overflow-y-auto px-4 py-0"
      footer={
        <>
          <div ref={templateRef} className="relative">
            <Button variant="ghost" icon={<LayoutTemplate size={14} />} onClick={() => setTemplateOpen((v) => !v)} aria-haspopup="menu" aria-expanded={templateOpen}>
              Template
            </Button>
            {templateOpen ? (
              <div
                role="menu"
                aria-label="Chart templates"
                className="absolute bottom-full left-0 z-30 mb-2 w-[264px] rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--c-shadow)] animate-fade-up"
              >
                <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Chart templates</p>
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    role="menuitem"
                    onClick={() => applyPreset(preset.patch)}
                    className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left transition-colors hover:bg-surface-2"
                  >
                    <span className="block text-[12.5px] font-medium text-ink">{preset.label}</span>
                    <span className="block text-[10.5px] text-faint">{preset.description}</span>
                  </button>
                ))}
                <div className="my-1 h-px bg-line" aria-hidden="true" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => applyPreset({ ...DEFAULT_APPEARANCE })}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <RotateCcw size={13} /> Reset everything to defaults
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setTemplateOpen(false);
                    onClose();
                    onOpenSmc();
                  }}
                  className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[12.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  Structure overlays…
                </button>
              </div>
            ) : null}
          </div>
          <div className="flex-1" />
          <Button variant="ghost" onClick={cancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={confirm}>
            OK
          </Button>
        </>
      }
    >
      <div
        className="sticky top-0 z-10 -mx-4 mb-1 flex items-center gap-5 border-b border-line bg-surface px-4 pt-3.5"
        role="tablist"
        aria-label="Chart settings sections"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              id={`chart-settings-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`chart-settings-panel-${t.id}`}
              onClick={() => setTab(t.id)}
              className={cls(
                "focus-ring relative -mb-px cursor-pointer pb-2.5 text-[13px] font-medium transition-colors",
                active ? "text-ink" : "text-muted hover:text-ink",
              )}
            >
              {t.label}
              {active ? <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-accent" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>

      <div
        id={`chart-settings-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`chart-settings-tab-${tab}`}
        className="space-y-3.5 pb-2 pt-3"
      >
        {tab === "symbol" ? (
          <>
            <SlkSection title="Chart">
              <SlkSelectRow label="Chart style" value={appearance.chartType} onChange={(v) => set({ chartType: v as ChartType })}>
                {CHART_STYLES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </SlkSelectRow>
            </SlkSection>
            <SlkSection title="Candles">
              <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="text-[13px] text-ink">Body</span>
                <div className="flex items-center gap-1">
                  <ColorButton label="Up candle body colour" value={appearance.upColor} fallback={candle.up} onChange={(v) => set({ upColor: v ?? candle.up })} />
                  <ColorButton label="Down candle body colour" value={appearance.downColor} fallback={candle.down} onChange={(v) => set({ downColor: v ?? candle.down })} />
                </div>
              </div>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <SlkCheck label="Borders" checked={appearance.borderVisible} onChange={(v) => set({ borderVisible: v })} />
                <div className="flex items-center gap-1">
                  <ColorButton label="Up candle border colour" value={appearance.borderUpColor} fallback={candle.borderUp} allowAuto onChange={(v) => set({ borderUpColor: v })} />
                  <ColorButton label="Down candle border colour" value={appearance.borderDownColor} fallback={candle.borderDown} allowAuto onChange={(v) => set({ borderDownColor: v })} />
                </div>
              </div>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="text-[13px] text-ink">Wick</span>
                <div className="flex items-center gap-1">
                  <ColorButton label="Up candle wick colour" value={appearance.wickUpColor} fallback={candle.wickUp} allowAuto onChange={(v) => set({ wickUpColor: v })} />
                  <ColorButton label="Down candle wick colour" value={appearance.wickDownColor} fallback={candle.wickDown} allowAuto onChange={(v) => set({ wickDownColor: v })} />
                </div>
              </div>
            </SlkSection>
            <SlkSection title="Line chart">
              <SlkColorRow label="Line" value={appearance.lineColor} fallback={pal.accent} onChange={(v) => set({ lineColor: v ?? pal.accent })} />
            </SlkSection>
            <SlkSection title="Time">
              <SlkSelectRow label="Time zone" value={appearance.timeZone} onChange={(v) => set({ timeZone: v as Appearance["timeZone"] })}>
                <option value="utc">Automatic UTC</option>
                <option value="local">Local (browser)</option>
              </SlkSelectRow>
            </SlkSection>
          </>
        ) : null}

        {tab === "status" ? (
          <>
            <SlkSection title="Instrument">
              <SlkCheck label="Logo" checked={appearance.showLogo} onChange={(v) => set({ showLogo: v })} />
              <SlkCheck label="Open market status" checked={appearance.showMarketStatus} onChange={(v) => set({ showMarketStatus: v })} />
              <SlkCheck label="Chart values" checked={appearance.showChartValues} onChange={(v) => set({ showChartValues: v })} />
            </SlkSection>
            <SlkSection title="Live data">
              <SlkCheck label="Bid / ask quote" checked={appearance.showBidAsk} onChange={(v) => set({ showBidAsk: v })} />
              <SlkCheck
                label="Spread"
                checked={appearance.showSpread}
                disabled={!appearance.showBidAsk}
                onChange={(v) => set({ showSpread: v })}
              />
              <SlkCheck label="Bar close timer" checked={appearance.showBarTimer} onChange={(v) => set({ showBarTimer: v })} />
              <SlkCheck label="Chart clock (UTC / local)" checked={appearance.showClock} onChange={(v) => set({ showClock: v })} />
              <p className="pt-0.5 text-[10.5px] leading-relaxed text-faint">{showBidAskNote}</p>
            </SlkSection>
            <SlkSection title={`Indicators${indicatorCount > 0 ? ` · ${indicatorCount} visible` : ""}`}>
              <SlkCheck label="Titles" checked={appearance.showIndicatorTitles} onChange={(v) => set({ showIndicatorTitles: v })} />
              <SlkCheck label="Inputs" checked={appearance.showIndicatorInputs} onChange={(v) => set({ showIndicatorInputs: v })} />
              <SlkCheck label="Values" checked={appearance.showIndicatorValues} onChange={(v) => set({ showIndicatorValues: v })} />
              <SlkCheck label="Background" checked={appearance.statusLineBackground} onChange={(v) => set({ statusLineBackground: v })} />
              {appearance.statusLineBackground ? (
                <div className="flex min-h-8 items-center justify-between gap-3 pl-7">
                  <div className="flex flex-1 items-center gap-2">
                    <span className="text-[12px] text-muted">Opacity</span>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={1}
                      value={Math.round(appearance.statusLineOpacity)}
                      onChange={(e) => set({ statusLineOpacity: Number(e.target.value) })}
                      aria-label="Status line background opacity percent"
                      className="h-1.5 flex-1 cursor-pointer"
                      style={{ accentColor: "var(--c-accent)" }}
                    />
                  </div>
                  <span className="tabular w-11 rounded-[5px] border border-line px-1.5 py-1 text-center text-[11px] text-ink">
                    {Math.round(appearance.statusLineOpacity)}%
                  </span>
                </div>
              ) : null}
            </SlkSection>
          </>
        ) : null}

        {tab === "canvas" ? (
          <>
            <SlkSection title="Background">
              <SlkColorRow
                label="Background"
                value={appearance.backgroundOverride}
                fallback={pal.bg}
                allowAuto
                onChange={(v) => set({ backgroundOverride: v })}
              />
            </SlkSection>
            <SlkSection title="Grid">
              <SlkCheckColorRow
                label="Vertical grid lines"
                checked={appearance.gridVert}
                onCheckedChange={(v) => set({ gridVert: v })}
                colorLabel="Vertical grid colour"
                colorValue={appearance.gridVertColor}
                colorFallback={pal.grid}
                onColorChange={(v) => set({ gridVertColor: v })}
              />
              <SlkCheckColorRow
                label="Horizontal grid lines"
                checked={appearance.gridHorz}
                onCheckedChange={(v) => set({ gridHorz: v })}
                colorLabel="Horizontal grid colour"
                colorValue={appearance.gridHorzColor}
                colorFallback={pal.grid}
                onColorChange={(v) => set({ gridHorzColor: v })}
              />
            </SlkSection>
            <SlkSection title="Crosshair">
              <SlkCheckColorRow
                label="Crosshair"
                checked={appearance.crosshair}
                onCheckedChange={(v) => set({ crosshair: v })}
                colorLabel="Crosshair colour"
                colorValue={appearance.crosshairColor}
                colorFallback={withAlphaHex(pal.accent, 0.5)}
                onColorChange={(v) => set({ crosshairColor: v })}
              />
              <SlkSelectRow label="Line style" value={appearance.crosshairLineStyle} onChange={(v) => set({ crosshairLineStyle: v as LineStyleKind })}>
                {lineStyleOptions()}
              </SlkSelectRow>
              <SlkSelectRow
                label="Thickness"
                value={String(appearance.crosshairWidth)}
                onChange={(v) => set({ crosshairWidth: Number(v) as LineWidthSetting })}
              >
                {[1, 2, 3].map((w) => (
                  <option key={w} value={String(w)}>
                    {w}px
                  </option>
                ))}
              </SlkSelectRow>
            </SlkSection>
            <SlkSection title="Watermark">
              <SlkCheckColorRow
                label="Brand watermark"
                checked={appearance.watermark}
                onCheckedChange={(v) => set({ watermark: v })}
                colorLabel="Watermark colour"
                colorValue={appearance.watermarkColor}
                colorFallback={pal.muted}
                onColorChange={(v) => set({ watermarkColor: v })}
              />
            </SlkSection>
            <SlkSection title="Scales">
              <SlkColorRow
                label="Text colour"
                value={appearance.scalesTextColor}
                fallback={pal.muted}
                allowAuto
                onChange={(v) => set({ scalesTextColor: v })}
              />
              <SlkSelectRow label="Text size" value={String(appearance.scalesTextSize)} onChange={(v) => set({ scalesTextSize: Number(v) })}>
                {[9, 10, 11, 12, 13, 14, 15].map((size) => (
                  <option key={size} value={String(size)}>
                    {size}px
                  </option>
                ))}
              </SlkSelectRow>
              <SlkCheckColorRow
                label="Scales lines"
                checked={appearance.scalesLines}
                onCheckedChange={(v) => set({ scalesLines: v })}
                colorLabel="Scales lines colour"
                colorValue={appearance.scalesLinesColor}
                colorFallback={pal.line}
                onColorChange={(v) => set({ scalesLinesColor: v })}
              />
              <SlkCheck label="Invert scale" checked={appearance.invertScale} onChange={(v) => set({ invertScale: v })} />
              <SlkCheck label="Price label" checked={appearance.showPriceLabel} onChange={(v) => set({ showPriceLabel: v })} />
              <SlkCheckColorRow
                label="Price line"
                checked={appearance.showPriceLine}
                onCheckedChange={(v) => set({ showPriceLine: v })}
                colorLabel="Price line colour"
                colorValue={appearance.priceLineColor}
                colorFallback={pal.accent}
                onColorChange={(v) => set({ priceLineColor: v })}
              />
              <SlkSelectRow
                label="Price line thickness"
                value={String(appearance.priceLineWidth)}
                onChange={(v) => set({ priceLineWidth: Number(v) as LineWidthSetting })}
              >
                {widthOptions()}
              </SlkSelectRow>
            </SlkSection>
            <SlkSection title="Bid & ask lines">
              <SlkCheck label="Bid & ask lines" checked={appearance.bidAskLines} onChange={(v) => set({ bidAskLines: v })} />
              <SlkCheck
                label="Axis labels"
                checked={appearance.bidAskLineLabels}
                disabled={!appearance.bidAskLines}
                onChange={(v) => set({ bidAskLineLabels: v })}
              />
              <SlkColorRow label="Bid colour" value={appearance.bidColor} fallback={pal.up} onChange={(v) => set({ bidColor: v ?? pal.up })} />
              <SlkColorRow label="Ask colour" value={appearance.askColor} fallback={pal.down} onChange={(v) => set({ askColor: v ?? pal.down })} />
              <SlkSelectRow label="Line style" value={appearance.bidAskLineStyle} onChange={(v) => set({ bidAskLineStyle: v as LineStyleKind })}>
                {lineStyleOptions()}
              </SlkSelectRow>
              <SlkSelectRow
                label="Thickness"
                value={String(appearance.bidAskLineWidth)}
                onChange={(v) => set({ bidAskLineWidth: Number(v) as LineWidthSetting })}
              >
                {widthOptions()}
              </SlkSelectRow>
              <p className="pt-0.5 text-[10.5px] leading-relaxed text-faint">
                Bid/Ask price lines sit on the main chart with price-scale labels. Live updates require the Binance feed.
              </p>
            </SlkSection>
            <SlkSection title="Time scale">
              <SlkSelectRow label="Hours format" value={appearance.timeFormat} onChange={(v) => set({ timeFormat: v as Appearance["timeFormat"] })}>
                <option value="24">24-hours</option>
                <option value="12">12-hours</option>
              </SlkSelectRow>
            </SlkSection>
          </>
        ) : null}

        {tab === "events" ? (
          <SlkSection title="Session breaks">
            <SlkCheck label="Session breaks" checked={appearance.sessionBreaks} onChange={(v) => set({ sessionBreaks: v })} />
            <SlkColorRow
              label="Colour"
              colorLabel="Session break colour"
              value={appearance.sessionBreakColor}
              fallback={pal.muted}
              allowAuto
              onChange={(v) => set({ sessionBreakColor: v })}
            />
            <SlkSelectRow
              label="Line style"
              value={appearance.sessionBreakLineStyle}
              onChange={(v) => set({ sessionBreakLineStyle: v as LineStyleKind })}
            >
              {lineStyleOptions()}
            </SlkSelectRow>
            <SlkSelectRow
              label="Thickness"
              value={String(appearance.sessionBreakWidth)}
              onChange={(v) => set({ sessionBreakWidth: Number(v) as LineWidthSetting })}
            >
              {widthOptions()}
            </SlkSelectRow>
            <p className="pt-1 text-[10.5px] leading-relaxed text-faint">
              Draws a vertical marker where candles skip a session (weekends, overnight gaps, holidays). Continuous 24/7 crypto feeds
              usually show none. Corporate events such as dividends and splits are not provided by the connected market feeds.
            </p>
          </SlkSection>
        ) : null}
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-[10.5px] leading-relaxed text-faint">
        <RotateCcw size={11} /> Changes preview live on the chart. Cancel restores the previous look; OK keeps it. Settings are saved with
        layouts and backups.
      </p>
    </Modal>
  );
}

function withAlphaHex(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  if (value.length !== 6) return hex;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
