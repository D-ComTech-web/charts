"use client";

import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { Drawing } from "@/store/chart";
import { withAlpha, type ChartPalette } from "./palette";
import { fmtPrice } from "@/lib/format";
import {
  FIB_EXTENSION_RATIOS,
  GANN_BOX_RATIOS,
  abcdRatios,
  anchoredVwapSeries,
  arcThroughPoints,
  clipLineT,
  dashArray,
  dateRangeStats,
  ellipseBox,
  fibChannelLines,
  fibTimeLines,
  gannFanRays,
  linearRegression,
  pitchforkRays,
  priceRangeStats,
  smoothPath,
} from "@/lib/drawing-geometry";
import { computeVolumeProfile } from "@/lib/volume-profile";
import { parseIconGlyph } from "@/lib/slk-glyphs";
import {
  fibLevelColor,
  fibLevelFraction,
  fibLevelPrice,
  formatFibLabel,
  resolveFibSettings,
} from "@/lib/chart/drawing-settings";
import {
  buildPositionStatLines,
  computePositionMetrics,
  formatPositionPill,
  resolvePositionSettings,
  targetPriceFor,
} from "@/lib/chart/position-settings";
import type { Candle } from "@/lib/types";

export interface PxPoint {
  x: number;
  y: number;
  price: number;
  time: number;
}

export interface ShapeCtx {
  W: number;
  H: number;
  cursorMode: boolean;
  selected: boolean;
  palette: ChartPalette;
  rr: number;
  barsBetween: (t0: number, t1: number) => number;
  onShapePointerDown: (e: ReactPointerEvent<SVGElement>, d: Drawing) => void;
  preview?: boolean;
  /** Loaded candles, used by regression / anchored VWAP / volume-profile drawing tools. */
  allCandles?: Candle[];
  toX?: (time: number) => number | null;
  toY?: (price: number) => number | null;
  /** Latest traded price, used by Long / Short position open PnL. */
  currentPrice?: number | null;
  /** Instrument pip size for position pips / stats (defaults to the price-magnitude rule). */
  pipSize?: number;
}

const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function seg(p0: PxPoint, p1: PxPoint, W: number, H: number, mode: "segment" | "ray" | "extended"): { a: { x: number; y: number }; b: { x: number; y: number } } | null {
  if (mode === "segment") return { a: p0, b: p1 };
  const t = clipLineT(p0, p1, W, H, mode === "ray" ? 0 : -1e6, 1e6);
  if (!t) return null;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  return { a: { x: p0.x + dx * t[0], y: p0.y + dy * t[0] }, b: { x: p0.x + dx * t[1], y: p0.y + dy * t[1] } };
}

function shortDate(time: number): string {
  return new Date(time * 1000).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "2-digit" });
}

function Label({ x, y, text, color, anchor = "start", bg, size = 10, weight = 600 }: { x: number; y: number; text: string; color: string; anchor?: "start" | "end" | "middle"; bg: string; size?: number; weight?: number }) {
  return (
    <text x={x} y={y} fill={color} fontSize={size} fontWeight={weight} textAnchor={anchor} fontFamily="ui-sans-serif, system-ui, sans-serif" stroke={bg} strokeWidth={3} paintOrder="stroke" style={{ pointerEvents: "none", userSelect: "none" }}>
      {text}
    </text>
  );
}

