"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Code,
  Eye,
  EyeOff,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { Button, EmptyState, Input, Select, Textarea } from "@/components/ui";
import { toast } from "@/lib/client/toast";
import { cls } from "@/lib/format";
import { INDICATOR_DEFS, indicatorDef, type IndicatorDef, type IndicatorParamDef, type IndicatorType } from "@/lib/indicators";
import { INDICATOR_LINE_STYLES, INDICATOR_PANE_OPTIONS, isHexColor, normalizeIndicatorStyle, plotColor } from "@/lib/indicator-style";
import {
  CUSTOM_SCRIPT_TEMPLATE,
  parseCustomIndicator,
  validateCustomIndicator,
  type CustomIndicatorInputDef,
  type CustomIndicatorScript,
} from "@/lib/indicator-dsl";
import { useChart, type ChartIndicator } from "@/store/chart";

const CATEGORY_ORDER: Array<IndicatorDef["category"]> = ["Trend", "Momentum", "Volatility", "Volume", "Levels"];

function plotDefsFor(ind: ChartIndicator, def: IndicatorDef, scripts: CustomIndicatorScript[]): Array<{ key: string; label: string }> {
  if (ind.type === "custom") {
    const script = scripts.find((s) => s.id === ind.scriptId);
    return script ? parseCustomIndicator(script.source)?.plots ?? [] : [];
  }
  return def.plots;
}

function parameterSummary(ind: ChartIndicator, def: IndicatorDef): string {
  if (ind.type === "custom") return ind.scriptId ? "Custom script" : "Missing script";
  const parts = def.params
    .filter((p) => !p.showWhen || p.showWhen.values.includes(ind.params[p.showWhen.key] ?? indicatorDef(ind.type).params.find((x) => x.key === p.showWhen!.key)?.default ?? 0))
    .slice(0, 3)
    .map((p) => {
      const value = ind.params[p.key] ?? p.default;
      if (p.kind === "select") return `${p.label}: ${p.options?.find((o) => o.value === value)?.label ?? value}`;
      return `${p.label} ${Number.isInteger(value) ? value : Number(value.toFixed(2))}`;
    });
  if (parts.length === 0) return def.category;
  return parts.join(" · ");
}

function ParamField({
  param,
  value,
  onChange,
}: {
  param: Pick<IndicatorParamDef, "key" | "label" | "default" | "min" | "max" | "step" | "kind" | "options"> & { hint?: string };
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-[10px] font-medium text-muted">{param.label}</span>
      {param.kind === "select" && param.options ? (
        <Select value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-7 px-2 text-[11px]" aria-label={param.label}>
          {param.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          type="number"
          min={param.min}
          max={param.max}
          step={param.step}
          value={value}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (!Number.isFinite(next)) return;
            onChange(Math.min(param.max, Math.max(param.min, next)));
          }}
          className="h-7 px-2 text-[11px]"
          aria-label={param.label}
        />
      )}
      {param.hint ? <span className="mt-0.5 block text-[10px] leading-snug text-faint">{param.hint}</span> : null}
    </label>
  );
}