export function renderDrawingShape(d: Drawing, pts: PxPoint[], ctx: ShapeCtx): ReactNode {
  const { W, H, palette: pal, selected } = ctx;
  const hit = ctx.cursorMode && !ctx.preview;
  const color = d.color || pal.accent;
  const sw = Math.max(1, d.width || 1.6);
  const dash = dashArray(d.lineStyle);
  const h = (e: ReactPointerEvent<SVGElement>) => ctx.onShapePointerDown(e, d);
  const hitProps = { stroke: "transparent", strokeWidth: 16, fill: "none" as const, pointerEvents: (hit ? "stroke" : "none") as "stroke" | "none", onPointerDown: h, style: { cursor: hit ? "pointer" : "crosshair" } };
  const allHit = { fill: "transparent", pointerEvents: (hit ? "all" : "none") as "all" | "none", onPointerDown: h, style: { cursor: hit ? "pointer" : "crosshair" } };
  const baseLine = (x1: number, y1: number, x2: number, y2: number, extra: { strokeDasharray?: string; opacity?: number; width?: number } = {}) => (
    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={extra.width ?? sw} strokeDasharray={extra.strokeDasharray ?? dash} opacity={extra.opacity ?? 1} strokeLinecap="round" style={{ pointerEvents: "none" }} />
  );

  switch (d.kind) {
    case "trend":
    case "ray":
    case "extended":
    case "arrow": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const mode = d.kind === "ray" ? "ray" : d.kind === "extended" ? "extended" : d.kind === "arrow" ? "ray" : "segment";
      const s = seg(p0, p1, W, H, mode);
      if (!s) return null;
      const children: ReactNode[] = [
        <line key="v" x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} />,
        <line key="h" x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} {...hitProps} />,
      ];
      if (d.kind === "arrow") {
        const ang = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
        const len = 11 + sw * 1.5;
        for (const side of [-1, 1]) {
          const a2 = ang + Math.PI + side * 0.42;
          children.push(<line key={`ah${side}`} x1={s.b.x} y1={s.b.y} x2={s.b.x + Math.cos(a2) * len} y2={s.b.y + Math.sin(a2) * len} stroke={color} strokeWidth={sw} strokeLinecap="round" style={{ pointerEvents: "none" }} />);
        }
      }
      if (selected && ctx.cursorMode) {
        children.push(<circle key="o" cx={p0.x} cy={p0.y} r={3} fill={color} style={{ pointerEvents: "none" }} />);
      }
      return <g key={d.id}>{children}</g>;
    }

    case "horizontal": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      return (
        <g key={d.id}>
          <line x1={0} y1={p.y} x2={W} y2={p.y} stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "6 4"} opacity={0.95} style={{ pointerEvents: "none" }} />
          <line x1={0} y1={p.y} x2={W} y2={p.y} {...hitProps} />
          <Label x={W - 6} y={p.y - 5} text={`${fmtPrice(p.price)}${d.text ? ` · ${d.text}` : ""}`} color={color} anchor="end" bg={pal.bg} />
        </g>
      );
    }

    case "vertical": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const date = new Date(p.time * 1000);
      const label = date.toLocaleString("en-US", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
      return (
        <g key={d.id}>
          <line x1={p.x} y1={0} x2={p.x} y2={H} stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "4 4"} opacity={0.9} style={{ pointerEvents: "none" }} />
          <line x1={p.x} y1={0} x2={p.x} y2={H} {...hitProps} />
          <Label x={Math.min(W - 70, Math.max(6, p.x + 5))} y={14} text={label} color={color} bg={pal.bg} size={9.5} />
        </g>
      );
    }

    case "channel": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = { x: (-dy / len) * 26, y: (dx / len) * 26 };
      const a0 = p0;
      const a1 = p1;
      const b0 = { x: p0.x + off.x, y: p0.y + off.y };
      const b1 = { x: p1.x + off.x, y: p1.y + off.y };
      const poly = `${a0.x},${a0.y} ${a1.x},${a1.y} ${b1.x},${b1.y} ${b0.x},${b0.y}`;
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, 0.1)} stroke="none" style={{ pointerEvents: "none" }} />
          {baseLine(a0.x, a0.y, a1.x, a1.y)}
          {baseLine(b0.x, b0.y, b1.x, b1.y, { strokeDasharray: dash ?? "5 4" })}
          <polygon points={poly} {...allHit} />
        </g>
      );
    }

    case "rect": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const x = Math.min(p0.x, p1.x);
      const y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x);
      const hh = Math.abs(p1.y - p0.y);
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={w} height={hh} fill={withAlpha(color, 0.12)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={x + 6} y={y + 14} text={d.text} color={color} bg={pal.bg} /> : null}
          <rect x={x} y={y} width={w} height={hh} stroke="transparent" strokeWidth={10} {...allHit} />
        </g>
      );
    }

    case "ellipse": {
      if (pts.length < 2) return null;
      const box = ellipseBox(pts[0]!, pts[1]!);
      if (box.rx < 1 || box.ry < 1) return null;
      const labelY = clampNum(box.cy - box.ry + 13, 12, Math.max(12, H - 4));
      return (
        <g key={d.id}>
          <ellipse cx={box.cx} cy={box.cy} rx={box.rx} ry={box.ry} fill={withAlpha(color, 0.12)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={clampNum(box.cx - box.rx + 6, 4, Math.max(4, W - 40))} y={labelY} text={d.text} color={color} bg={pal.bg} /> : null}
          <ellipse cx={box.cx} cy={box.cy} rx={box.rx} ry={box.ry} stroke="transparent" strokeWidth={10} {...allHit} />
        </g>
      );
    }

    case "triangle": {
      if (pts.length < 2) return null;
      if (pts.length < 3) {
        const p0 = pts[0]!;
        const p1 = pts[1]!;
        return (
          <g key={d.id}>
            {baseLine(p0.x, p0.y, p1.x, p1.y)}
            <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...hitProps} />
          </g>
        );
      }
      const [a, b, c] = pts as [PxPoint, PxPoint, PxPoint];
      const poly = `${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`;
      const cx = clampNum((a.x + b.x + c.x) / 3, 10, Math.max(10, W - 50));
      const cy = clampNum((a.y + b.y + c.y) / 3, 12, Math.max(12, H - 6));
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, 0.12)} stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={cx} y={cy} text={d.text} color={color} bg={pal.bg} /> : null}
          <polygon points={poly} stroke="transparent" strokeWidth={10} {...allHit} />
        </g>
      );
    }

    case "pitchfork":
    case "schiffPitchfork": {
      if (pts.length < 3) return null;
      const [pivotRaw, p1, p2] = pts as [PxPoint, PxPoint, PxPoint];
      // Schiff pitchfork shifts the origin half-way toward the first swing point.
      const pivot = d.kind === "schiffPitchfork" ? { x: (pivotRaw.x + p1.x) / 2, y: (pivotRaw.y + p1.y) / 2 } : pivotRaw;
      const rays = pitchforkRays(pivot, p1, p2, W, H);
      if (!rays.median && !rays.upper && !rays.lower) return null;
      const fillPoly = rays.upper && rays.lower ? `${rays.upper.a.x},${rays.upper.a.y} ${rays.upper.b.x},${rays.upper.b.y} ${rays.lower.b.x},${rays.lower.b.y} ${rays.lower.a.x},${rays.lower.a.y}` : null;
      return (
        <g key={d.id}>
          {fillPoly ? <polygon points={fillPoly} fill={withAlpha(color, 0.07)} style={{ pointerEvents: "none" }} /> : null}
          {rays.median ? <line x1={rays.median.a.x} y1={rays.median.a.y} x2={rays.median.b.x} y2={rays.median.b.y} stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} /> : null}
          {rays.upper ? <line x1={rays.upper.a.x} y1={rays.upper.a.y} x2={rays.upper.b.x} y2={rays.upper.b.y} stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "6 4"} opacity={0.75} strokeLinecap="round" style={{ pointerEvents: "none" }} /> : null}
          {rays.lower ? <line x1={rays.lower.a.x} y1={rays.lower.a.y} x2={rays.lower.b.x} y2={rays.lower.b.y} stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "6 4"} opacity={0.75} strokeLinecap="round" style={{ pointerEvents: "none" }} /> : null}
          {rays.median ? <line x1={rays.median.a.x} y1={rays.median.a.y} x2={rays.median.b.x} y2={rays.median.b.y} {...hitProps} /> : null}
          {rays.upper ? <line x1={rays.upper.a.x} y1={rays.upper.a.y} x2={rays.upper.b.x} y2={rays.upper.b.y} {...hitProps} /> : null}
          {rays.lower ? <line x1={rays.lower.a.x} y1={rays.lower.a.y} x2={rays.lower.b.x} y2={rays.lower.b.y} {...hitProps} /> : null}
          {selected ? (
            <>
              {rays.median ? <Label x={clampNum(rays.median.a.x + 5, 4, W - 50)} y={clampNum(rays.median.a.y - 5, 12, H - 4)} text="Median" color={color} bg={pal.bg} size={9} /> : null}
              {rays.upper ? <Label x={clampNum(rays.upper.a.x + 5, 4, W - 40)} y={clampNum(rays.upper.a.y - 5, 12, H - 4)} text="Upper" color={color} bg={pal.bg} size={9} /> : null}
              {rays.lower ? <Label x={clampNum(rays.lower.a.x + 5, 4, W - 40)} y={clampNum(rays.lower.a.y - 5, 12, H - 4)} text="Lower" color={color} bg={pal.bg} size={9} /> : null}
            </>
          ) : null}
        </g>
      );
    }

    case "fib": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const fib = resolveFibSettings(d);
      const active = fib.levels.filter((l) => l.enabled).sort((a, b) => a.value - b.value);
      const xLeft = fib.extendLeft ? 0 : Math.max(0, Math.min(p0.x, p1.x));
      const xRight = fib.extendRight ? W - 4 : Math.min(W, Math.max(p0.x, p1.x));
      if (xRight - xLeft < 8) return null;
      const yFor = (ratio: number) => p0.y + (p1.y - p0.y) * fibLevelFraction(ratio, fib.reverse);
      const priceFor = (ratio: number) => fibLevelPrice(p0.price, p1.price, ratio, fib.reverse);
      const opacity = fib.backgroundOpacity / 100;
      let yMin = Math.min(p0.y, p1.y);
      let yMax = Math.max(p0.y, p1.y);
      for (const l of active) {
        const y = yFor(l.value);
        yMin = Math.min(yMin, y);
        yMax = Math.max(yMax, y);
      }
      const labelX = fib.labelsAcross === "left" ? xLeft + 4 : fib.labelsAcross === "center" ? (xLeft + xRight) / 2 : xRight - 4;
      const labelAnchor = fib.labelsAcross === "left" ? "start" : fib.labelsAcross === "center" ? "middle" : "end";
      const trendStroke = fib.singleColor ?? color;
      return (
        <g key={d.id}>
          {fib.background
            ? active.slice(1).map((level, i) => {
                const lower = active[i]!;
                const yA = yFor(lower.value);
                const yB = yFor(level.value);
                return (
                  <rect
                    key={`band-${level.value}`}
                    x={xLeft}
                    y={Math.min(yA, yB)}
                    width={xRight - xLeft}
                    height={Math.max(0, Math.abs(yB - yA))}
                    fill={withAlpha(fibLevelColor(level, fib), opacity)}
                    style={{ pointerEvents: "none" }}
                  />
                );
              })
            : null}
          {active.map((level) => {
            const y = yFor(level.value);
            if (y < -60 || y > H + 60) return null;
            const levelColor = fibLevelColor(level, fib);
            const label = formatFibLabel(level, priceFor(level.value), fib, fmtPrice);
            const labelY = y + (fib.labelsVertical === "top" ? -4 : fib.labelsVertical === "middle" ? fib.fontSize * 0.35 : fib.fontSize + 3);
            return (
              <g key={level.value}>
                <line
                  x1={xLeft}
                  y1={y}
                  x2={xRight}
                  y2={y}
                  stroke={levelColor}
                  strokeWidth={fib.levelsLineWidth}
                  strokeDasharray={dashArray(fib.levelsLineStyle)}
                  style={{ pointerEvents: "none" }}
                />
                {label ? (
                  <Label
                    x={labelX}
                    y={labelY}
                    text={label}
                    color={levelColor}
                    anchor={labelAnchor}
                    bg={pal.bg}
                    size={fib.fontSize}
                    weight={level.value === 0.618 || level.value === 0.5 || level.value === 1 ? 700 : 500}
                  />
                ) : null}
              </g>
            );
          })}
          {fib.trendLine ? (
            <line
              x1={p0.x}
              y1={p0.y}
              x2={p1.x}
              y2={p1.y}
              stroke={trendStroke}
              strokeWidth={fib.trendLineWidth}
              strokeDasharray={dashArray(fib.trendLineStyle)}
              style={{ pointerEvents: "none" }}
            />
          ) : null}
          {fib.trendLine || active.length > 0 ? <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...hitProps} /> : null}
          <rect x={xLeft} y={Math.max(0, yMin)} width={xRight - xLeft} height={Math.max(4, Math.min(H, yMax) - Math.max(0, yMin))} {...allHit} />
        </g>
      );
    }

    case "fibExt": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const ratios = FIB_EXTENSION_RATIOS;
      const xLeft = Math.max(0, Math.min(p0.x, p1.x));
      const xRight = W - 4;
      if (xRight - xLeft < 8) return null;
      const ys = ratios.map((r) => p0.y + (p1.y - p0.y) * r);
      const top = Math.max(0, Math.min(p0.y, p1.y, ...ys));
      const bottom = Math.min(H, Math.max(p0.y, p1.y, ...ys));
      return (
        <g key={d.id}>
          <rect x={xLeft} y={top} width={xRight - xLeft} height={Math.max(0, bottom - top)} fill={withAlpha(color, 0.055)} style={{ pointerEvents: "none" }} />
          {ratios.map((r, i) => {
            const y = ys[i]!;
            if (y < -30 || y > H + 30) return null;
            const levelPrice = p0.price + (p1.price - p0.price) * r;
            const strong = r === 0 || r === 1 || r === 0.618 || r === 0.5;
            return (
              <g key={r}>
                <line x1={xLeft} y1={y} x2={xRight} y2={y} stroke={color} strokeWidth={strong ? 1.3 : 0.9} opacity={strong ? 0.9 : 0.55} strokeDasharray={r === 0 || r === 1 ? "5 4" : undefined} style={{ pointerEvents: "none" }} />
                <Label x={xRight - 6} y={y - 3} text={`${r} (${fmtPrice(levelPrice)})`} color={color} anchor="end" bg={pal.bg} size={9.5} weight={strong ? 700 : 500} />
              </g>
            );
          })}
          <rect x={xLeft} y={Math.max(0, top)} width={xRight - xLeft} height={Math.max(4, Math.min(H, Math.max(bottom, p1.y, p0.y)) - Math.max(0, top) + 12)} {...allHit} />
        </g>
      );
    }

    case "fibChannel": {
      if (pts.length < 3) return null;
      const [p0, p1, p2] = pts as [PxPoint, PxPoint, PxPoint];
      const lines = fibChannelLines(p0, p1, p2);
      if (lines.length < 2) return null;
      const base = lines[0]!;
      const full = lines[lines.length - 1]!;
      const poly = `${base.a.x},${base.a.y} ${base.b.x},${base.b.y} ${full.b.x},${full.b.y} ${full.a.x},${full.a.y}`;
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, 0.055)} stroke="none" style={{ pointerEvents: "none" }} />
          {lines.map((line) => {
            const strong = line.ratio === 0 || line.ratio === 0.5 || line.ratio === 0.618 || line.ratio === 1;
            const priceAtStart = p0.price + (p2.price - p0.price) * line.ratio;
            const labelVisible = line.b.x > -30 && line.b.x < W + 30 && line.b.y > -10 && line.b.y < H + 10;
            return (
              <g key={line.ratio}>
                <line
                  x1={line.a.x}
                  y1={line.a.y}
                  x2={line.b.x}
                  y2={line.b.y}
                  stroke={color}
                  strokeWidth={strong ? sw * 0.9 : sw * 0.65}
                  opacity={strong ? 0.9 : 0.55}
                  strokeDasharray={line.ratio === 0 || line.ratio === 1 ? dash : undefined}
                  style={{ pointerEvents: "none" }}
                />
                {labelVisible ? (
                  <Label
                    x={clampNum(line.b.x, 40, W - 6)}
                    y={clampNum(line.b.y - 4, 12, H - 4)}
                    text={`${line.ratio} (${fmtPrice(priceAtStart)})`}
                    color={color}
                    anchor={line.b.x > W - 60 ? "end" : "start"}
                    bg={pal.bg}
                    size={9}
                    weight={strong ? 700 : 500}
                  />
                ) : null}
                <line x1={line.a.x} y1={line.a.y} x2={line.b.x} y2={line.b.y} {...hitProps} />
              </g>
            );
          })}
          <polygon points={poly} {...allHit} />
        </g>
      );
    }

    case "fibTimeZone": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const lines = fibTimeLines(p0.x, p1.x).filter((l) => l.x >= -1 && l.x <= W + 1);
      if (lines.length === 0) return null;
      return (
        <g key={d.id}>
          {lines.map((line) => {
            const x = clampNum(line.x, 1, W - 1);
            const strong = line.step === 1 || line.step === 3 || line.step === 8;
            return (
              <g key={line.step}>
                <line x1={x} y1={0} x2={x} y2={H} stroke={color} strokeWidth={strong ? 1.2 : 0.9} strokeDasharray={dash ?? "4 4"} opacity={strong ? 0.8 : 0.5} style={{ pointerEvents: "none" }} />
                <line x1={x} y1={0} x2={x} y2={H} {...hitProps} />
                <Label x={clampNum(x + 3, 3, W - 16)} y={14} text={String(line.step)} color={color} bg={pal.bg} size={9} weight={strong ? 700 : 500} />
              </g>
            );
          })}
        </g>
      );
    }

    case "text": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const text = d.text?.trim() || "Text note";
      const w = Math.max(36, text.length * 6.4 + 18);
      const hgt = 22;
      const x = Math.min(Math.max(2, p.x), Math.max(2, W - w - 4));
      const y = Math.min(Math.max(14, p.y - 10), Math.max(14, H - hgt - 2));
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={w} height={hgt} rx={5} fill={withAlpha(pal.surface2, 0.94)} stroke={withAlpha(color, 0.65)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={x + 9} y={y + 15} fill={color} fontSize={11.5} fontWeight={600} fontFamily="ui-sans-serif, system-ui, sans-serif" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
          <rect x={x} y={y} width={w} height={hgt} rx={5} {...allHit} />
        </g>
      );
    }

    case "callout": {
      if (pts.length < 2) return null;
      const anchor = pts[0]!;
      const pos = pts[1]!;
      const text = d.text?.trim() || "Callout";
      const w = Math.min(Math.max(44, W - 8), Math.max(44, text.length * 6.3 + 18));
      const hgt = 24;
      const bx = clampNum(pos.x - w / 2, 4, Math.max(4, W - w - 4));
      const by = clampNum(pos.y - hgt / 2, 4, Math.max(4, H - hgt - 4));
      const inside = anchor.x >= bx && anchor.x <= bx + w && anchor.y >= by && anchor.y <= by + hgt;
      const ex = clampNum(anchor.x, bx, bx + w);
      const ey = clampNum(anchor.y, by, by + hgt);
      const ang = Math.atan2(anchor.y - ey, anchor.x - ex);
      const head = 8 + sw;
      return (
        <g key={d.id}>
          {!inside ? (
            <>
              <line x1={ex} y1={ey} x2={anchor.x} y2={anchor.y} stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} />
              {[-1, 1].map((side) => {
                const a2 = ang + Math.PI + side * 0.42;
                return <line key={side} x1={anchor.x} y1={anchor.y} x2={anchor.x + Math.cos(a2) * head} y2={anchor.y + Math.sin(a2) * head} stroke={color} strokeWidth={sw} strokeLinecap="round" style={{ pointerEvents: "none" }} />;
              })}
              <circle cx={anchor.x} cy={anchor.y} r={2.6} fill={color} style={{ pointerEvents: "none" }} />
            </>
          ) : null}
          <rect x={bx} y={by} width={w} height={hgt} rx={6} fill={withAlpha(pal.surface2, 0.94)} stroke={withAlpha(color, 0.7)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={bx + w / 2} y={by + 16} textAnchor="middle" fill={color} fontSize={11.5} fontWeight={600} fontFamily="ui-sans-serif, system-ui, sans-serif" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
          <rect x={bx} y={by} width={w} height={hgt} rx={6} {...allHit} />
        </g>
      );
    }

    case "brush": {
      if (pts.length < 2) return null;
      const points = pts.map((p) => `${p.x},${p.y}`).join(" ");
      return (
        <g key={d.id}>
          <polyline points={points} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <polyline
            points={points}
            fill="none"
            stroke="transparent"
            strokeWidth={16}
            pointerEvents={hit ? "stroke" : "none"}
            onPointerDown={h}
            style={{ cursor: hit ? "pointer" : "crosshair" }}
          />
        </g>
      );
    }

    case "long":
    case "short": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const isLong = d.kind === "long";
      const rr = Math.max(0.1, ctx.rr || 1);
      const settings = resolvePositionSettings(d);
      const entry = p0.price;
      const stop = p1.price;
      const targetPrice = targetPriceFor(isLong, entry, stop, rr);
      const metrics = computePositionMetrics({
        isLong,
        entry,
        stop,
        target: targetPrice,
        settings,
        currentPrice: ctx.currentPrice,
        pipSize: ctx.pipSize,
      });
      let xMin = Math.min(p0.x, p1.x);
      let xMax = Math.max(p0.x, p1.x);
      if (xMax - xMin < 34) {
        xMin = Math.max(0, Math.min(xMin, p0.x - 12));
        xMax = Math.min(W, Math.max(xMax, p0.x + 64));
      }
      xMin = Math.max(0, xMin);
      xMax = Math.min(W, xMax);
      if (xMax - xMin < 6) return null;
      const up = settings.targetColor;
      const down = settings.stopColor;
      const textCol = settings.textColor;
      const yE = p0.y;
      const yS = p1.y;
      const yT = yE + ((targetPrice - entry) / (stop - entry || 1)) * (yS - yE);
      const topY = Math.min(yE, yT, yS);
      const bottomY = Math.max(yE, yT, yS);
      const cx = (xMin + xMax) / 2;
      const showLabels = selected || settings.alwaysShowStats;

      // SLK draws solid tinted reward / risk rectangles, a lines-coloured entry line and an
      // optional dashed trade arrow from the entry anchor towards the target corner.
      const children: ReactNode[] = [
        <rect key="tp" x={xMin} y={Math.min(yE, yT)} width={xMax - xMin} height={Math.abs(yT - yE)} fill={withAlpha(up, 0.2)} stroke={withAlpha(up, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />,
        <rect key="sl" x={xMin} y={Math.min(yE, yS)} width={xMax - xMin} height={Math.abs(yS - yE)} fill={withAlpha(down, 0.2)} stroke={withAlpha(down, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />,
      ];
      if (settings.showTradeArrow && Math.abs(yT - yE) > 18) {
        const ax = xMax;
        const ay = yT;
        const ang = Math.atan2(ay - yE, ax - p0.x);
        const head = 8;
        children.push(
          <g key="arrow" style={{ pointerEvents: "none" }}>
            <line x1={p0.x} y1={yE} x2={ax} y2={ay} stroke={withAlpha(up, 0.65)} strokeWidth={1} strokeDasharray="4 4" />
            <path d={`M${ax} ${ay} L${ax - Math.cos(ang - 0.45) * head} ${ay - Math.sin(ang - 0.45) * head} M${ax} ${ay} L${ax - Math.cos(ang + 0.45) * head} ${ay - Math.sin(ang + 0.45) * head}`} fill="none" stroke={withAlpha(up, 0.8)} strokeWidth={1.2} strokeLinecap="round" />
          </g>,
        );
      }
      children.push(
        <line key="entry" x1={xMin} y1={yE} x2={xMax} y2={yE} stroke={settings.linesColor} strokeWidth={settings.lineWidth} strokeDasharray={settings.lineStyle === "solid" ? undefined : settings.lineStyle === "dashed" ? "6 4" : "1.5 3"} style={{ pointerEvents: "none" }} />,
      );

      if (settings.showPriceLabels) {
        const tagH = 16;
        const fmtTag = (price: number) => price.toFixed(metrics.priceDigits);
        const tags: Array<{ y: number; text: string; bg: string }> = [
          { y: yS, text: fmtTag(stop), bg: down },
          { y: yT, text: fmtTag(targetPrice), bg: up },
          { y: yE, text: fmtTag(entry), bg: settings.linesColor },
        ];
        for (const tag of tags) {
          const w = tag.text.length * 6.4 + 10;
          const fitsRight = xMax + 2 + w <= W - 2;
          const x = fitsRight ? xMax + 2 : Math.max(2, xMin - w - 2);
          const y = clampNum(tag.y - tagH / 2, 1, Math.max(1, H - tagH - 1));
          children.push(
            <g key={`tag-${tag.text}-${tag.bg}`} style={{ pointerEvents: "none" }}>
              <rect x={x} y={y} width={w} height={tagH} rx={3} fill={tag.bg} />
              <text x={x + w / 2} y={y + 11.5} textAnchor="middle" fill="#ffffff" fontSize={10.5} fontWeight={600} fontFamily="ui-sans-serif, system-ui, sans-serif" style={{ userSelect: "none" }}>
                {tag.text}
              </text>
            </g>,
          );
        }
      }

      if (showLabels) {
        const size = settings.fontSize;
        const pillH = size + 9;
        const pill = (key: string, text: string, bg: string, edgeY: number, place: "above" | "below") => {
          if (!text) return null;
          const w = Math.max(48, text.length * size * 0.5 + 16);
          const x = clampNum(cx - w / 2, 2, Math.max(2, W - w - 2));
          const rawY = place === "above" ? edgeY - pillH - 6 : edgeY + 6;
          const y = clampNum(rawY, 2, Math.max(2, H - pillH - 2));
          return (
            <g key={key} style={{ pointerEvents: "none" }}>
              <rect x={x} y={y} width={w} height={pillH} rx={3} fill={bg} />
              <text x={x + w / 2} y={y + pillH / 2 + size * 0.36} textAnchor="middle" fill={textCol} fontSize={size} fontWeight={500} fontFamily="ui-sans-serif, system-ui, sans-serif" style={{ userSelect: "none" }}>
                {text}
              </text>
            </g>
          );
        };
        // Pills sit on the outer edge of the box, so a short's target label goes below the
        // profit zone (and its stop label above the loss zone) instead of covering the entry.
        children.push(pill("target-pill", formatPositionPill(metrics, settings, "target"), up, yT, yT < yE ? "above" : "below"));
        children.push(pill("stop-pill", formatPositionPill(metrics, settings, "stop"), down, yS, yS > yE ? "below" : "above"));

        const statLines = buildPositionStatLines(metrics, settings);
        if (statLines.length > 0) {
          const lineH = size + 3;
          const boxH = statLines.length * lineH + 9;
          const widest = Math.max(...statLines.map((line) => line.length));
          const boxW = Math.max(80, widest * size * 0.53 + 20);
          const bx = clampNum(cx - boxW / 2, 2, Math.max(2, W - boxW - 2));
          const by = clampNum(yE + 6, 2, Math.max(2, H - boxH - 2));
          const losing = metrics.openPnl !== null && metrics.openPnl < 0;
          children.push(
            <g key="stats" style={{ pointerEvents: "none" }}>
              <rect x={bx} y={by} width={boxW} height={boxH} rx={4} fill={losing ? down : up} />
              {statLines.map((line, i) => (
                <text key={i} x={bx + boxW / 2} y={by + 4 + size + i * lineH} textAnchor="middle" fill={textCol} fontSize={size} fontWeight={500} fontFamily="ui-sans-serif, system-ui, sans-serif" style={{ userSelect: "none" }}>
                  {line}
                </text>
              ))}
            </g>,
          );
        }
      }

      children.push(<rect key="hit" x={xMin} y={clampNum(topY, 0, H)} width={xMax - xMin} height={Math.max(8, clampNum(bottomY, 0, H) - clampNum(topY, 0, H))} {...allHit} />);
      return <g key={d.id}>{children}</g>;
    }

    case "measure": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const diff = p1.price - p0.price;
      const pct = p0.price !== 0 ? (diff / p0.price) * 100 : 0;
      const bars = ctx.barsBetween(p0.time, p1.time);
      const col = diff >= 0 ? pal.up : pal.down;
      const text = `${diff >= 0 ? "+" : "−"}${fmtPrice(Math.abs(diff))} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%) · ${bars} bar${bars === 1 ? "" : "s"}`;
      const mx = (p0.x + p1.x) / 2;
      const my = (p0.y + p1.y) / 2;
      const w = text.length * 6.1 + 16;
      const bx = Math.min(Math.max(4, mx - w / 2), Math.max(4, W - w - 4));
      const by = Math.min(Math.max(4, my - 24), Math.max(4, H - 24));
      return (
        <g key={d.id}>
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={col} strokeWidth={sw} strokeDasharray="3 3" style={{ pointerEvents: "none" }} />
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...hitProps} />
          <circle cx={p0.x} cy={p0.y} r={3} fill={col} style={{ pointerEvents: "none" }} />
          <circle cx={p1.x} cy={p1.y} r={3} fill={col} style={{ pointerEvents: "none" }} />
          <rect x={bx} y={by} width={w} height={19} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(col, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={bx + w / 2} y={by + 13} textAnchor="middle" fill={col} fontSize={10.5} fontWeight={700} fontFamily="ui-monospace, Consolas, monospace" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
        </g>
      );
    }

    case "dateRange": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const xL = clampNum(Math.min(p0.x, p1.x), 0, W);
      const xR = clampNum(Math.max(p0.x, p1.x), 0, W);
      const stats = dateRangeStats(p0.time, p1.time, ctx.barsBetween(p0.time, p1.time));
      const duration = stats.days >= 1 ? `${stats.days.toFixed(stats.days < 10 ? 1 : 0)}d` : stats.seconds >= 3600 ? `${(stats.seconds / 3600).toFixed(1)}h` : `${Math.round(stats.seconds / 60)}m`;
      const text = `${duration} · ${stats.bars} bar${stats.bars === 1 ? "" : "s"}`;
      const w = text.length * 6.1 + 16;
      const bx = clampNum((xL + xR) / 2 - w / 2, 4, Math.max(4, W - w - 4));
      const dateLabelY = Math.max(13, H - 6);
      const statsY = Math.max(4, H - 34);
      return (
        <g key={d.id}>
          <rect x={xL} y={0} width={Math.max(0, xR - xL)} height={H} fill={withAlpha(color, 0.06)} style={{ pointerEvents: "none" }} />
          <line x1={xL} y1={0} x2={xL} y2={H} stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "4 4"} opacity={0.75} style={{ pointerEvents: "none" }} />
          <line x1={xR} y1={0} x2={xR} y2={H} stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "4 4"} opacity={0.75} style={{ pointerEvents: "none" }} />
          <Label x={clampNum(xL + 4, 4, W - 80)} y={dateLabelY} text={shortDate(p0.time)} color={color} bg={pal.bg} size={9} />
          <Label x={clampNum(xR - 4, 80, W - 4)} y={dateLabelY} text={shortDate(p1.time)} color={color} anchor="end" bg={pal.bg} size={9} />
          <rect x={bx} y={statsY} width={w} height={19} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(color, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={bx + w / 2} y={statsY + 13} textAnchor="middle" fill={color} fontSize={10.5} fontWeight={700} fontFamily="ui-monospace, Consolas, monospace" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
          <rect x={xL} y={0} width={Math.max(4, xR - xL)} height={H} fill="transparent" pointerEvents={hit ? "all" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
        </g>
      );
    }

    case "priceRange": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const yT = clampNum(Math.min(p0.y, p1.y), 0, H);
      const yB = clampNum(Math.max(p0.y, p1.y), 0, H);
      const stats = priceRangeStats(p0.price, p1.price);
      const col = stats.diff >= 0 ? pal.up : pal.down;
      const pctText = stats.pct === null ? "" : ` (${stats.pct >= 0 ? "+" : ""}${stats.pct.toFixed(2)}%)`;
      const text = `${stats.diff >= 0 ? "+" : "−"}${fmtPrice(stats.absDiff)}${pctText}`;
      const w = text.length * 6.1 + 16;
      const by = clampNum((yT + yB) / 2 - 10, 4, Math.max(4, H - 24));
      return (
        <g key={d.id}>
          <rect x={0} y={yT} width={W} height={Math.max(0, yB - yT)} fill={withAlpha(col, 0.06)} style={{ pointerEvents: "none" }} />
          <line x1={0} y1={yT} x2={W} y2={yT} stroke={col} strokeWidth={sw} strokeDasharray={dash ?? "5 4"} opacity={0.8} style={{ pointerEvents: "none" }} />
          <line x1={0} y1={yB} x2={W} y2={yB} stroke={col} strokeWidth={sw} strokeDasharray={dash ?? "5 4"} opacity={0.8} style={{ pointerEvents: "none" }} />
          <Label x={W - 6} y={clampNum(yT - 4, 11, H - 4)} text={fmtPrice(p0.price)} color={col} anchor="end" bg={pal.bg} size={9.5} />
          <Label x={W - 6} y={clampNum(yB + 11, 11, H - 4)} text={fmtPrice(p1.price)} color={col} anchor="end" bg={pal.bg} size={9.5} />
          <rect x={6} y={by} width={w} height={19} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(col, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={6 + w / 2} y={by + 13} textAnchor="middle" fill={col} fontSize={10.5} fontWeight={700} fontFamily="ui-monospace, Consolas, monospace" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
          <rect x={0} y={yT} width={W} height={Math.max(4, yB - yT)} fill="transparent" pointerEvents={hit ? "all" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
        </g>
      );
    }

    case "abcd": {
      if (pts.length < 2) return null;
      const polyPts = pts.slice(0, 4);
      const letters = ["A", "B", "C", "D"];
      const poly = polyPts.map((p) => `${p.x},${p.y}`).join(" ");
      const ratios = abcdRatios(polyPts.map((p) => p.price));
      const nodes: ReactNode[] = [
        <polyline key="line" points={poly} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: "none" }} />,
        <polyline
          key="hit"
          points={poly}
          fill="none"
          stroke="transparent"
          strokeWidth={16}
          pointerEvents={hit ? "stroke" : "none"}
          onPointerDown={h}
          style={{ cursor: hit ? "pointer" : "crosshair" }}
        />,
      ];
      polyPts.forEach((p, i) => {
        nodes.push(
          <g key={`v-${i}`}>
            <circle cx={p.x} cy={p.y} r={3.6} fill={pal.bg} stroke={color} strokeWidth={1.5} style={{ pointerEvents: "none" }} />
            <Label x={clampNum(p.x + 6, 4, W - 16)} y={clampNum(p.y - 6, 12, H - 4)} text={letters[i]!} color={color} bg={pal.bg} size={10.5} weight={700} />
          </g>,
        );
      });
      if (polyPts.length >= 3 && ratios.bcRetracementPct !== null) {
        const b = polyPts[1]!;
        const c = polyPts[2]!;
        const mx = clampNum((b.x + c.x) / 2 + 6, 4, Math.max(4, W - 110));
        const my = clampNum((b.y + c.y) / 2 - 4, 12, H - 4);
        nodes.push(<Label key="bc" x={mx} y={my} text={`BC ${ratios.bcRetracementPct.toFixed(1)}% of AB`} color={color} bg={pal.bg} size={9.5} weight={600} />);
      }
      if (polyPts.length >= 4 && ratios.cdExtensionPct !== null) {
        const c = polyPts[2]!;
        const dP = polyPts[3]!;
        const mx = clampNum((c.x + dP.x) / 2 + 6, 4, Math.max(4, W - 120));
        const my = clampNum((c.y + dP.y) / 2 - 4, 12, H - 4);
        nodes.push(<Label key="cd" x={mx} y={my} text={`CD ${ratios.cdExtensionPct.toFixed(1)}% of AB`} color={color} bg={pal.bg} size={9.5} weight={600} />);
      }
      return <g key={d.id}>{nodes}</g>;
    }

    case "infoLine": {
      if (pts.length < 2) return null;
      const [p0, p1] = pts as [PxPoint, PxPoint];
      const diff = p1.price - p0.price;
      const pct = p0.price !== 0 ? (diff / p0.price) * 100 : 0;
      const bars = ctx.barsBetween(p0.time, p1.time);
      const secs = Math.abs(p1.time - p0.time);
      const dur = secs >= 86400 ? `${(secs / 86400).toFixed(secs >= 864000 ? 0 : 1)}d` : secs >= 3600 ? `${(secs / 3600).toFixed(1)}h` : `${Math.round(secs / 60)}m`;
      const col = diff >= 0 ? pal.up : pal.down;
      const text = `${diff >= 0 ? "+" : "−"}${fmtPrice(Math.abs(diff))} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%) · ${bars} bars · ${dur}`;
      const w = text.length * 6.1 + 16;
      const bx = clampNum((p0.x + p1.x) / 2 - w / 2, 4, Math.max(4, W - w - 4));
      const by = clampNum((p0.y + p1.y) / 2 - 24, 4, Math.max(4, H - 24));
      return (
        <g key={d.id}>
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...hitProps} />
          <circle cx={p0.x} cy={p0.y} r={2.8} fill={color} style={{ pointerEvents: "none" }} />
          <circle cx={p1.x} cy={p1.y} r={2.8} fill={col} style={{ pointerEvents: "none" }} />
          <rect x={bx} y={by} width={w} height={19} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(color, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={bx + w / 2} y={by + 13} textAnchor="middle" fill={color} fontSize={10.5} fontWeight={700} fontFamily="ui-monospace, Consolas, monospace" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
        </g>
      );
    }

    case "trendAngle": {
      if (pts.length < 2) return null;
      const [p0, p1] = pts as [PxPoint, PxPoint];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy);
      if (len < 2) return null;
      const screenAngle = Math.atan2(dy, dx);
      const baseAngle = dx >= 0 ? 0 : Math.PI;
      let delta = screenAngle - baseAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const r = Math.min(34, Math.max(16, len * 0.4));
      const startPt = { x: p0.x + Math.cos(baseAngle) * r, y: p0.y + Math.sin(baseAngle) * r };
      const endPt = { x: p0.x + Math.cos(screenAngle) * r, y: p0.y + Math.sin(screenAngle) * r };
      // Measure relative to the horizontal axis: up-right and up-left both read as positive.
      const labelDeg = (Math.atan2(-dy, Math.abs(dx)) * 180) / Math.PI;
      const midAngle = baseAngle + delta / 2;
      const lx = clampNum(p0.x + Math.cos(midAngle) * (r + 16), 14, W - 14);
      const ly = clampNum(p0.y + Math.sin(midAngle) * (r + 16), 12, H - 4);
      return (
        <g key={d.id}>
          <line x1={p0.x} y1={p0.y} x2={p0.x + Math.cos(baseAngle) * r * 1.35} y2={p0.y + Math.sin(baseAngle) * r * 1.35} stroke={withAlpha(color, 0.55)} strokeWidth={1} strokeDasharray="3 3" style={{ pointerEvents: "none" }} />
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...hitProps} />
          <path d={`M ${startPt.x} ${startPt.y} A ${r} ${r} 0 0 ${delta > 0 ? 1 : 0} ${endPt.x} ${endPt.y}`} fill="none" stroke={withAlpha(color, 0.85)} strokeWidth={1.1} style={{ pointerEvents: "none" }} />
          <Label x={lx} y={ly} text={`${labelDeg.toFixed(1)}°`} color={color} bg={pal.bg} anchor="middle" size={9.5} weight={700} />
        </g>
      );
    }

    case "horizontalRay": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      return (
        <g key={d.id}>
          <line x1={p.x} y1={p.y} x2={W} y2={p.y} stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <line x1={p.x} y1={p.y} x2={W} y2={p.y} {...hitProps} />
          <circle cx={p.x} cy={p.y} r={2.6} fill={color} style={{ pointerEvents: "none" }} />
          <Label x={W - 6} y={clampNum(p.y - 5, 11, H - 4)} text={`${fmtPrice(p.price)}${d.text ? ` · ${d.text}` : ""}`} color={color} anchor="end" bg={pal.bg} />
        </g>
      );
    }

    case "crossLine": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      return (
        <g key={d.id}>
          <line x1={0} y1={p.y} x2={W} y2={p.y} stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "5 4"} opacity={0.8} style={{ pointerEvents: "none" }} />
          <line x1={p.x} y1={0} x2={p.x} y2={H} stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "5 4"} opacity={0.8} style={{ pointerEvents: "none" }} />
          <line x1={0} y1={p.y} x2={W} y2={p.y} {...hitProps} />
          <line x1={p.x} y1={0} x2={p.x} y2={H} {...hitProps} />
          <circle cx={p.x} cy={p.y} r={3} fill={color} style={{ pointerEvents: "none" }} />
          <Label x={W - 6} y={clampNum(p.y - 5, 11, H - 4)} text={fmtPrice(p.price)} color={color} anchor="end" bg={pal.bg} size={9.5} />
        </g>
      );
    }

    case "regressionTrend": {
      if (pts.length < 2) return null;
      const [p0, p1] = pts as [PxPoint, PxPoint];
      const fallback = (
        <g key={d.id}>
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...hitProps} />
        </g>
      );
      const all = ctx.allCandles ?? [];
      const toX = ctx.toX;
      const toY = ctx.toY;
      if (!all.length || !toX || !toY) return fallback;
      const tMin = Math.min(p0.time, p1.time);
      const tMax = Math.max(p0.time, p1.time);
      const bars = all.filter((c) => c.time >= tMin && c.time <= tMax);
      if (bars.length < 2) return fallback;
      const fit = linearRegression(bars.map((c) => c.close));
      if (!fit) return fallback;
      const midPts: Array<{ x: number; y: number }> = [];
      const upPts: Array<{ x: number; y: number }> = [];
      const lowPts: Array<{ x: number; y: number }> = [];
      bars.forEach((c, i) => {
        const x = toX(c.time);
        if (x === null) return;
        const mid = fit.intercept + fit.slope * i;
        const yM = toY(mid);
        const yU = toY(mid + 2 * fit.stdDev);
        const yL = toY(mid - 2 * fit.stdDev);
        if (yM === null || yU === null || yL === null) return;
        midPts.push({ x, y: yM });
        upPts.push({ x, y: yU });
        lowPts.push({ x, y: yL });
      });
      if (midPts.length < 2) return fallback;
      const band = [...upPts, ...lowPts.slice().reverse()].map((p) => `${p.x},${p.y}`).join(" ");
      const upLine = upPts.map((p) => `${p.x},${p.y}`).join(" ");
      const lowLine = lowPts.map((p) => `${p.x},${p.y}`).join(" ");
      const midLine = midPts.map((p) => `${p.x},${p.y}`).join(" ");
      return (
        <g key={d.id}>
          <polygon points={band} fill={withAlpha(color, 0.08)} stroke="none" style={{ pointerEvents: "none" }} />
          <polyline points={upLine} fill="none" stroke={withAlpha(color, 0.7)} strokeWidth={sw * 0.8} strokeDasharray={dash ?? "5 4"} style={{ pointerEvents: "none" }} />
          <polyline points={lowLine} fill="none" stroke={withAlpha(color, 0.7)} strokeWidth={sw * 0.8} strokeDasharray={dash ?? "5 4"} style={{ pointerEvents: "none" }} />
          <polyline points={midLine} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <polygon points={band} {...allHit} />
          {selected ? <Label x={clampNum(midPts[midPts.length - 1]!.x, 4, W - 40)} y={clampNum(midPts[midPts.length - 1]!.y - 6, 11, H - 4)} text={`±2σ ${fmtPrice(fit.stdDev)}`} color={color} bg={pal.bg} size={9} /> : null}
        </g>
      );
    }

    case "flatTopBottom": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      if (pts.length < 3) return baseLine(p0.x, p0.y, p1.x, p1.y) ? <g key={d.id}>{baseLine(p0.x, p0.y, p1.x, p1.y)}<line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...hitProps} /></g> : null;
      const p2 = pts[2]!;
      const xa = Math.max(0, Math.min(p0.x, p1.x));
      const xb = W;
      const dx = p1.x - p0.x;
      const slope = Math.abs(dx) > 1e-6 ? (p1.y - p0.y) / dx : 0;
      const yAt = (x: number) => p0.y + slope * (x - p0.x);
      const flatY = p2.y;
      const poly = `${xa},${yAt(xa)} ${xb},${yAt(xb)} ${xb},${flatY} ${xa},${flatY}`;
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, 0.07)} stroke="none" style={{ pointerEvents: "none" }} />
          {baseLine(xa, yAt(xa), xb, yAt(xb))}
          {baseLine(xa, flatY, xb, flatY)}
          <polygon points={poly} {...allHit} />
        </g>
      );
    }

    case "disjointChannel": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      if (pts.length < 3) return baseLine(p0.x, p0.y, p1.x, p1.y) ? <g key={d.id}>{baseLine(p0.x, p0.y, p1.x, p1.y)}<line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...hitProps} /></g> : null;
      const p2 = pts[2]!;
      const p3 = { x: p2.x + (p1.x - p0.x), y: p2.y + (p1.y - p0.y) };
      const poly = `${p0.x},${p0.y} ${p1.x},${p1.y} ${p3.x},${p3.y} ${p2.x},${p2.y}`;
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, 0.07)} stroke="none" style={{ pointerEvents: "none" }} />
          {baseLine(p0.x, p0.y, p1.x, p1.y)}
          {baseLine(p2.x, p2.y, p3.x, p3.y, { strokeDasharray: dash ?? "5 4" })}
          <polygon points={poly} {...allHit} />
        </g>
      );
    }

    case "gannBox": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const x0 = Math.min(p0.x, p1.x);
      const x1 = Math.max(p0.x, p1.x);
      const y0 = Math.min(p0.y, p1.y);
      const y1 = Math.max(p0.y, p1.y);
      const bw = x1 - x0;
      const bh = y1 - y0;
      if (bw < 4 || bh < 4) return null;
      const strong = (r: number) => r === 0 || r === 0.25 || r === 0.5 || r === 0.75 || r === 1;
      return (
        <g key={d.id}>
          <rect x={x0} y={y0} width={bw} height={bh} fill={withAlpha(color, 0.03)} stroke={withAlpha(color, 0.85)} strokeWidth={sw} style={{ pointerEvents: "none" }} />
          {GANN_BOX_RATIOS.map((r) => {
            if (r === 0 || r === 1) return null;
            const major = strong(r);
            return (
              <g key={r}>
                <line x1={x0} y1={y0 + bh * r} x2={x1} y2={y0 + bh * r} stroke={withAlpha(color, major ? 0.7 : 0.35)} strokeWidth={major ? 1 : 0.7} style={{ pointerEvents: "none" }} />
                <line x1={x0 + bw * r} y1={y0} x2={x0 + bw * r} y2={y1} stroke={withAlpha(color, major ? 0.7 : 0.35)} strokeWidth={major ? 1 : 0.7} style={{ pointerEvents: "none" }} />
              </g>
            );
          })}
          <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={withAlpha(color, 0.75)} strokeWidth={1} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />
          <line x1={x0} y1={y1} x2={x1} y2={y0} stroke={withAlpha(color, 0.75)} strokeWidth={1} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />
          <rect x={x0} y={y0} width={bw} height={bh} {...allHit} />
        </g>
      );
    }

    case "gannFan": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const rays = gannFanRays(p0, p1, W, H);
      if (rays.length === 0) return <g key={d.id}>{baseLine(p0.x, p0.y, p1.x, p1.y)}</g>;
      const anchorLen = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
      return (
        <g key={d.id}>
          {rays.map((ray) => {
            const t = 0.72;
            const lx = ray.a.x + (ray.b.x - ray.a.x) * t;
            const ly = ray.a.y + (ray.b.y - ray.a.y) * t;
            const inView = lx > 6 && lx < W - 6 && ly > 10 && ly < H - 4;
            const oneToOne = Math.abs(ray.multiplier - 1) < 1e-9;
            return (
              <g key={ray.label}>
                <line x1={ray.a.x} y1={ray.a.y} x2={ray.b.x} y2={ray.b.y} stroke={withAlpha(color, oneToOne ? 0.95 : 0.6)} strokeWidth={oneToOne ? sw : sw * 0.75} strokeLinecap="round" style={{ pointerEvents: "none" }} />
                <line x1={ray.a.x} y1={ray.a.y} x2={ray.b.x} y2={ray.b.y} {...hitProps} />
                {inView ? <Label x={lx} y={ly} text={ray.label} color={color} bg={pal.bg} anchor="middle" size={8.5} weight={oneToOne ? 700 : 500} /> : null}
              </g>
            );
          })}
          <circle cx={p0.x} cy={p0.y} r={Math.min(6, anchorLen * 0.02 + 2.4)} fill={color} style={{ pointerEvents: "none" }} />
        </g>
      );
    }

    case "xabcd": {
      if (pts.length < 2) return null;
      const polyPts = pts.slice(0, 5);
      const labels = ["X", "A", "B", "C", "D"];
      const poly = polyPts.map((p) => `${p.x},${p.y}`).join(" ");
      const nodes: ReactNode[] = [
        <polyline key="line" points={poly} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: "none" }} />,
        <polyline key="hit" points={poly} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />,
      ];
      polyPts.forEach((p, i) => {
        nodes.push(
          <g key={`v-${i}`}>
            <circle cx={p.x} cy={p.y} r={3.4} fill={pal.bg} stroke={color} strokeWidth={1.4} style={{ pointerEvents: "none" }} />
            <Label x={clampNum(p.x + 6, 4, W - 16)} y={clampNum(p.y - 6, 12, H - 4)} text={labels[i]!} color={color} bg={pal.bg} size={10} weight={700} />
          </g>,
        );
      });
      const leg = (a: number, b: number) => Math.abs(b - a);
      if (polyPts.length >= 3) {
        const xa = leg(polyPts[0]!.price, polyPts[1]!.price);
        const ab = leg(polyPts[1]!.price, polyPts[2]!.price);
        if (xa > 0) {
          nodes.push(
            <Label key="ab" x={clampNum((polyPts[1]!.x + polyPts[2]!.x) / 2 + 5, 4, Math.max(4, W - 110))} y={clampNum((polyPts[1]!.y + polyPts[2]!.y) / 2 - 4, 12, H - 4)} text={`B ${((ab / xa) * 100).toFixed(1)}% XA`} color={color} bg={pal.bg} size={9} weight={600} />,
          );
        }
      }
      if (polyPts.length >= 4) {
        const ab = leg(polyPts[1]!.price, polyPts[2]!.price);
        const bc = leg(polyPts[2]!.price, polyPts[3]!.price);
        if (ab > 0) {
          nodes.push(
            <Label key="bc" x={clampNum((polyPts[2]!.x + polyPts[3]!.x) / 2 + 5, 4, Math.max(4, W - 110))} y={clampNum((polyPts[2]!.y + polyPts[3]!.y) / 2 - 4, 12, H - 4)} text={`C ${((bc / ab) * 100).toFixed(1)}% AB`} color={color} bg={pal.bg} size={9} weight={600} />,
          );
        }
      }
      if (polyPts.length >= 5) {
        const bc = leg(polyPts[2]!.price, polyPts[3]!.price);
        const cd = leg(polyPts[3]!.price, polyPts[4]!.price);
        if (bc > 0) {
          nodes.push(
            <Label key="cd" x={clampNum((polyPts[3]!.x + polyPts[4]!.x) / 2 + 5, 4, Math.max(4, W - 120))} y={clampNum((polyPts[3]!.y + polyPts[4]!.y) / 2 - 4, 12, H - 4)} text={`D ${((cd / bc) * 100).toFixed(1)}% BC`} color={color} bg={pal.bg} size={9} weight={600} />,
          );
        }
      }
      return <g key={d.id}>{nodes}</g>;
    }

    case "headShoulders": {
      if (pts.length < 2) return null;
      const polyPts = pts.slice(0, 5);
      const poly = polyPts.map((p) => `${p.x},${p.y}`).join(" ");
      const nodes: ReactNode[] = [
        <polyline key="line" points={poly} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" style={{ pointerEvents: "none" }} />,
        <polyline key="hit" points={poly} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />,
      ];
      if (polyPts.length >= 4) {
        nodes.push(
          <line key="neck" x1={polyPts[1]!.x} y1={polyPts[1]!.y} x2={W} y2={polyPts[1]!.y + ((polyPts[3]!.y - polyPts[1]!.y) * (W - polyPts[1]!.x)) / Math.max(1, polyPts[3]!.x - polyPts[1]!.x)} stroke={withAlpha(color, 0.7)} strokeWidth={1} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />,
        );
      }
      const peakLabels = ["LS", "H", "RS"];
      [0, 2, 4].forEach((idx, k) => {
        const p = polyPts[idx];
        if (!p) return;
        nodes.push(
          <g key={`p-${idx}`}>
            <circle cx={p.x} cy={p.y} r={3.2} fill={pal.bg} stroke={color} strokeWidth={1.4} style={{ pointerEvents: "none" }} />
            <Label x={clampNum(p.x, 10, W - 10)} y={clampNum(p.y - 8, 12, H - 4)} text={peakLabels[k]!} color={color} bg={pal.bg} anchor="middle" size={9.5} weight={700} />
          </g>,
        );
      });
      return <g key={d.id}>{nodes}</g>;
    }

    case "trianglePattern": {
      if (pts.length < 2) return null;
      const polyPts = pts.slice(0, 5);
      const polyLabels = ["A", "B", "C", "D", "E"];
      const upper = [polyPts[0], polyPts[2], polyPts[4]].filter((p): p is PxPoint => Boolean(p));
      const lower = [polyPts[1], polyPts[3], polyPts[4]].filter((p): p is PxPoint => Boolean(p));
      const nodes: ReactNode[] = [];
      const upperPts = upper.map((p) => `${p.x},${p.y}`).join(" ");
      const lowerPts = lower.map((p) => `${p.x},${p.y}`).join(" ");
      if (polyPts.length >= 5) {
        const poly = [polyPts[0]!, polyPts[2]!, polyPts[4]!, polyPts[3]!, polyPts[1]!].map((p) => `${p.x},${p.y}`).join(" ");
        nodes.push(<polygon key="fill" points={poly} fill={withAlpha(color, 0.07)} stroke="none" style={{ pointerEvents: "none" }} />);
      }
      if (upper.length >= 2) nodes.push(<polyline key="up" points={upperPts} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" style={{ pointerEvents: "none" }} />);
      if (lower.length >= 2) nodes.push(<polyline key="low" points={lowerPts} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" style={{ pointerEvents: "none" }} />);
      nodes.push(<polyline key="hit" points={polyPts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />);
      polyPts.forEach((p, i) => {
        nodes.push(
          <g key={`v-${i}`}>
            <circle cx={p.x} cy={p.y} r={3} fill={pal.bg} stroke={color} strokeWidth={1.3} style={{ pointerEvents: "none" }} />
            <Label x={clampNum(p.x + 5, 4, W - 14)} y={clampNum(p.y - 5, 12, H - 4)} text={polyLabels[i]!} color={color} bg={pal.bg} size={9} />
          </g>,
        );
      });
      return <g key={d.id}>{nodes}</g>;
    }

    case "threeDrives": {
      if (pts.length < 2) return null;
      const polyPts = pts.slice(0, 5);
      const poly = polyPts.map((p) => `${p.x},${p.y}`).join(" ");
      const numbers = ["1", "2", "3"];
      const nodes: ReactNode[] = [
        <polyline key="line" points={poly} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: "none" }} />,
        <polyline key="hit" points={poly} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />,
      ];
      [0, 2, 4].forEach((idx, k) => {
        const p = polyPts[idx];
        if (!p) return;
        nodes.push(
          <g key={`d-${idx}`}>
            <circle cx={p.x} cy={p.y} r={7} fill={withAlpha(color, 0.14)} stroke={color} strokeWidth={1.2} style={{ pointerEvents: "none" }} />
            <Label x={clampNum(p.x, 10, W - 10)} y={clampNum(p.y + 3, 12, H - 4)} text={numbers[k]!} color={color} bg={pal.bg} anchor="middle" size={8.5} weight={700} />
          </g>,
        );
      });
      return <g key={d.id}>{nodes}</g>;
    }

    case "elliottImpulse":
    case "elliottCorrection": {
      if (pts.length < 2) return null;
      const polyPts = pts.slice(0, d.kind === "elliottImpulse" ? 6 : 4);
      const poly = polyPts.map((p) => `${p.x},${p.y}`).join(" ");
      const labels = d.kind === "elliottImpulse" ? ["0", "1", "2", "3", "4", "5"] : ["", "A", "B", "C"];
      const nodes: ReactNode[] = [
        <polyline key="line" points={poly} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: "none" }} />,
        <polyline key="hit" points={poly} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />,
      ];
      polyPts.forEach((p, i) => {
        nodes.push(
          <g key={`v-${i}`}>
            <circle cx={p.x} cy={p.y} r={3} fill={pal.bg} stroke={color} strokeWidth={1.3} style={{ pointerEvents: "none" }} />
            {labels[i] ? <Label x={clampNum(p.x + 5, 4, W - 16)} y={clampNum(p.y - 6, 12, H - 4)} text={labels[i]!} color={color} bg={pal.bg} size={9.5} weight={700} /> : null}
          </g>,
        );
      });
      return <g key={d.id}>{nodes}</g>;
    }

    case "anchoredVwap": {
      if (pts.length < 1) return null;
      const base = pts[0]!;
      const all = ctx.allCandles ?? [];
      const toX = ctx.toX;
      const toY = ctx.toY;
      if (!all.length || !toX || !toY) return null;
      const series = anchoredVwapSeries(all, base.time);
      if (series.length === 0) {
        return (
          <g key={d.id}>
            <circle cx={base.x} cy={base.y} r={3} fill={color} style={{ pointerEvents: "none" }} />
            <Label x={clampNum(base.x + 6, 4, W - 140)} y={clampNum(base.y - 6, 12, H - 4)} text="Anchored VWAP · no volume data" color={pal.muted} bg={pal.bg} size={9} />
          </g>
        );
      }
      const linePts: Array<{ x: number; y: number }> = [];
      for (const pt of series) {
        const x = toX(pt.time);
        const y = toY(pt.value);
        if (x === null || y === null) continue;
        linePts.push({ x, y });
      }
      if (linePts.length === 0) return null;
      const points = linePts.map((p) => `${p.x},${p.y}`).join(" ");
      const last = linePts[linePts.length - 1]!;
      const lastValue = series[series.length - 1]!.value;
      return (
        <g key={d.id}>
          <line x1={base.x} y1={0} x2={base.x} y2={H} stroke={withAlpha(color, 0.4)} strokeWidth={1} strokeDasharray="3 3" style={{ pointerEvents: "none" }} />
          <polyline points={points} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: "none" }} />
          <polyline points={points} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
          <circle cx={clampNum(last.x, 0, W)} cy={clampNum(last.y, 0, H)} r={3} fill={color} style={{ pointerEvents: "none" }} />
          <Label x={clampNum(last.x - 6, 60, W - 4)} y={clampNum(last.y - 7, 12, H - 4)} text={`VWAP ${fmtPrice(lastValue)}`} color={color} bg={pal.bg} anchor="end" size={9} weight={700} />
        </g>
      );
    }

    case "fixedRangeVolumeProfile": {
      if (pts.length < 2) return null;
      const [p0, p1] = pts as [PxPoint, PxPoint];
      const toY = ctx.toY;
      const all = ctx.allCandles ?? [];
      const xL = clampNum(Math.min(p0.x, p1.x), 0, W);
      const xR = clampNum(Math.max(p0.x, p1.x), 0, W);
      const yT = clampNum(Math.min(p0.y, p1.y), 0, H);
      const yB = clampNum(Math.max(p0.y, p1.y), 0, H);
      const bw = xR - xL;
      const bh = yB - yT;
      if (bw < 8 || bh < 8) return null;
      const hitRect = (
        <rect key="hit" x={xL} y={yT} width={bw} height={bh} fill="transparent" stroke="transparent" strokeWidth={10} pointerEvents={hit ? "all" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
      );
      if (!toY || !all.length) {
        return (
          <g key={d.id}>
            <rect x={xL} y={yT} width={bw} height={bh} fill={withAlpha(color, 0.04)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
            {hitRect}
          </g>
        );
      }
      const tMin = Math.min(p0.time, p1.time);
      const tMax = Math.max(p0.time, p1.time);
      const bars = all.filter((c) => c.time >= tMin && c.time <= tMax);
      const profile = computeVolumeProfile(bars, { rows: 24, valueAreaPct: 70 });
      const nodes: ReactNode[] = [
        <rect key="box" x={xL} y={yT} width={bw} height={bh} fill={withAlpha(color, 0.03)} stroke={withAlpha(color, 0.45)} strokeWidth={1} strokeDasharray={dash ?? "4 3"} style={{ pointerEvents: "none" }} />,
      ];
      if (!profile.hasVolume) {
        nodes.push(<Label key="novol" x={xL + 6} y={yT + 14} text="Volume Profile · no volume data" color={pal.muted} bg={pal.bg} size={9} />);
      } else {
        const priceLow = Math.min(p0.price, p1.price);
        const priceHigh = Math.max(p0.price, p1.price);
        profile.rows.forEach((row) => {
          if (row.mid < priceLow || row.mid > priceHigh || profile.maxVolume <= 0) return;
          const yHi = toY(row.priceHigh);
          const yLo = toY(row.priceLow);
          if (yHi === null || yLo === null) return;
          const y = Math.min(yHi, yLo);
          const hgt = Math.max(1, Math.abs(yLo - yHi) - 0.5);
          if (y + hgt < yT || y > yB) return;
          const barW = Math.max(1, (row.volume / profile.maxVolume) * (bw - 4));
          const fill = row.isPoc ? withAlpha(color, 0.6) : row.inValueArea ? withAlpha(color, 0.32) : withAlpha(pal.muted, 0.18);
          nodes.push(<rect key={`r-${row.mid}`} x={xL + 1} y={clampNum(y, yT, yB)} width={barW} height={Math.min(hgt, bh)} fill={fill} style={{ pointerEvents: "none" }} />);
        });
        const pocY = profile.poc !== null ? toY(profile.poc) : null;
        const addLevel = (price: number | null, levelColor: string, text: string, key: string, hideLabelNearPoc = false) => {
          if (price === null || price < priceLow || price > priceHigh) return;
          const y = toY(price);
          if (y === null || y < yT || y > yB) return;
          nodes.push(<line key={`l-${key}`} x1={xL} y1={y} x2={xR} y2={y} stroke={levelColor} strokeWidth={1} strokeDasharray={key === "poc" ? undefined : "4 3"} style={{ pointerEvents: "none" }} />);
          if (hideLabelNearPoc && pocY !== null && Math.abs(y - pocY) < 14) return;
          nodes.push(<Label key={`t-${key}`} x={xR - 4} y={clampNum(y - 3, yT + 10, yB - 2)} text={text} color={levelColor} bg={pal.bg} anchor="end" size={8.5} weight={700} />);
        };
        addLevel(profile.vah, pal.warn, `VAH ${fmtPrice(profile.vah)}`, "vah", true);
        addLevel(profile.val, pal.warn, `VAL ${fmtPrice(profile.val)}`, "val", true);
        addLevel(profile.poc, color, `POC ${fmtPrice(profile.poc)}`, "poc");
        nodes.push(<Label key="title" x={xL + 6} y={yT + 13} text={`VP · ${profile.bars} bars`} color={color} bg={pal.bg} size={9} />);
      }
      nodes.push(hitRect);
      return <g key={d.id}>{nodes}</g>;
    }

    case "anchoredVolumeProfile": {
      if (pts.length < 1) return null;
      const base = pts[0]!;
      const all = ctx.allCandles ?? [];
      const toX = ctx.toX;
      const toY = ctx.toY;
      if (!all.length || !toX || !toY) return null;
      const bars = all.filter((c) => c.time >= base.time);
      if (bars.length < 2) return null;
      const lastBar = bars[bars.length - 1]!;
      const xR = clampNum(toX(lastBar.time) ?? W - 4, 0, W);
      const xL = clampNum(base.x, 0, W);
      const histW = Math.min(Math.max(28, xR - xL), 190);
      if (xR - xL < 10) return null;
      const profile = computeVolumeProfile(bars, { rows: 24, valueAreaPct: 70 });
      const nodes: ReactNode[] = [];
      if (!profile.hasVolume) {
        const y = clampNum(base.y, 14, H - 6);
        nodes.push(<Label key="novol" x={clampNum(xL + 6, 4, W - 130)} y={y} text="Volume Profile · no volume data" color={pal.muted} bg={pal.bg} size={9} />);
      } else {
        const yTop = toY(profile.priceHigh);
        const yBot = toY(profile.priceLow);
        if (yTop === null || yBot === null) return null;
        const boxTop = clampNum(Math.min(yTop, yBot), 0, H);
        profile.rows.forEach((row) => {
          if (row.volume <= 0 || profile.maxVolume <= 0) return;
          const yHi = toY(row.priceHigh);
          const yLo = toY(row.priceLow);
          if (yHi === null || yLo === null) return;
          const y = Math.min(yHi, yLo);
          const hgt = Math.max(1, Math.abs(yLo - yHi) - 0.5);
          const barW = Math.max(1, (row.volume / profile.maxVolume) * histW);
          const fill = row.isPoc ? withAlpha(color, 0.6) : row.inValueArea ? withAlpha(color, 0.32) : withAlpha(pal.muted, 0.18);
          nodes.push(<rect key={`r-${row.mid}`} x={xR - barW} y={y} width={barW} height={hgt} fill={fill} style={{ pointerEvents: "none" }} />);
        });
        const pocY = profile.poc !== null ? toY(profile.poc) : null;
        const addLevel = (price: number | null, levelColor: string, text: string, key: string, hideLabelNearPoc = false) => {
          if (price === null) return;
          const y = toY(price);
          if (y === null || y < -4 || y > H + 4) return;
          nodes.push(<line key={`l-${key}`} x1={xR - histW} y1={y} x2={xR} y2={y} stroke={levelColor} strokeWidth={1} strokeDasharray={key === "poc" ? undefined : "4 3"} style={{ pointerEvents: "none" }} />);
          if (hideLabelNearPoc && pocY !== null && Math.abs(y - pocY) < 14) return;
          nodes.push(<Label key={`t-${key}`} x={xR - 4} y={clampNum(y - 3, 11, H - 4)} text={text} color={levelColor} bg={pal.bg} anchor="end" size={8.5} weight={700} />);
        };
        addLevel(profile.vah, pal.warn, `VAH ${fmtPrice(profile.vah)}`, "vah", true);
        addLevel(profile.val, pal.warn, `VAL ${fmtPrice(profile.val)}`, "val", true);
        addLevel(profile.poc, color, `POC ${fmtPrice(profile.poc)}`, "poc");
        nodes.push(<Label key="title" x={clampNum(xR - histW + 6, 4, W - 80)} y={clampNum(boxTop + 13, 12, H - 4)} text={`VP · ${profile.bars} bars`} color={color} bg={pal.bg} size={9} />);
      }
      nodes.push(<circle key="anchor" cx={xL} cy={clampNum(base.y, 0, H)} r={3} fill={color} style={{ pointerEvents: "none" }} />);
      nodes.push(<line key="anchorline" x1={xL} y1={0} x2={xL} y2={H} stroke={withAlpha(color, 0.35)} strokeWidth={1} strokeDasharray="3 3" style={{ pointerEvents: "none" }} />);
      nodes.push(<rect key="hit" x={Math.min(xL, xR - histW)} y={0} width={Math.max(20, xR - Math.min(xL, xR - histW))} height={H} fill="transparent" pointerEvents={hit ? "all" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />);
      return <g key={d.id}>{nodes}</g>;
    }

    case "datePriceRange": {
      if (pts.length < 2) return null;
      const [p0, p1] = pts as [PxPoint, PxPoint];
      const xL = clampNum(Math.min(p0.x, p1.x), 0, W);
      const xR = clampNum(Math.max(p0.x, p1.x), 0, W);
      const yT = clampNum(Math.min(p0.y, p1.y), 0, H);
      const yB = clampNum(Math.max(p0.y, p1.y), 0, H);
      const dStats = dateRangeStats(p0.time, p1.time, ctx.barsBetween(p0.time, p1.time));
      const pStats = priceRangeStats(p0.price, p1.price);
      const duration = dStats.days >= 1 ? `${dStats.days.toFixed(dStats.days < 10 ? 1 : 0)}d` : dStats.seconds >= 3600 ? `${(dStats.seconds / 3600).toFixed(1)}h` : `${Math.round(dStats.seconds / 60)}m`;
      const text = `${duration} · ${dStats.bars} bars · ${pStats.diff >= 0 ? "+" : "−"}${fmtPrice(pStats.absDiff)}${pStats.pct === null ? "" : ` (${pStats.pct >= 0 ? "+" : ""}${pStats.pct.toFixed(2)}%)`}`;
      const col = pStats.diff >= 0 ? pal.up : pal.down;
      const w = text.length * 6.1 + 16;
      const bx = clampNum((xL + xR) / 2 - w / 2, 4, Math.max(4, W - w - 4));
      const by = clampNum((yT + yB) / 2 - 10, 4, Math.max(4, H - 24));
      return (
        <g key={d.id}>
          <rect x={xL} y={0} width={Math.max(0, xR - xL)} height={H} fill={withAlpha(col, 0.045)} style={{ pointerEvents: "none" }} />
          <rect x={0} y={yT} width={W} height={Math.max(0, yB - yT)} fill={withAlpha(col, 0.045)} style={{ pointerEvents: "none" }} />
          <rect x={xL} y={yT} width={Math.max(0, xR - xL)} height={Math.max(0, yB - yT)} fill={withAlpha(col, 0.05)} stroke={withAlpha(col, 0.55)} strokeWidth={1} strokeDasharray={dash ?? "4 3"} style={{ pointerEvents: "none" }} />
          <line x1={xL} y1={0} x2={xL} y2={H} stroke={withAlpha(col, 0.35)} strokeWidth={1} strokeDasharray={dash ?? "3 3"} style={{ pointerEvents: "none" }} />
          <line x1={xR} y1={0} x2={xR} y2={H} stroke={withAlpha(col, 0.35)} strokeWidth={1} strokeDasharray={dash ?? "3 3"} style={{ pointerEvents: "none" }} />
          <rect x={bx} y={by} width={w} height={19} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(col, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={bx + w / 2} y={by + 13} textAnchor="middle" fill={col} fontSize={10} fontWeight={700} fontFamily="ui-monospace, Consolas, monospace" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
          <rect x={xL} y={yT} width={Math.max(4, xR - xL)} height={Math.max(4, yB - yT)} fill="transparent" pointerEvents={hit ? "all" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
        </g>
      );
    }

    case "highlighter": {
      if (pts.length < 2) return null;
      const points = pts.map((p) => `${p.x},${p.y}`).join(" ");
      const highlightWidth = Math.max(7, sw * 3);
      return (
        <g key={d.id}>
          <polyline points={points} fill="none" stroke={color} strokeWidth={highlightWidth} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" opacity={0.36} style={{ pointerEvents: "none" }} />
          <polyline points={points} fill="none" stroke="transparent" strokeWidth={Math.max(16, highlightWidth)} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
        </g>
      );
    }

    case "arrowMarker":
    case "arrowUp":
    case "arrowDown": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const big = d.kind !== "arrowMarker";
      const up = d.kind !== "arrowDown";
      const dir = up ? -1 : 1;
      const stem = big ? 16 : 8;
      const head = big ? 8 : 5;
      const tipY = p.y + dir * (stem + head);
      const baseY = p.y + dir * stem;
      const labelY = up ? tipY - 5 : tipY + 13;
      return (
        <g key={d.id}>
          <line x1={p.x} y1={p.y} x2={p.x} y2={baseY} stroke={color} strokeWidth={Math.max(1.6, sw)} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <polygon points={`${p.x},${tipY} ${p.x - head},${baseY} ${p.x + head},${baseY}`} fill={color} style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={clampNum(p.x, 14, W - 14)} y={clampNum(labelY, 12, H - 4)} text={d.text} color={color} bg={pal.bg} anchor="middle" size={9.5} weight={600} /> : null}
          <circle cx={p.x} cy={p.y} r={12} {...allHit} />
        </g>
      );
    }

    case "rotatedRect": {
      if (pts.length < 3) return null;
      const [p0, p1, p2] = pts as [PxPoint, PxPoint, PxPoint];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) return null;
      const nx = -dy / len;
      const ny = dx / len;
      const offset = (p2.x - p0.x) * nx + (p2.y - p0.y) * ny;
      const p3 = { x: p1.x + nx * offset, y: p1.y + ny * offset };
      const p4 = { x: p0.x + nx * offset, y: p0.y + ny * offset };
      const poly = `${p0.x},${p0.y} ${p1.x},${p1.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`;
      const cx = clampNum((p0.x + p1.x + p3.x + p4.x) / 4, 10, Math.max(10, W - 50));
      const cy = clampNum((p0.y + p1.y + p3.y + p4.y) / 4, 12, Math.max(12, H - 6));
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, 0.12)} stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={cx} y={cy} text={d.text} color={color} bg={pal.bg} /> : null}
          <polygon points={poly} {...allHit} />
        </g>
      );
    }

    case "path": {
      if (pts.length < 2) return null;
      const dPath = smoothPath(pts);
      return (
        <g key={d.id}>
          <path d={dPath} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: "none" }} />
          <path d={dPath} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
        </g>
      );
    }

    case "circle": {
      if (pts.length < 2) return null;
      const [c, edge] = pts as [PxPoint, PxPoint];
      const r = Math.hypot(edge.x - c.x, edge.y - c.y);
      if (r < 1) return null;
      return (
        <g key={d.id}>
          <circle cx={c.x} cy={c.y} r={r} fill={withAlpha(color, 0.08)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={clampNum(c.x - r + 6, 4, W - 30)} y={clampNum(c.y - r + 13, 12, H - 4)} text={d.text} color={color} bg={pal.bg} /> : null}
          <circle cx={c.x} cy={c.y} r={r} stroke="transparent" strokeWidth={10} {...allHit} />
        </g>
      );
    }

    case "polyline": {
      if (pts.length < 2) return null;
      const points = pts.map((p) => `${p.x},${p.y}`).join(" ");
      return (
        <g key={d.id}>
          <polyline points={points} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <polyline points={points} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
        </g>
      );
    }

    case "arc": {
      if (pts.length < 3) return null;
      const [a, b, c] = pts as [PxPoint, PxPoint, PxPoint];
      const dPath = arcThroughPoints(a, b, c);
      return (
        <g key={d.id}>
          <path d={dPath} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <path d={dPath} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
          {selected
            ? [a, b, c].map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={2.4} fill={color} style={{ pointerEvents: "none" }} />)
            : null}
        </g>
      );
    }

    case "curve": {
      if (pts.length < 3) {
        if (pts.length === 2) return <g key={d.id}>{baseLine(pts[0]!.x, pts[0]!.y, pts[1]!.x, pts[1]!.y)}</g>;
        return null;
      }
      const [a, b, c] = pts as [PxPoint, PxPoint, PxPoint];
      const dPath = `M ${a.x} ${a.y} Q ${b.x} ${b.y} ${c.x} ${c.y}`;
      return (
        <g key={d.id}>
          <path d={dPath} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <path d={dPath} fill="none" stroke="transparent" strokeWidth={16} pointerEvents={hit ? "stroke" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
        </g>
      );
    }

    case "note": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const text = d.text?.trim() || "Note";
      const w = Math.min(Math.max(58, W - 8), Math.max(58, text.length * 6.3 + 22));
      const hgt = 26;
      const x = clampNum(p.x + 8, 2, Math.max(2, W - w - 4));
      const y = clampNum(p.y - hgt - 6, 2, Math.max(2, H - hgt - 4));
      return (
        <g key={d.id}>
          <line x1={p.x} y1={p.y} x2={x + w / 2} y2={y + hgt} stroke={withAlpha(color, 0.55)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <circle cx={p.x} cy={p.y} r={2.4} fill={color} style={{ pointerEvents: "none" }} />
          <path d={`M ${x + 8} ${y} H ${x + w - 10} L ${x + w} ${y + 10} V ${y + hgt} H ${x} V ${y + 8} Z`} fill={withAlpha(pal.surface2, 0.96)} stroke={withAlpha(color, 0.65)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <path d={`M ${x + w - 10} ${y} V ${y + 10} H ${x + w}`} fill="none" stroke={withAlpha(color, 0.55)} strokeWidth={0.9} style={{ pointerEvents: "none" }} />
          <text x={x + 8} y={y + 17} fill={color} fontSize={11} fontWeight={600} fontFamily="ui-sans-serif, system-ui, sans-serif" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
          <rect x={x} y={y} width={w} height={hgt} {...allHit} />
        </g>
      );
    }

    case "priceNote": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const priceText = fmtPrice(p.price);
      const sub = d.text?.trim() || "Price note";
      const w = Math.max(86, Math.max(priceText.length, sub.length) * 6.2 + 18);
      const hgt = 32;
      const x = clampNum(p.x + 10, 4, Math.max(4, W - w - 4));
      const y = clampNum(p.y - 18, 4, Math.max(4, H - hgt - 4));
      return (
        <g key={d.id}>
          <line x1={p.x} y1={p.y} x2={x} y2={clampNum(p.y, y, y + hgt)} stroke={withAlpha(color, 0.55)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <circle cx={p.x} cy={p.y} r={2.6} fill={color} style={{ pointerEvents: "none" }} />
          <rect x={x} y={y} width={w} height={hgt} rx={5} fill={withAlpha(pal.surface2, 0.96)} stroke={withAlpha(color, 0.6)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={x + 8} y={y + 13} fill={color} fontSize={10.5} fontWeight={700} fontFamily="ui-monospace, Consolas, monospace" style={{ pointerEvents: "none", userSelect: "none" }}>
            {priceText}
          </text>
          <text x={x + 8} y={y + 25} fill={pal.muted} fontSize={9} fontFamily="ui-sans-serif, system-ui, sans-serif" style={{ pointerEvents: "none", userSelect: "none" }}>
            {sub}
          </text>
          <rect x={x} y={y} width={w} height={hgt} rx={5} {...allHit} />
        </g>
      );
    }

    case "priceLabel": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const text = `${fmtPrice(p.price)}${d.text ? ` · ${d.text}` : ""}`;
      const w = text.length * 6.2 + 14;
      const x = clampNum(p.x + 8, 4, Math.max(4, W - w - 4));
      const y = clampNum(p.y - 9, 4, Math.max(4, H - 22));
      return (
        <g key={d.id}>
          <circle cx={p.x} cy={p.y} r={2.6} fill={color} style={{ pointerEvents: "none" }} />
          <rect x={x} y={y} width={w} height={18} rx={4} fill={withAlpha(color, 0.16)} stroke={withAlpha(color, 0.85)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={x + 7} y={y + 12.5} fill={color} fontSize={10} fontWeight={700} fontFamily="ui-monospace, Consolas, monospace" style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
          <rect x={x} y={y} width={w} height={18} rx={4} {...allHit} />
        </g>
      );
    }

    case "flagMark": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const poleH = 26;
      const flagW = 18;
      return (
        <g key={d.id}>
          <line x1={p.x} y1={p.y} x2={p.x} y2={p.y - poleH} stroke={color} strokeWidth={Math.max(1.4, sw)} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <polygon points={`${p.x},${p.y - poleH} ${p.x + flagW},${p.y - poleH + 6} ${p.x},${p.y - poleH + 12}`} fill={withAlpha(color, 0.85)} style={{ pointerEvents: "none" }} />
          <circle cx={p.x} cy={p.y} r={2.4} fill={color} style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={clampNum(p.x + flagW + 4, 4, W - 40)} y={clampNum(p.y - poleH + 9, 11, H - 4)} text={d.text} color={color} bg={pal.bg} size={9.5} /> : null}
          <rect x={p.x - 10} y={p.y - poleH - 6} width={flagW + 20} height={poleH + 14} fill="transparent" pointerEvents={hit ? "all" : "none"} onPointerDown={h} style={{ cursor: hit ? "pointer" : "crosshair" }} />
        </g>
      );
    }

    case "icon": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const glyph = parseIconGlyph(d.text);
      const size = 28;
      const half = size / 2;
      return (
        <g key={d.id}>
          {glyph.kind === "emoji" ? (
            <image href={glyph.src} x={p.x - half} y={p.y - half} width={size} height={size} preserveAspectRatio="xMidYMid meet" style={{ pointerEvents: "none" }} />
          ) : glyph.kind === "icon" ? (
            <g
              color={color}
              style={{ pointerEvents: "none" }}
              transform={`translate(${p.x - half} ${p.y - half}) scale(${size / 24})`}
              dangerouslySetInnerHTML={{ __html: glyph.markup }}
            />
          ) : (
            <text x={p.x} y={p.y + 7} textAnchor="middle" fill={color} fontSize={22} fontWeight={700} fontFamily="ui-sans-serif, system-ui, sans-serif" style={{ pointerEvents: "none", userSelect: "none" }}>
              {glyph.text}
            </text>
          )}
          <circle cx={p.x} cy={p.y} r={half + 2} {...allHit} />
        </g>
      );
    }

    default:
      return null;
  }
}