function StyleEditor({ ind, plots, def }: { ind: ChartIndicator; plots: Array<{ key: string; label: string }>; def: IndicatorDef }) {
  const setIndicatorStyle = useChart((s) => s.setIndicatorStyle);
  const style = normalizeIndicatorStyle(ind.style, def.colors);
  const update = (patch: Parameters<typeof setIndicatorStyle>[1]) => setIndicatorStyle(ind.id, patch);

  const colorRows = plots.length > 0 ? plots : [{ key: "plot", label: def.label }];

  return (
    <div className="mt-2 space-y-2.5 rounded-md border border-line/80 bg-surface-2/50 p-2.5">
      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-faint">Plots &amp; colours</p>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
          {colorRows.map((plot, idx) => {
            const visible = style.plots[plot.key] !== false;
            const color = plotColor(style, idx, def.colors);
            return (
              <div key={plot.key} className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => update({ plots: { ...style.plots, [plot.key]: !visible } })}
                  className="focus-ring shrink-0 rounded p-1 text-muted transition hover:bg-surface hover:text-ink"
                  title={visible ? `Hide ${plot.label}` : `Show ${plot.label}`}
                  aria-label={visible ? `Hide ${plot.label}` : `Show ${plot.label}`}
                  aria-pressed={visible}
                >
                  {visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <input
                  type="color"
                  value={isHexColor(color) ? color : "#2962ff"}
                  onChange={(e) => {
                    const next = [...style.colors];
                    while (next.length <= idx) next.push(def.colors[next.length % Math.max(1, def.colors.length)] ?? "#2962ff");
                    next[idx] = e.target.value;
                    update({ colors: next });
                  }}
                  className="h-6 w-7 shrink-0 cursor-pointer rounded border border-line bg-transparent p-0"
                  aria-label={`${plot.label} colour`}
                />
                <span className="truncate text-[10.5px] text-muted">{plot.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium text-muted">Line width</span>
          <Select value={style.lineWidth} onChange={(e) => update({ lineWidth: Number(e.target.value) })} className="h-7 px-2 text-[11px]" aria-label="Line width">
            {[1, 2, 3, 4].map((w) => (
              <option key={w} value={w}>
                {w}px
              </option>
            ))}
          </Select>
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium text-muted">Line style</span>
          <Select
            value={style.lineStyle}
            onChange={(e) => update({ lineStyle: e.target.value as (typeof INDICATOR_LINE_STYLES)[number] })}
            className="h-7 px-2 text-[11px]"
            aria-label="Line style"
          >
            {INDICATOR_LINE_STYLES.map((s) => (
              <option key={s} value={s}>
                {s[0]!.toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium text-muted">Pane</span>
          <Select
            value={style.pane}
            onChange={(e) => update({ pane: e.target.value as typeof style.pane })}
            className="h-7 px-2 text-[11px]"
            aria-label="Pane assignment"
          >
            {INDICATOR_PANE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium text-muted">
            Opacity <span className="tabular">{Math.round(style.opacity * 100)}%</span>
          </span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={style.opacity}
            onChange={(e) => update({ opacity: Number(e.target.value) })}
            className="mt-1 h-5 w-full accent-[var(--c-accent)]"
            aria-label="Opacity"
          />
        </label>
      </div>
    </div>
  );
}

function OnChartIndicator({ ind, index, total, scripts }: { ind: ChartIndicator; index: number; total: number; scripts: CustomIndicatorScript[] }) {
  const removeIndicator = useChart((s) => s.removeIndicator);
  const toggleIndicator = useChart((s) => s.toggleIndicator);
  const setIndicatorParams = useChart((s) => s.setIndicatorParams);
  const reorderIndicator = useChart((s) => s.reorderIndicator);
  const [open, setOpen] = useState(false);
  const def = indicatorDef(ind.type);
  const script = ind.type === "custom" ? scripts.find((s) => s.id === ind.scriptId) : undefined;
  const parsed = script ? parseCustomIndicator(script.source) : null;
  const plots = plotDefsFor(ind, def, scripts);
  const title = ind.type === "custom" ? script?.name ?? "Custom script" : def.label;
  const badge = ind.type === "custom" ? "OB" : def.label.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || def.label.slice(0, 2);
  const params = def.params.filter((p) => {
    if (!p.showWhen) return true;
    const current = ind.params[p.showWhen.key] ?? def.params.find((x) => x.key === p.showWhen!.key)?.default ?? 0;
    return p.showWhen.values.includes(current);
  });

  const customInputs: CustomIndicatorInputDef[] = ind.type === "custom" ? parsed?.inputs ?? [] : [];

  return (
    <li className={cls("rounded-[10px] border border-line bg-surface p-2.5", !ind.visible && "opacity-60")}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 font-mono text-[10px] font-semibold text-accent">
            {badge}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink">{title}</p>
            <p className="truncate text-[10px] text-faint">{parameterSummary(ind, def)}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => reorderIndicator(ind.id, "up")}
            disabled={index === 0}
            className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-30"
            title="Move indicator up"
            aria-label={`Move ${title} up`}
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            onClick={() => reorderIndicator(ind.id, "down")}
            disabled={index === total - 1}
            className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-30"
            title="Move indicator down"
            aria-label={`Move ${title} down`}
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            onClick={() => toggleIndicator(ind.id)}
            className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
            title={ind.visible ? "Hide indicator" : "Show indicator"}
            aria-label={ind.visible ? `Hide ${title}` : `Show ${title}`}
          >
            {ind.visible ? <Eye size={14} /> : <EyeOff size={14} />}
          </button>
          <button
            type="button"
            onClick={() => removeIndicator(ind.id)}
            className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-down/10 hover:text-down"
            title="Remove indicator"
            aria-label={`Remove ${title}`}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="focus-ring mt-2 flex w-full items-center justify-between rounded-md border border-line/70 bg-surface-2/40 px-2 py-1 text-[10.5px] font-medium text-muted transition hover:text-ink"
      >
        <span className="inline-flex items-center gap-1.5">
          <SlidersHorizontal size={12} /> Settings, style &amp; plots
        </span>
        <ChevronDown size={13} className={cls("transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div className="mt-2">
          {ind.type === "custom" && !script ? (
            <p className="mb-2 rounded border border-warn/30 bg-warn/10 px-2 py-1.5 text-[10.5px] text-warn">
              The script for this indicator is missing. Remove it or re-add the script from Custom scripts below.
            </p>
          ) : null}
          {params.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {params.map((p) => (
                <ParamField
                  key={p.key}
                  param={p}
                  value={ind.params[p.key] ?? p.default}
                  onChange={(v) => setIndicatorParams(ind.id, { ...ind.params, [p.key]: v })}
                />
              ))}
            </div>
          ) : null}
          {customInputs.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {customInputs.map((p) => (
                <ParamField
                  key={p.key}
                  param={{ ...p, label: p.label, kind: "number" }}
                  value={ind.params[p.key] ?? p.default}
                  onChange={(v) => {
                    const clamped = Math.min(p.max, Math.max(p.min, v));
                    setIndicatorParams(ind.id, { ...ind.params, [p.key]: clamped });
                  }}
                />
              ))}
            </div>
          ) : null}
          {ind.type === "volumeProfile" ? (
            <p className="mt-2 rounded-md border border-line/70 bg-surface-2/40 px-2 py-1.5 text-[10px] leading-relaxed text-muted">
              Uses provider-supplied volume only. POC, value area and HVN/LVN are calculated from real volume; markets without volume show an explicit unsupported message instead of synthetic data.
            </p>
          ) : null}
          <StyleEditor ind={ind} plots={plots} def={def} />
        </div>
      ) : null}
    </li>
  );
}

function CustomScriptsSection() {
  const customScripts = useChart((s) => s.customScripts);
  const saveCustomScript = useChart((s) => s.saveCustomScript);
  const deleteCustomScript = useChart((s) => s.deleteCustomScript);
  const addCustomIndicator = useChart((s) => s.addCustomIndicator);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<{ id?: string; name: string; description: string; source: string }>({
    name: "",
    description: "",
    source: CUSTOM_SCRIPT_TEMPLATE,
  });

  const validation = useMemo(() => validateCustomIndicator(draft.source), [draft.source]);
  const parsed = validation.parsed;
  const canSave = dashNameValid(draft.name) && validation.ok;

  function dashNameValid(name: string) {
    return name.trim().length > 0;
  }

  function startNew() {
    setDraft({ name: "", description: "", source: CUSTOM_SCRIPT_TEMPLATE });
    setEditorOpen(true);
  }

  function loadScript(script: CustomIndicatorScript) {
    setDraft({ id: script.id, name: script.name, description: script.description, source: script.source });
    setEditorOpen(true);
  }

  function handleSave() {
    if (!canSave) return;
    const id = saveCustomScript({ id: draft.id, name: draft.name, description: draft.description, source: draft.source });
    if (!id) {
      toast("Could not save script", { kind: "warning", message: "Fix the validation errors and give the script a name." });
      return;
    }
    setDraft((prev) => ({ ...prev, id }));
    toast("Custom script saved", { kind: "success", message: `“${draft.name.trim()}” is available to add to any chart.` });
  }

  return (
    <div className="rounded-[10px] border border-line bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ink">Custom scripts</p>
          <p className="text-[10.5px] leading-snug text-faint">Safe expression DSL — no JavaScript, no eval.</p>
        </div>
        <Button variant="secondary" size="sm" icon={<Plus size={13} />} onClick={startNew} className="h-7 px-2 text-[11px]">
          New
        </Button>
      </div>

      {customScripts.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {customScripts.map((script) => (
            <li key={script.id} className="flex items-center justify-between gap-2 rounded-md border border-line/80 bg-surface-2/40 px-2 py-1.5">
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-medium text-ink">{script.name}</p>
                {script.description ? <p className="truncate text-[10px] text-faint">{script.description}</p> : null}
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const id = addCustomIndicator(script.id);
                    if (id) toast("Added custom indicator", { kind: "success", message: `${script.name} was added to the chart.` });
                  }}
                  className="focus-ring rounded p-1.5 text-muted transition hover:bg-surface hover:text-accent"
                  title="Add to chart"
                  aria-label={`Add ${script.name} to chart`}
                >
                  <Plus size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => loadScript(script)}
                  className="focus-ring rounded p-1.5 text-muted transition hover:bg-surface hover:text-ink"
                  title="Load into editor"
                  aria-label={`Edit ${script.name}`}
                >
                  <Code size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteCustomScript(script.id);
                    if (draft.id === script.id) setDraft({ name: "", description: "", source: CUSTOM_SCRIPT_TEMPLATE });
                  }}
                  className="focus-ring rounded p-1.5 text-muted transition hover:bg-down/10 hover:text-down"
                  title="Delete script and remove instances"
                  aria-label={`Delete ${script.name}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[10.5px] text-faint">No saved scripts yet. Create one with the safe DSL editor.</p>
      )}

      {editorOpen ? (
        <div className="mt-3 space-y-2 rounded-md border border-line bg-surface-2/40 p-2.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-ink">{draft.id ? "Edit script" : "New script"}</p>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="focus-ring rounded p-1 text-muted transition hover:bg-surface hover:text-ink"
              aria-label="Close script editor"
              title="Close editor"
            >
              <X size={13} />
            </button>
          </div>
          <label className="block">
            <span className="mb-0.5 block text-[10px] font-medium text-muted">Script name</span>
            <Input
              value={draft.name}
              maxLength={80}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. RSI momentum"
              className="h-7 px-2 text-[11px]"
              aria-label="Script name"
            />
          </label>
          <label className="block">
            <span className="mb-0.5 block text-[10px] font-medium text-muted">Description</span>
            <Input
              value={draft.description}
              maxLength={240}
              onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="What the script measures"
              className="h-7 px-2 text-[11px]"
              aria-label="Script description"
            />
          </label>
          <label className="block">
            <span className="mb-0.5 block text-[10px] font-medium text-muted">Script</span>
            <Textarea
              value={draft.source}
              onChange={(e) => setDraft((prev) => ({ ...prev, source: e.target.value }))}
              spellCheck={false}
              rows={9}
              className="min-h-[150px] px-2 py-1.5 font-mono text-[10.5px] leading-relaxed"
              aria-label="Indicator script source"
            />
          </label>
          <div role="status" aria-live="polite" className="text-[10px] leading-relaxed">
            {validation.errors.length > 0 ? (
              <ul className="space-y-0.5 text-warn">
                {validation.errors.slice(0, 6).map((err, i) => (
                  <li key={`${err.line}-${err.column}-${i}`}>
                    Line {err.line}, col {err.column}: {err.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-up">
                Valid script{parsed ? ` · ${parsed.plots.length} plot${parsed.plots.length === 1 ? "" : "s"} · ${parsed.inputs.length} input${parsed.inputs.length === 1 ? "" : "s"} · pane: ${parsed.pane}` : ""}
              </p>
            )}
          </div>
          <p className="text-[10px] leading-relaxed text-faint">
            Example: <code className="font-mono">input length = 14 min 2 max 100</code>, <code className="font-mono">plot line = sma(close, length)</code>. Supported functions include sma, ema, wma, rsi, stdev, highest, lowest, atr, shift, change, roc, cum, crossOver, abs, sqrt, min, max, pow, select.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" icon={<Save size={13} />} onClick={handleSave} disabled={!canSave} className="h-7 px-2.5 text-[11px]">
              Save script
            </Button>
            <span className="text-[10px] text-faint">{draft.id ? "Updates the saved script and its chart instances." : "Saves locally and in your workspace data."}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PresetsSection() {
  const presets = useChart((s) => s.indicatorPresets);
  const savePreset = useChart((s) => s.saveIndicatorPreset);
  const restorePreset = useChart((s) => s.restoreIndicatorPreset);
  const deletePreset = useChart((s) => s.deleteIndicatorPreset);
  const indicators = useChart((s) => s.indicators);
  const [name, setName] = useState("");

  function handleSave() {
    const id = savePreset(name);
    if (!id) {
      toast("Preset not saved", { kind: "warning", message: "Add at least one indicator and enter a preset name." });
      return;
    }
    setName("");
    toast("Preset saved", { kind: "success", message: "Presets sync to your account when signed in." });
  }

  return (
    <div className="rounded-[10px] border border-line bg-surface p-3">
      <p className="text-xs font-semibold text-ink">Indicator presets</p>
      <p className="mt-0.5 text-[10.5px] leading-snug text-faint">Save the current indicator stack (settings and styles) and restore it on any chart.</p>
      <div className="mt-2 flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="Preset name"
          className="h-7 flex-1 px-2 text-[11px]"
          aria-label="Preset name"
        />
        <Button variant="secondary" size="sm" icon={<Save size={13} />} onClick={handleSave} disabled={indicators.length === 0} className="h-7 px-2 text-[11px]">
          Save
        </Button>
      </div>
      {presets.length === 0 ? (
        <p className="mt-2 text-[10.5px] text-faint">No presets saved yet.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {presets.map((preset) => (
            <li key={preset.id} className="flex items-center justify-between gap-2 rounded-md border border-line/80 bg-surface-2/40 px-2 py-1.5">
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-medium text-ink">{preset.name}</p>
                <p className="text-[10px] text-faint">
                  {preset.indicators.length} indicator{preset.indicators.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const ok = restorePreset(preset.id);
                    toast(ok ? "Preset restored" : "Could not restore preset", {
                      kind: ok ? "success" : "warning",
                      message: ok ? `“${preset.name}” replaced the current indicators.` : "The preset or one of its custom scripts is no longer available.",
                    });
                  }}
                  className="focus-ring rounded p-1.5 text-muted transition hover:bg-surface hover:text-accent"
                  title="Restore preset"
                  aria-label={`Restore preset ${preset.name}`}
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => deletePreset(preset.id)}
                  className="focus-ring rounded p-1.5 text-muted transition hover:bg-down/10 hover:text-down"
                  title="Delete preset"
                  aria-label={`Delete preset ${preset.name}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function IndicatorManager() {
  const indicators = useChart((s) => s.indicators);
  const customScripts = useChart((s) => s.customScripts);
  const addIndicator = useChart((s) => s.addIndicator);
  const [addType, setAddType] = useState<IndicatorType>("sma");
  const [search, setSearch] = useState("");

  const already = new Set(indicators.map((i) => i.type));
  const addable = INDICATOR_DEFS.filter((d) => d.type !== "custom" && (d.type === "sma" || d.type === "ema" || !already.has(d.type)));
  const query = search.trim().toLowerCase();
  const filtered = addable.filter((d) =>
    !query ? true : `${d.label} ${d.category} ${d.description} ${d.type}`.toLowerCase().includes(query),
  );
  const selectedType = filtered.some((d) => d.type === addType) ? addType : filtered[0]?.type ?? addType;
  const selectedDef = indicatorDef(selectedType);
  const selectedDisabled = !filtered.some((d) => d.type === selectedType);

  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    items: filtered.filter((d) => d.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-3">
      <div className="rounded-[10px] border border-line bg-surface-2/60 p-3">
        <p className="text-xs font-semibold text-ink">Add indicator</p>
        <div className="relative mt-2">
          <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search indicators…"
            className="h-8 pl-7 pr-2 text-xs"
            aria-label="Search indicators"
          />
        </div>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Select
            value={selectedType}
            onChange={(e) => setAddType(e.target.value as IndicatorType)}
            aria-label="Indicator to add"
            className="h-8 flex-1 text-xs"
            disabled={filtered.length === 0}
          >
            {grouped.length === 0 ? <option value={selectedType}>No matching indicators</option> : null}
            {grouped.map((group) => (
              <optgroup key={group.category} label={group.category}>
                {group.items.map((d) => (
                  <option key={d.type} value={d.type}>
                    {d.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={14} />}
            onClick={() => {
              if (filtered.length === 0) return;
              addIndicator(selectedType);
              setSearch("");
            }}
            disabled={filtered.length === 0}
          >
            Add
          </Button>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          {filtered.length === 0
            ? "No indicators match your search or all matching indicators are already on the chart."
            : `${selectedDisabled ? "This indicator is already on the chart." : selectedDef.description} ${
                selectedDef.pane === "oscillator" ? "Renders in its own pane by default." : "Renders over the price chart by default."
              }`}
        </p>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold text-ink">On this chart</p>
          <span className="text-[11px] text-faint">
            {indicators.length} total · {indicators.filter((i) => i.visible).length} visible
          </span>
        </div>
        {indicators.length === 0 ? (
          <EmptyState icon={<Layers size={18} />} title="No indicators yet" description="Add a moving average, oscillator, volume profile or custom script above." className="rounded-[10px] border border-dashed border-line" />
        ) : (
          <ul className="space-y-2">
            {indicators.map((ind, index) => (
              <OnChartIndicator key={ind.id} ind={ind} index={index} total={indicators.length} scripts={customScripts} />
            ))}
          </ul>
        )}
      </div>

      <PresetsSection />
      <CustomScriptsSection />

      <p className="text-[11px] leading-relaxed text-faint">
        Indicators are computed from the loaded candles in the browser (and identically on the server for AI context).
        Settings persist in this browser and presets sync when signed in. Custom scripts run in a restricted expression
        interpreter with a fixed operation budget; they cannot access the network, storage or JavaScript runtime.
      </p>
    </div>
  );
}
