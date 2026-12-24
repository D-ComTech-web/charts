"use client";

import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import type { Candle } from "@/lib/types";
import type { Drawing } from "@/store/chart";
import { withAlpha, type ChartPalette } from "./palette";
import { fmtPrice } from "@/lib/format";
import {
  FIB_EXTENSION_LEVELS,
  FIB_RETRACEMENT_LEVELS,
  FIB_TIME_LEVELS,
  GANN_DIVISIONS,
  GANN_FAN_RATIOS,
  arcThroughPoints,
  clampUnit,
  clipSegment,
  dashArrayFor,
  extendToX,
  gannFanRayEnd,
  gannSquareRect,
  linearRegressionChannel,
  pitchforkGeometry,
  rotatedRectCorners,
  trendAngleDegrees,
  type PitchforkVariant,
} from "@/lib/chart/drawing-geometry";

export interface PxPoint {
  x: number;
  y: number;
  price: number;
  time: number;
}

export interface ShapeCtx {
  W: number;
  H: number;
  /** True when shapes should respond to pointer input (pointer tool). */
  cursorMode: boolean;
  /** True while the eraser tool is active (shapes stay clickable, cursor changes). */
  eraserMode?: boolean;
  selected: boolean;
  palette: ChartPalette;
  rr: number;
  barsBetween: (t0: number, t1: number) => number;
  onShapePointerDown: (e: ReactPointerEvent<SVGElement>, d: Drawing) => void;
  onShapeDoubleClick?: (e: ReactMouseEvent<SVGElement>, d: Drawing) => void;
  preview?: boolean;
  candles?: Candle[];
  priceToY?: (price: number) => number | null;
}

const SANS = "ui-sans-serif, system-ui, sans-serif";
const MONO = "ui-monospace, Consolas, monospace";

function clampNum(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function fmtDuration(seconds: number): string {
  const s = Math.abs(seconds);
  if (s >= 86400 * 2) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  if (s >= 86400) return `${Math.floor(s / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.max(1, Math.floor(s / 60))}m`;
}

function fmtDate(t: number): string {
  return new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "2-digit" });
}

function wrapText(text: string, maxChars: number, maxLines = 4): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === 0) return [""];
  return lines;
}

function Label({
  x,
  y,
  text,
  color,
  anchor = "start",
  bg,
  size = 10,
  weight = 600,
  mono = false,
}: {
  x: number;
  y: number;
  text: string;
  color: string;
  anchor?: "start" | "end" | "middle";
  bg: string;
  size?: number;
  weight?: number;
  mono?: boolean;
}) {
  return (
    <text
      x={x}
      y={y}
      fill={color}
      fontSize={size}
      fontWeight={weight}
      textAnchor={anchor}
      fontFamily={mono ? MONO : SANS}
      stroke={bg}
      strokeWidth={3}
      paintOrder="stroke"
      style={{ pointerEvents: "none", userSelect: "none" }}
    >
      {text}
    </text>
  );
}

function smoothBrushPath(pts: PxPoint[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0]!.x} ${pts[0]!.y}`;
  let d = `M ${pts[0]!.x} ${pts[0]!.y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!;
    const next = pts[i + 1]!;
    d += ` Q ${p.x} ${p.y} ${(p.x + next.x) / 2} ${(p.y + next.y) / 2}`;
  }
  const last = pts[pts.length - 1]!;
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function polygonPoints(pts: Array<{ x: number; y: number }>): string {
  return pts.map((p) => `${p.x},${p.y}`).join(" ");
}

export function renderDrawingShape(d: Drawing, pts: PxPoint[], ctx: ShapeCtx): ReactNode {
  const { W, H, palette: pal, selected } = ctx;
  const hit = Boolean(ctx.cursorMode && !ctx.preview);
  const color = d.color || pal.accent;
  const sw = Math.max(1, d.width || 1.6);
  const dash = dashArrayFor(d.lineStyle);
  const fillA = clampUnit(d.fillOpacity ?? 0.14, 0.14);
  const fontSize = clampNum(d.fontSize ?? 11.5, 8, 40);
  const textColor = d.textColor || color;
  const cursor = ctx.eraserMode ? "cell" : "pointer";

  const h = (e: ReactPointerEvent<SVGElement>) => ctx.onShapePointerDown(e, d);
  const dbl = (e: ReactMouseEvent<SVGElement>) => ctx.onShapeDoubleClick?.(e, d);

  const strokeHit = {
    stroke: "transparent",
    strokeWidth: 16,
    pointerEvents: (hit ? "stroke" : "none") as "stroke" | "none",
    onPointerDown: h,
    onDoubleClick: dbl,
    style: { cursor: hit ? cursor : "crosshair" },
  };
  const fillHit = {
    fill: "transparent",
    stroke: "none" as const,
    pointerEvents: (hit ? "all" : "none") as "all" | "none",
    onPointerDown: h,
    onDoubleClick: dbl,
    style: { cursor: hit ? cursor : "crosshair" },
  };
  const line = (x1: number, y1: number, x2: number, y2: number, o: { width?: number; dash?: string | undefined; opacity?: number; color?: string } = {}) => (
    <line
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
      stroke={o.color ?? color}
      strokeWidth={o.width ?? sw}
      strokeDasharray={o.dash}
      opacity={o.opacity ?? 1}
      strokeLinecap="round"
      style={{ pointerEvents: "none" }}
    />
  );
  const hitLine = (x1: number, y1: number, x2: number, y2: number) => <line key="hit" x1={x1} y1={y1} x2={x2} y2={y2} {...strokeHit} />;
  const anchorDot = (x: number, y: number, key: string) => <circle key={key} cx={x} cy={y} r={2.6} fill={color} style={{ pointerEvents: "none" }} />;

  const zigzag = (labels: string[], opts: { fillPoly?: boolean; extra?: ReactNode } = {}) => {
    if (pts.length < 2) return null;
    const path = pts.map((p) => `${p.x},${p.y}`).join(" ");
    const children: ReactNode[] = [];
    if (opts.fillPoly) children.push(<polygon key="fill" points={path} fill={withAlpha(color, fillA * 0.55)} style={{ pointerEvents: "none" }} />);
    children.push(<polyline key="stroke" points={path} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: "none" }} />);
    children.push(<polyline key="hit" points={path} fill="none" {...strokeHit} />);
    pts.forEach((p, i) => {
      children.push(anchorDot(p.x, p.y, `dot-${i}`));
      const label = labels[i];
      if (label) {
        const above = i % 2 === 0;
        children.push(
          <Label key={`lbl-${i}`} x={p.x + 5} y={clampNum(above ? p.y - 6 : p.y + 13, 10, H - 4)} text={label} color={textColor} bg={pal.bg} size={Math.max(9, fontSize - 1)} weight={700} />,
        );
      }
    });
    if (opts.extra) children.push(<g key="extra">{opts.extra}</g>);
    return <g key={d.id}>{children}</g>;
  };

  const textBox = (x: number, y: number, text: string, opts: { align?: "left" | "center" } = {}) => {
    const lines = wrapText(text || "Text", 30, 4);
    const longest = Math.max(...lines.map((l) => l.length), 1);
    const lineH = fontSize + 4;
    const w = Math.max(34, longest * fontSize * 0.58 + 18);
    const hgt = lines.length * lineH + 10;
    const bx = opts.align === "center" ? x - w / 2 : x;
    return { bx, by: y, w, hgt, lines, lineH };
  };

  switch (d.kind) {
    case "trend":
    case "ray":
    case "extended":
    case "arrow": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const mode = d.kind === "ray" ? "ray" : d.kind === "extended" ? "extended" : d.kind === "arrow" ? "ray" : "segment";
      const s = clipSegment(p0, p1, W, H, mode);
      if (!s) return null;
      const children: ReactNode[] = [
        line(s.a.x, s.a.y, s.b.x, s.b.y),
        hitLine(s.a.x, s.a.y, s.b.x, s.b.y),
      ];
      if (d.kind === "arrow") {
        const ang = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
        const len = 11 + sw * 1.5;
        for (const side of [-1, 1]) {
          const a2 = ang + Math.PI + side * 0.42;
          children.push(line(s.b.x, s.b.y, s.b.x + Math.cos(a2) * len, s.b.y + Math.sin(a2) * len));
        }
      }
      if (selected && ctx.cursorMode) children.push(anchorDot(p0.x, p0.y, "o"));
      return <g key={d.id}>{children}</g>;
    }

    case "horizontal": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      return (
        <g key={d.id}>
          {line(0, p.y, W, p.y, { dash: dash ?? "6 4", opacity: 0.95 })}
          {hitLine(0, p.y, W, p.y)}
          <Label x={W - 6} y={clampNum(p.y - 5, 10, H - 4)} text={`${fmtPrice(p.price)}${d.text ? ` · ${d.text}` : ""}`} color={textColor} anchor="end" bg={pal.bg} size={Math.max(9, fontSize - 1.5)} />
        </g>
      );
    }

    case "horizontalRay": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const x0 = clampNum(p.x, 0, W);
      return (
        <g key={d.id}>
          {line(x0, p.y, W, p.y, { dash, opacity: 0.95 })}
          {hitLine(x0, p.y, W, p.y)}
          {anchorDot(x0, p.y, "o")}
          <Label x={W - 6} y={clampNum(p.y - 5, 10, H - 4)} text={fmtPrice(p.price)} color={textColor} anchor="end" bg={pal.bg} size={Math.max(9, fontSize - 1.5)} />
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
          {line(p.x, 0, p.x, H, { dash: dash ?? "4 4", opacity: 0.9 })}
          {hitLine(p.x, 0, p.x, H)}
          <Label x={Math.min(W - 70, Math.max(6, p.x + 5))} y={14} text={label} color={textColor} bg={pal.bg} size={9.5} />
        </g>
      );
    }

    case "infoLine": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const diff = p1.price - p0.price;
      const pct = p0.price !== 0 ? (diff / p0.price) * 100 : 0;
      const bars = ctx.barsBetween(p0.time, p1.time);
      const col = diff >= 0 ? pal.up : pal.down;
      const l1 = `${diff >= 0 ? "+" : "−"}${fmtPrice(Math.abs(diff))} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`;
      const l2 = `${bars} bar${bars === 1 ? "" : "s"} · ${fmtDuration(p1.time - p0.time)}`;
      const mx = (p0.x + p1.x) / 2;
      const my = (p0.y + p1.y) / 2;
      const w = Math.max(l1.length, l2.length) * 6.2 + 16;
      const bx = clampNum(mx - w / 2, 4, Math.max(4, W - w - 4));
      const by = clampNum(my - 28, 4, Math.max(4, H - 40));
      return (
        <g key={d.id}>
          {line(p0.x, p0.y, p1.x, p1.y, { width: sw, dash })}
          {hitLine(p0.x, p0.y, p1.x, p1.y)}
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
          <rect x={bx} y={by} width={w} height={34} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(col, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <Label x={bx + 8} y={by + 14} text={l1} color={col} bg={pal.surface2} size={10.5} weight={700} mono />
          <Label x={bx + 8} y={by + 27} text={l2} color={pal.muted} bg={pal.surface2} size={9.5} weight={500} />
        </g>
      );
    }

    case "trendAngle": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const angle = trendAngleDegrees(p0, p1);
      const screenAngle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const r = clampNum(Math.hypot(p1.x - p0.x, p1.y - p0.y) * 0.55, 18, 52);
      const refLen = Math.max(60, Math.abs(p1.x - p0.x) + 24);
      const arcEnd = { x: p0.x + Math.cos(screenAngle) * r, y: p0.y + Math.sin(screenAngle) * r };
      const sweep = p1.y >= p0.y ? 1 : 0;
      const midAngle = screenAngle / 2;
      const lx = p0.x + Math.cos(midAngle) * (r + 16);
      const ly = p0.y + Math.sin(midAngle) * (r + 16);
      return (
        <g key={d.id}>
          {line(p0.x, p0.y, p0.x + refLen, p0.y, { dash: "4 3", opacity: 0.6 })}
          {line(p0.x, p0.y, p1.x, p1.y, { dash })}
          {hitLine(p0.x, p0.y, p1.x, p1.y)}
          <path d={`M ${p0.x + r} ${p0.y} A ${r} ${r} 0 0 ${sweep} ${arcEnd.x} ${arcEnd.y}`} fill="none" stroke={withAlpha(color, 0.8)} strokeWidth={1.2} style={{ pointerEvents: "none" }} />
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
          <Label x={lx} y={clampNum(ly, 10, H - 4)} text={`${angle >= 0 ? "" : "−"}${Math.abs(angle).toFixed(1)}°`} color={textColor} bg={pal.bg} size={10} weight={700} mono />
        </g>
      );
    }

    case "channel": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      let off: { x: number; y: number };
      if (pts[2]) {
        off = { x: pts[2].x - p0.x, y: pts[2].y - p0.y };
      } else {
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.hypot(dx, dy) || 1;
        off = { x: (-dy / len) * 26, y: (dx / len) * 26 };
      }
      const a0 = p0;
      const a1 = p1;
      const b0 = { x: p0.x + off.x, y: p0.y + off.y };
      const b1 = { x: p1.x + off.x, y: p1.y + off.y };
      const poly = polygonPoints([a0, a1, b1, b0]);
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, fillA * 0.7)} style={{ pointerEvents: "none" }} />
          {line(a0.x, a0.y, a1.x, a1.y, { dash })}
          {line(b0.x, b0.y, b1.x, b1.y, { dash: dash ?? "5 4" })}
          <polygon points={poly} {...fillHit} />
        </g>
      );
    }

    case "regressionChannel": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const reg = ctx.candles && ctx.priceToY ? linearRegressionChannel(ctx.candles, p0.time, p1.time, 1) : null;
      if (reg && ctx.priceToY) {
        const mid0 = ctx.priceToY(reg.midStart);
        const mid1 = ctx.priceToY(reg.midEnd);
        const up0 = ctx.priceToY(reg.upperStart);
        const up1 = ctx.priceToY(reg.upperEnd);
        const lo0 = ctx.priceToY(reg.lowerStart);
        const lo1 = ctx.priceToY(reg.lowerEnd);
        if (mid0 !== null && mid1 !== null && up0 !== null && up1 !== null && lo0 !== null && lo1 !== null) {
          const poly = polygonPoints([
            { x: p0.x, y: up0 },
            { x: p1.x, y: up1 },
            { x: p1.x, y: lo1 },
            { x: p0.x, y: lo0 },
          ]);
          const label = `σ ${fmtPrice(reg.sigma)}`;
          return (
            <g key={d.id}>
              <polygon points={poly} fill={withAlpha(color, fillA * 0.7)} style={{ pointerEvents: "none" }} />
              {line(p0.x, up0, p1.x, up1, { dash: dash ?? "5 4", opacity: 0.8 })}
              {line(p0.x, lo0, p1.x, lo1, { dash: dash ?? "5 4", opacity: 0.8 })}
              {line(p0.x, mid0, p1.x, mid1, { width: sw + 0.3 })}
              <polygon points={poly} {...fillHit} />
              {hitLine(p0.x, mid0, p1.x, mid1)}
              <Label x={p1.x - 4} y={clampNum(mid1 - 6, 10, H - 4)} text={label} color={textColor} anchor="end" bg={pal.bg} size={9.5} />
            </g>
          );
        }
      }
      // Fallback before candles are available: straight parallel band around p0→p1.
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = { x: (-dy / len) * 24, y: (dx / len) * 24 };
      const poly = polygonPoints([p0, p1, { x: p1.x + off.x, y: p1.y + off.y }, { x: p0.x + off.x, y: p0.y + off.y }]);
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, fillA * 0.5)} style={{ pointerEvents: "none" }} />
          {line(p0.x, p0.y, p1.x, p1.y, { dash })}
          <polygon points={poly} {...fillHit} />
        </g>
      );
    }

    case "pitchfork":
    case "schiffPitchfork":
    case "modifiedSchiffPitchfork": {
      if (pts.length < 3) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const p2 = pts[2]!;
      const g = pitchforkGeometry(p0, p1, p2, d.kind as PitchforkVariant, W);
      const fillPoly = polygonPoints([g.prongs[0]!.from, g.prongs[0]!.to, g.prongs[1]!.to, g.prongs[1]!.from]);
      return (
        <g key={d.id}>
          <polygon points={fillPoly} fill={withAlpha(color, fillA * 0.45)} style={{ pointerEvents: "none" }} />
          {line(g.median.from.x, g.median.from.y, g.median.to.x, g.median.to.y, { width: sw + 0.3, dash })}
          {line(g.prongs[0]!.from.x, g.prongs[0]!.from.y, g.prongs[0]!.to.x, g.prongs[0]!.to.y, { dash, opacity: 0.85 })}
          {line(g.prongs[1]!.from.x, g.prongs[1]!.from.y, g.prongs[1]!.to.x, g.prongs[1]!.to.y, { dash, opacity: 0.85 })}
          {hitLine(g.median.from.x, g.median.from.y, g.median.to.x, g.median.to.y)}
          {hitLine(g.prongs[0]!.from.x, g.prongs[0]!.from.y, g.prongs[0]!.to.x, g.prongs[0]!.to.y)}
          {hitLine(g.prongs[1]!.from.x, g.prongs[1]!.from.y, g.prongs[1]!.to.x, g.prongs[1]!.to.y)}
        </g>
      );
    }

    case "fib":
    case "fibExt": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const base = d.kind === "fibExt" && pts[2] ? pts[2]! : p0;
      const ratios = d.kind === "fib" ? FIB_RETRACEMENT_LEVELS : FIB_EXTENSION_LEVELS;
      const xLeft = Math.max(0, Math.min(p0.x, p1.x, base.x));
      const xRight = W - 4;
      if (xRight - xLeft < 8) return null;
      const yAt = (r: number) => base.y + (p1.y - p0.y) * r;
      const priceAt = (r: number) => base.price + (p1.price - p0.price) * r;
      const ys = ratios.map(yAt);
      const top = Math.max(0, Math.min(...ys));
      const bottom = Math.min(H, Math.max(...ys));
      return (
        <g key={d.id}>
          <rect x={xLeft} y={top} width={xRight - xLeft} height={Math.max(0, bottom - top)} fill={withAlpha(color, fillA * 0.5)} style={{ pointerEvents: "none" }} />
          {d.kind === "fibExt" && pts[2] ? (
            <polyline points={polygonPoints([p0, p1, base])} fill="none" stroke={withAlpha(color, 0.7)} strokeWidth={1.1} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />
          ) : null}
          {ratios.map((r, i) => {
            const y = ys[i]!;
            if (y < -30 || y > H + 30) return null;
            const strong = r === 0 || r === 1 || r === 0.618 || r === 0.5;
            return (
              <g key={r}>
                {line(xLeft, y, xRight, y, { width: strong ? 1.3 : 0.9, opacity: strong ? 0.9 : 0.55, dash: r === 0 || r === 1 ? (dash ?? "5 4") : dash })}
                <Label x={xRight - 6} y={clampNum(y - 3, 9, H - 3)} text={`${r} (${fmtPrice(priceAt(r))})`} color={textColor} anchor="end" bg={pal.bg} size={9.5} weight={strong ? 700 : 500} />
              </g>
            );
          })}
          <rect x={xLeft} y={Math.max(0, top)} width={xRight - xLeft} height={Math.max(4, bottom - top)} {...fillHit} />
        </g>
      );
    }

    case "fibChannel": {
      if (pts.length < 3) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const p2 = pts[2]!;
      const off = { x: p2.x - p0.x, y: p2.y - p0.y };
      const levels = FIB_RETRACEMENT_LEVELS;
      const at = (r: number): { a: { x: number; y: number }; b: { x: number; y: number }; price: number } => ({
        a: { x: p0.x + off.x * r, y: p0.y + off.y * r },
        b: { x: p1.x + off.x * r, y: p1.y + off.y * r },
        price: p0.price + (p2.price - p0.price) * r,
      });
      const band0 = at(0);
      const band1 = at(1);
      return (
        <g key={d.id}>
          <polygon points={polygonPoints([band0.a, band0.b, band1.b, band1.a])} fill={withAlpha(color, fillA * 0.5)} style={{ pointerEvents: "none" }} />
          {levels.map((r) => {
            const lvl = at(r);
            const rightMost = Math.max(lvl.a.x, lvl.b.x);
            const strong = r === 0 || r === 1 || r === 0.5 || r === 0.618;
            return (
              <g key={r}>
                {line(lvl.a.x, lvl.a.y, lvl.b.x, lvl.b.y, { width: strong ? 1.3 : 0.9, opacity: strong ? 0.9 : 0.6, dash })}
                <Label x={clampNum(rightMost + 4, 8, W - 4)} y={clampNum(lvl.b.y - 3, 9, H - 3)} text={`${r}`} color={textColor} anchor={rightMost + 60 > W ? "end" : "start"} bg={pal.bg} size={9.5} weight={strong ? 700 : 500} />
              </g>
            );
          })}
          <polygon points={polygonPoints([band0.a, band0.b, band1.b, band1.a])} {...fillHit} />
        </g>
      );
    }

    case "fibFan": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const levels = FIB_RETRACEMENT_LEVELS;
      const ends = levels.map((r) => {
        const through = { x: p1.x, y: p0.y + (p1.y - p0.y) * r };
        return { r, end: extendToX(p0, through, W - 4), price: p0.price + (p1.price - p0.price) * r };
      });
      const edgeLow = ends[0]!;
      const edgeHigh = ends[ends.length - 1]!;
      return (
        <g key={d.id}>
          <polygon points={polygonPoints([p0, edgeLow.end, edgeHigh.end])} fill={withAlpha(color, fillA * 0.45)} style={{ pointerEvents: "none" }} />
          {ends.map(({ r, end, price }) => {
            const strong = r === 0 || r === 1 || r === 0.5 || r === 0.618;
            return (
              <g key={r}>
                {line(p0.x, p0.y, end.x, end.y, { width: strong ? 1.25 : 0.9, opacity: strong ? 0.9 : 0.6, dash })}
                <Label x={end.x - 4} y={clampNum(end.y - 3, 9, H - 3)} text={`${r} (${fmtPrice(price)})`} color={textColor} anchor="end" bg={pal.bg} size={9.5} weight={strong ? 700 : 500} />
              </g>
            );
          })}
          {hitLine(p0.x, p0.y, edgeLow.end.x, edgeLow.end.y)}
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
        </g>
      );
    }

    case "fibArcs": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const theta = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const maxR = Math.max(W, H) * 3;
      const ratios = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618];
      return (
        <g key={d.id}>
          {ratios.map((r) => {
            const rad = dist * r;
            if (rad > maxR || rad <= 0.5) return null;
            const aStart = theta - Math.PI / 2;
            const aEnd = theta + Math.PI / 2;
            const sx = p0.x + Math.cos(aStart) * rad;
            const sy = p0.y + Math.sin(aStart) * rad;
            const ex = p0.x + Math.cos(aEnd) * rad;
            const ey = p0.y + Math.sin(aEnd) * rad;
            const labelX = p0.x + Math.cos(theta) * (rad + 4);
            const labelY = p0.y + Math.sin(theta) * (rad + 4);
            const strong = r === 0.618 || r === 1;
            return (
              <g key={r}>
                <path d={`M ${sx} ${sy} A ${rad} ${rad} 0 0 1 ${ex} ${ey}`} fill="none" stroke={color} strokeWidth={strong ? 1.4 : 0.9} opacity={strong ? 0.9 : 0.6} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
                <Label x={clampNum(labelX, 10, W - 4)} y={clampNum(labelY, 10, H - 4)} text={`${r}`} color={textColor} anchor="middle" bg={pal.bg} size={9.5} weight={strong ? 700 : 500} />
              </g>
            );
          })}
          {line(p0.x, p0.y, p1.x, p1.y, { dash: "4 3", opacity: 0.7 })}
          {hitLine(p0.x, p0.y, p1.x, p1.y)}
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
        </g>
      );
    }

    case "fibCircles": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const maxR = Math.max(W, H) * 3;
      const ratios = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618];
      return (
        <g key={d.id}>
          {ratios.map((r) => {
            const rad = dist * r;
            if (rad > maxR || rad <= 0.5) return null;
            const strong = r === 0.618 || r === 1;
            const labelX = p0.x + rad;
            const outside = labelX + 44 < W;
            return (
              <g key={r}>
                <circle cx={p0.x} cy={p0.y} r={rad} fill="none" stroke={color} strokeWidth={strong ? 1.4 : 0.9} opacity={strong ? 0.9 : 0.6} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
                <Label x={outside ? labelX + 4 : labelX - 4} y={clampNum(p0.y - 3, 9, H - 3)} text={`${r}`} color={textColor} anchor={outside ? "start" : "end"} bg={pal.bg} size={9.5} weight={strong ? 700 : 500} />
              </g>
            );
          })}
          <circle cx={p0.x} cy={p0.y} r={Math.min(dist, 26) + 6} {...fillHit} />
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
        </g>
      );
    }

    case "fibTimeZones": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const dx = p1.x - p0.x;
      const xs = FIB_TIME_LEVELS.map((lvl) => p0.x + dx * lvl);
      const bands: ReactNode[] = [];
      for (let i = 0; i < xs.length - 1; i++) {
        const xa = clampNum(xs[i]!, 0, W);
        const xb = clampNum(xs[i + 1]!, 0, W);
        if (xb <= 0 || xa >= W || xb <= xa) continue;
        if (i % 2 === 0) bands.push(<rect key={`band-${i}`} x={xa} y={0} width={xb - xa} height={H} fill={withAlpha(color, fillA * 0.4)} style={{ pointerEvents: "none" }} />);
      }
      return (
        <g key={d.id}>
          {bands}
          {xs.map((x, i) => {
            if (x < -2 || x > W + 2) return null;
            return (
              <g key={`lvl-${i}`}>
                {line(x, 0, x, H, { width: i === 0 ? 1.4 : 1, opacity: 0.85, dash })}
                <Label x={Math.min(W - 14, x + 4)} y={14} text={String(FIB_TIME_LEVELS[i])} color={textColor} bg={pal.bg} size={9.5} weight={700} />
              </g>
            );
          })}
          {hitLine(xs[0]!, 0, xs[0]!, H)}
          <rect x={Math.max(0, Math.min(xs[0]!, W - 10))} y={0} width={Math.max(8, Math.min(W, xs[xs.length - 1]!) - Math.max(0, xs[0]!))} height={H} {...fillHit} />
        </g>
      );
    }

    case "fibSpiral": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
      const theta = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const turns = 3;
      const steps = 120;
      const samples: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * turns * 2 * Math.PI;
        const rad = dist * (a / (2 * Math.PI));
        samples.push({ x: p0.x + Math.cos(theta + a) * rad, y: p0.y + Math.sin(theta + a) * rad });
      }
      const path = samples.map((s, i) => `${i === 0 ? "M" : "L"} ${s.x.toFixed(1)} ${s.y.toFixed(1)}`).join(" ");
      return (
        <g key={d.id}>
          <path d={path} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <path d={path} fill="none" {...strokeHit} />
          {line(p0.x, p0.y, p1.x, p1.y, { dash: "4 3", opacity: 0.6 })}
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
        </g>
      );
    }

    case "gannFan": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      return (
        <g key={d.id}>
          {GANN_FAN_RATIOS.map(({ label, multiplier }) => {
            const end = gannFanRayEnd(p0, p1, multiplier, W);
            const oneByOne = multiplier === 1;
            return (
              <g key={label}>
                {line(p0.x, p0.y, end.x, end.y, { width: oneByOne ? sw + 0.4 : sw * 0.8, opacity: oneByOne ? 1 : 0.72, dash })}
                <Label x={W - 6} y={clampNum(end.y - 3, 9, H - 3)} text={label} color={textColor} anchor="end" bg={pal.bg} size={9} weight={oneByOne ? 700 : 500} />
              </g>
            );
          })}
          {hitLine(p0.x, p0.y, W, p0.y)}
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
        </g>
      );
    }

    case "gannBox": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const x = Math.min(p0.x, p1.x);
      const y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x);
      const hgt = Math.abs(p1.y - p0.y);
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={w} height={hgt} fill={withAlpha(color, fillA * 0.45)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          {GANN_DIVISIONS.filter((v) => v > 0 && v < 1).map((v) => (
            <g key={v}>
              {line(x, y + hgt * v, x + w, y + hgt * v, { width: v === 0.5 ? 1.2 : 0.8, opacity: v === 0.5 ? 0.85 : 0.5, dash: v === 0.5 ? dash : undefined })}
              {line(x + w * v, y, x + w * v, y + hgt, { width: v === 0.5 ? 1.2 : 0.8, opacity: v === 0.5 ? 0.85 : 0.5, dash: v === 0.5 ? dash : undefined })}
            </g>
          ))}
          {line(x, y, x + w, y + hgt, { width: 1, opacity: 0.7, dash: dash ?? "4 3" })}
          {line(x + w, y, x, y + hgt, { width: 1, opacity: 0.7, dash: dash ?? "4 3" })}
          <rect x={x} y={y} width={w} height={hgt} {...fillHit} />
        </g>
      );
    }

    case "gannSquare": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const sq = gannSquareRect(p0, p1);
      const w = sq.maxX - sq.minX;
      const hgt = sq.maxY - sq.minY;
      const midX = (sq.minX + sq.maxX) / 2;
      const midY = (sq.minY + sq.maxY) / 2;
      const divisions = [0.25, 0.5, 0.75];
      return (
        <g key={d.id}>
          <rect x={sq.minX} y={sq.minY} width={w} height={hgt} fill={withAlpha(color, fillA * 0.35)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          {divisions.map((v) => (
            <g key={v}>
              {line(sq.minX, sq.minY + hgt * v, sq.maxX, sq.minY + hgt * v, { opacity: 0.6, width: 0.9 })}
              {line(sq.minX + w * v, sq.minY, sq.minX + w * v, sq.maxY, { opacity: 0.6, width: 0.9 })}
            </g>
          ))}
          {line(sq.minX, sq.minY, sq.maxX, sq.maxY, { opacity: 0.75, width: 1, dash: dash ?? "4 3" })}
          {line(sq.maxX, sq.minY, sq.minX, sq.maxY, { opacity: 0.75, width: 1, dash: dash ?? "4 3" })}
          <polygon points={polygonPoints([{ x: midX, y: sq.minY }, { x: sq.maxX, y: midY }, { x: midX, y: sq.maxY }, { x: sq.minX, y: midY }])} fill="none" stroke={withAlpha(color, 0.75)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <rect x={sq.minX} y={sq.minY} width={w} height={hgt} {...fillHit} />
        </g>
      );
    }

    case "gannFixedRange": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const x = Math.min(p0.x, p1.x);
      const y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x);
      const hgt = Math.abs(p1.y - p0.y);
      const topPrice = Math.max(p0.price, p1.price);
      const bottomPrice = Math.min(p0.price, p1.price);
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={w} height={hgt} fill={withAlpha(color, fillA * 0.3)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          {GANN_DIVISIONS.map((v) => {
            const ly = y + hgt * v;
            const price = topPrice - (topPrice - bottomPrice) * v;
            return (
              <g key={v}>
                {line(x, ly, x + w, ly, { width: v === 0.5 ? 1.2 : 0.8, opacity: v === 0.5 ? 0.85 : 0.55 })}
                <Label x={clampNum(x + w - 4, 40, W - 4)} y={clampNum(ly - 3, 9, H - 3)} text={fmtPrice(price, 2)} color={textColor} anchor="end" bg={pal.bg} size={9} weight={v === 0.5 ? 700 : 500} />
              </g>
            );
          })}
          {GANN_DIVISIONS.filter((v) => v > 0 && v < 1).map((v) => line(x + w * v, y, x + w * v, y + hgt, { width: 0.8, opacity: 0.45 }))}
          <rect x={x} y={y} width={w} height={hgt} {...fillHit} />
        </g>
      );
    }

    case "abcd":
      return zigzag(["A", "B", "C", "D"], { fillPoly: true });
    case "elliottImpulse":
      return zigzag(["0", "1", "2", "3", "4", "5"]);
    case "elliottCorrection":
      return zigzag(["", "A", "B", "C"]);
    case "elliottTriangle":
      return zigzag(["", "A", "B", "C", "D", "E"]);

    case "headShoulders":
    case "inverseHeadShoulders": {
      if (pts.length < 5) return null;
      const neck0 = pts[1]!;
      const neck1 = pts[3]!;
      const neckExt = extendToX(neck0, neck1, W - 4);
      const extra = (
        <g>
          {line(neck0.x, neck0.y, neckExt.x, neckExt.y, { dash: dash ?? "5 4", opacity: 0.85 })}
          {hitLine(neck0.x, neck0.y, neckExt.x, neckExt.y)}
        </g>
      );
      return zigzag(["LS", "", "H", "", "RS"], { fillPoly: true, extra });
    }

    case "trianglePattern": {
      if (pts.length < 3) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const p2 = pts[2]!;
      return (
        <g key={d.id}>
          <polygon points={polygonPoints([p0, p1, p2])} fill={withAlpha(color, fillA * 0.55)} style={{ pointerEvents: "none" }} />
          {line(p0.x, p0.y, p2.x, p2.y, { dash })}
          {line(p1.x, p1.y, p2.x, p2.y, { dash })}
          {line(p0.x, p1.y, p2.x, p1.y, { dash: dash ?? "4 3", opacity: 0.65 })}
          <polygon points={polygonPoints([p0, p1, p2])} {...fillHit} />
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
          {anchorDot(p2.x, p2.y, "c")}
          <Label x={p2.x + 6} y={clampNum(p2.y - 6, 10, H - 4)} text="Apex" color={textColor} bg={pal.bg} size={9.5} />
        </g>
      );
    }

    case "long":
    case "short":
    case "riskReward": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const isLong = d.kind === "long" ? true : d.kind === "short" ? false : p1.price < p0.price;
      const rr = Math.max(0.1, ctx.rr);
      const entry = p0.price;
      const stop = p1.price;
      const risk = isLong ? entry - stop : stop - entry;
      const wrongSide = risk <= 1e-12;
      const yE = p0.y;
      const yS = p1.y;
      const yT = isLong ? yE - rr * (yS - yE) : yE + rr * (yE - yS);
      let xMin = Math.min(p0.x, p1.x);
      let xMax = Math.max(p0.x, p1.x);
      if (xMax - xMin < 34) {
        xMin = Math.max(0, Math.min(xMin, p0.x - 12));
        xMax = Math.min(W, Math.max(xMax, p0.x + 64));
      }
      xMin = Math.max(0, xMin);
      xMax = Math.min(W, xMax);
      if (xMax - xMin < 6) return null;
      const up = pal.up;
      const down = pal.down;
      const targetPrice = isLong ? entry + rr * Math.abs(entry - stop) : entry - rr * Math.abs(entry - stop);
      const stopPct = entry !== 0 ? ((stop - entry) / entry) * 100 : 0;
      const targetPct = entry !== 0 ? ((targetPrice - entry) / entry) * 100 : 0;
      const labelX = xMin + 5;
      const clampLabelY = (y: number) => Math.max(12, Math.min(H - 4, y));
      const midStopY = (yE + yS) / 2;
      const midTargetY = (yE + yT) / 2;
      const title = d.kind === "riskReward" ? "RISK / REWARD" : isLong ? "LONG" : "SHORT";
      return (
        <g key={d.id}>
          <rect x={xMin} y={Math.min(yE, yT)} width={xMax - xMin} height={Math.abs(yT - yE)} fill={withAlpha(up, fillA)} stroke={withAlpha(up, 0.55)} strokeWidth={0.9} strokeDasharray={dash ?? "4 3"} style={{ pointerEvents: "none" }} />
          <rect x={xMin} y={Math.min(yE, yS)} width={xMax - xMin} height={Math.abs(yS - yE)} fill={withAlpha(down, fillA + 0.02)} stroke={withAlpha(down, 0.6)} strokeWidth={0.9} strokeDasharray={dash ?? "4 3"} style={{ pointerEvents: "none" }} />
          {line(xMin, yE, xMax, yE, { color: pal.text, width: 1 })}
          <Label x={labelX} y={clampLabelY(yE - 4)} text={`${title} · Entry ${fmtPrice(entry)}`} color={pal.text} bg={pal.bg} />
          <Label x={labelX} y={clampLabelY(midStopY + 3)} text={`Stop ${fmtPrice(stop)} (${stopPct >= 0 ? "+" : ""}${stopPct.toFixed(2)}%)`} color={down} bg={pal.bg} />
          <Label x={labelX} y={clampLabelY(midTargetY + 3)} text={`Target ${fmtPrice(targetPrice)} (${targetPct >= 0 ? "+" : ""}${targetPct.toFixed(2)}%)`} color={up} bg={pal.bg} />
          <Label x={labelX} y={clampLabelY(Math.max(yE, yS, yT) + 13)} text={`R:R ${rr.toFixed(2)}${wrongSide ? " · stop on wrong side" : ""}`} color={wrongSide ? pal.warn : selected ? pal.accent : pal.muted} bg={pal.bg} size={9.5} />
          <rect x={xMin} y={Math.min(yE, yS, yT, H)} width={xMax - xMin} height={Math.max(8, Math.min(H, Math.max(yE, yS, yT)) - Math.min(yE, yS, yT))} {...fillHit} />
        </g>
      );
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
          {line(p0.x, p0.y, p1.x, p1.y, { color: col, width: sw, dash: dash ?? "3 3" })}
          {hitLine(p0.x, p0.y, p1.x, p1.y)}
          {anchorDot(p0.x, p0.y, "a")}
          {anchorDot(p1.x, p1.y, "b")}
          <rect x={bx} y={by} width={w} height={19} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(col, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <text x={bx + w / 2} y={by + 13} textAnchor="middle" fill={col} fontSize={10.5} fontWeight={700} fontFamily={MONO} style={{ pointerEvents: "none", userSelect: "none" }}>
            {text}
          </text>
        </g>
      );
    }

    case "priceRange": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const diff = p1.price - p0.price;
      const pct = p0.price !== 0 ? (diff / p0.price) * 100 : 0;
      const col = diff >= 0 ? pal.up : pal.down;
      const x = clampNum(p1.x, 4, W - 6);
      const text = `${diff >= 0 ? "+" : "−"}${fmtPrice(Math.abs(diff))} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`;
      const boxW = text.length * 6 + 14;
      const bx = x + boxW + 16 > W ? Math.max(4, x - boxW - 10) : x + 8;
      return (
        <g key={d.id}>
          {line(p0.x, p0.y, x, p0.y, { color: withAlpha(color, 0.6), width: 1, dash: "3 3" })}
          {line(x, p0.y, x, p1.y, { color: col, width: sw, dash })}
          {line(x - 7, p0.y, x + 7, p0.y, { color: col, width: 1.4 })}
          {line(x - 7, p1.y, x + 7, p1.y, { color: col, width: 1.4 })}
          {hitLine(x, p0.y, x, p1.y)}
          <Label x={x - 9} y={clampNum(p0.y - 4, 10, H - 4)} text={fmtPrice(p0.price)} color={textColor} anchor="end" bg={pal.bg} size={9.5} />
          <Label x={x - 9} y={clampNum(p1.y + 12, 10, H - 4)} text={fmtPrice(p1.price)} color={textColor} anchor="end" bg={pal.bg} size={9.5} />
          <rect x={bx} y={clampNum((p0.y + p1.y) / 2 - 10, 4, H - 24)} width={boxW} height={20} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(col, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <Label x={bx + boxW / 2} y={clampNum((p0.y + p1.y) / 2 + 3.5, 18, H - 7)} text={text} color={col} anchor="middle" bg={pal.surface2} size={10.5} weight={700} mono />
        </g>
      );
    }

    case "dateRange": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const bars = ctx.barsBetween(p0.time, p1.time);
      const y = clampNum(p1.y, 10, H - 10);
      const dur = `${bars} bar${bars === 1 ? "" : "s"} · ${fmtDuration(p1.time - p0.time)}`;
      const midX = (p0.x + p1.x) / 2;
      const boxW = dur.length * 6 + 14;
      return (
        <g key={d.id}>
          {line(p0.x, y, p1.x, y, { dash })}
          {line(p0.x, y - 8, p0.x, y + 8, { width: 1.4 })}
          {line(p1.x, y - 8, p1.x, y + 8, { width: 1.4 })}
          {hitLine(p0.x, y, p1.x, y)}
          <rect x={clampNum(midX - boxW / 2, 4, Math.max(4, W - boxW - 4))} y={clampNum(y - 30, 2, H - 26)} width={boxW} height={20} rx={5} fill={withAlpha(pal.surface2, 0.95)} stroke={withAlpha(color, 0.5)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <Label x={clampNum(midX, 4 + boxW / 2, W - 4 - boxW / 2)} y={clampNum(y - 16.5, 15, H - 11)} text={dur} color={textColor} anchor="middle" bg={pal.surface2} size={10} weight={700} mono />
          <Label x={clampNum(p0.x, 20, W - 20)} y={clampNum(y + 18, 12, H - 4)} text={fmtDate(p0.time)} color={textColor} anchor="middle" bg={pal.bg} size={9} />
          <Label x={clampNum(p1.x, 20, W - 20)} y={clampNum(y + 18, 12, H - 4)} text={fmtDate(p1.time)} color={textColor} anchor="middle" bg={pal.bg} size={9} />
        </g>
      );
    }

    case "datePriceRange": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const x = Math.min(p0.x, p1.x);
      const y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x);
      const hgt = Math.abs(p1.y - p0.y);
      const diff = p1.price - p0.price;
      const pct = p0.price !== 0 ? (diff / p0.price) * 100 : 0;
      const bars = ctx.barsBetween(p0.time, p1.time);
      const priceText = `${diff >= 0 ? "+" : "−"}${fmtPrice(Math.abs(diff))} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`;
      const dateText = `${bars} bar${bars === 1 ? "" : "s"} · ${fmtDuration(p1.time - p0.time)}`;
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={w} height={hgt} fill={withAlpha(color, fillA * 0.6)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          <rect x={x} y={y} width={w} height={hgt} {...fillHit} />
          <Label x={clampNum(x + w - 5, 50, W - 4)} y={clampNum(y + 14, 12, H - 4)} text={priceText} color={textColor} anchor="end" bg={pal.bg} size={10.5} weight={700} mono />
          <Label x={clampNum(x + w - 5, 50, W - 4)} y={clampNum(y + hgt - 6, 12, H - 4)} text={dateText} color={pal.muted} anchor="end" bg={pal.bg} size={9.5} />
          <Label x={clampNum(x + 5, 4, W - 40)} y={clampNum(y - 5, 10, H - 4)} text={fmtPrice(p0.price)} color={textColor} bg={pal.bg} size={9} />
          <Label x={clampNum(x + 5, 4, W - 40)} y={clampNum(y + hgt + 12, 10, H - 4)} text={fmtPrice(p1.price)} color={textColor} bg={pal.bg} size={9} />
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
      const hgt = Math.abs(p1.y - p0.y);
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={w} height={hgt} fill={withAlpha(color, fillA)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={x + 6} y={y + 14} text={d.text} color={textColor} bg={pal.bg} size={Math.max(9, fontSize - 1.5)} /> : null}
          <rect x={x} y={y} width={w} height={hgt} {...fillHit} />
        </g>
      );
    }

    case "rotatedRect": {
      if (pts.length < 3) return null;
      const c = rotatedRectCorners(pts[0]!, pts[1]!, pts[2]!);
      const poly = polygonPoints([c.base0, c.base1, c.top1, c.top0]);
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, fillA)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          <polygon points={poly} {...fillHit} />
        </g>
      );
    }

    case "circle": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const r = Math.max(1, Math.hypot(p1.x - p0.x, p1.y - p0.y));
      return (
        <g key={d.id}>
          <circle cx={p0.x} cy={p0.y} r={r} fill={withAlpha(color, fillA * 0.8)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          <circle cx={p0.x} cy={p0.y} r={r} {...fillHit} />
        </g>
      );
    }

    case "ellipse": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const rx = Math.max(1, Math.abs(p1.x - p0.x));
      const ry = Math.max(1, Math.abs(p1.y - p0.y));
      return (
        <g key={d.id}>
          <ellipse cx={p0.x} cy={p0.y} rx={rx} ry={ry} fill={withAlpha(color, fillA * 0.8)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          <ellipse cx={p0.x} cy={p0.y} rx={rx} ry={ry} {...fillHit} />
        </g>
      );
    }

    case "triangle": {
      if (pts.length < 3) return null;
      const poly = polygonPoints(pts.slice(0, 3));
      return (
        <g key={d.id}>
          <polygon points={poly} fill={withAlpha(color, fillA * 0.85)} stroke={color} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          <polygon points={poly} {...fillHit} />
        </g>
      );
    }

    case "polyline": {
      if (pts.length < 2) return null;
      const poly = polygonPoints(pts);
      return (
        <g key={d.id}>
          <polyline points={poly} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <polyline points={poly} fill="none" {...strokeHit} />
          {pts.slice(0, 40).map((p, i) => anchorDot(p.x, p.y, `v-${i}`))}
        </g>
      );
    }

    case "brush": {
      if (pts.length < 2) return null;
      const path = smoothBrushPath(pts);
      return (
        <g key={d.id}>
          <path d={path} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: "none" }} />
          <path d={path} fill="none" {...strokeHit} strokeWidth={14} />
        </g>
      );
    }

    case "arc": {
      if (pts.length < 3) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const p2 = pts[2]!;
      const arc = arcThroughPoints(p0, p1, p2);
      if (!arc) {
        return (
          <g key={d.id}>
            <polyline points={polygonPoints([p0, p1, p2])} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash ?? "4 3"} style={{ pointerEvents: "none" }} />
            <polyline points={polygonPoints([p0, p1, p2])} fill="none" {...strokeHit} />
          </g>
        );
      }
      const path = `M ${p0.x} ${p0.y} A ${arc.r} ${arc.r} 0 ${arc.largeArc} ${arc.sweep} ${p2.x} ${p2.y}`;
      return (
        <g key={d.id}>
          <path d={path} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <path d={path} fill="none" {...strokeHit} />
          {anchorDot(p1.x, p1.y, "mid")}
        </g>
      );
    }

    case "text": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const box = textBox(p.x, p.y, d.text?.trim() || "Text");
      const x = clampNum(box.bx, 2, Math.max(2, W - box.w - 4));
      const y = clampNum(box.by - 10, 2, Math.max(2, H - box.hgt - 2));
      return (
        <g key={d.id}>
          <rect x={x} y={y} width={box.w} height={box.hgt} rx={5} fill={withAlpha(pal.surface2, 0.94)} stroke={withAlpha(color, 0.65)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          {box.lines.map((ln, i) => (
            <text key={i} x={x + 9} y={y + 9 + fontSize + i * box.lineH} fill={textColor} fontSize={fontSize} fontWeight={600} fontFamily={SANS} style={{ pointerEvents: "none", userSelect: "none" }}>
              {ln}
            </text>
          ))}
          <rect x={x} y={y} width={box.w} height={box.hgt} rx={5} {...fillHit} />
        </g>
      );
    }

    case "anchoredText": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const box = textBox(p0.x, p0.y, d.text?.trim() || "Anchored text");
      const x = clampNum(box.bx, 2, Math.max(2, W - box.w - 4));
      const y = clampNum(box.by - 10, 2, Math.max(2, H - box.hgt - 2));
      const anchorX = clampNum(p1.x, x, x + box.w);
      const anchorY = clampNum(p1.y, y, y + box.hgt);
      return (
        <g key={d.id}>
          {line(anchorX, anchorY, p1.x, p1.y, { width: 1.2, opacity: 0.9 })}
          <circle cx={p1.x} cy={p1.y} r={3.2} fill={color} stroke={pal.bg} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <rect x={x} y={y} width={box.w} height={box.hgt} rx={4} fill={withAlpha(pal.surface2, 0.94)} stroke={withAlpha(color, 0.65)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          {box.lines.map((ln, i) => (
            <text key={i} x={x + 9} y={y + 9 + fontSize + i * box.lineH} fill={textColor} fontSize={fontSize} fontWeight={600} fontFamily={SANS} style={{ pointerEvents: "none", userSelect: "none" }}>
              {ln}
            </text>
          ))}
          <line x1={anchorX} y1={anchorY} x2={p1.x} y2={p1.y} {...strokeHit} />
          <rect x={x} y={y} width={box.w} height={box.hgt} rx={4} {...fillHit} />
        </g>
      );
    }

    case "note": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const lines = wrapText(d.text?.trim() || "Note", 24, 5);
      const w = 156;
      const hgt = Math.max(66, 34 + lines.length * (fontSize + 4));
      const x = clampNum(p.x - w / 2, 2, Math.max(2, W - w - 4));
      const y = clampNum(p.y - 16, 2, Math.max(2, H - hgt - 2));
      const fold = 12;
      return (
        <g key={d.id}>
          <path
            d={`M ${x} ${y} H ${x + w - fold} L ${x + w} ${y + fold} V ${y + hgt} H ${x} Z`}
            fill={withAlpha(color, Math.max(0.16, fillA))}
            stroke={withAlpha(color, 0.85)}
            strokeWidth={sw}
            strokeDasharray={dash}
            style={{ pointerEvents: "none" }}
          />
          <path d={`M ${x + w - fold} ${y} V ${y + fold} H ${x + w}`} fill="none" stroke={withAlpha(color, 0.85)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          {lines.map((ln, i) => (
            <text key={i} x={x + 9} y={y + 8 + fontSize + i * (fontSize + 4)} fill={textColor} fontSize={fontSize} fontWeight={500} fontFamily={SANS} style={{ pointerEvents: "none", userSelect: "none" }}>
              {ln}
            </text>
          ))}
          <rect x={x} y={y} width={w} height={hgt} {...fillHit} />
        </g>
      );
    }

    case "callout": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const box = textBox(p0.x, p0.y, d.text?.trim() || "Callout");
      const x = clampNum(box.bx - box.w / 2, 2, Math.max(2, W - box.w - 4));
      const y = clampNum(box.by - box.hgt - 10, 2, Math.max(2, H - box.hgt - 2));
      const cx = x + box.w / 2;
      const cy = y + box.hgt / 2;
      const dx = p1.x - cx;
      const dy = p1.y - cy;
      // Tail connects the box edge facing the anchor to the anchor point.
      const scale = Math.min(
        Math.abs(dx) > 1e-6 ? box.w / 2 / Math.abs(dx) : Infinity,
        Math.abs(dy) > 1e-6 ? box.hgt / 2 / Math.abs(dy) : Infinity,
      );
      const edge = Number.isFinite(scale) ? { x: cx + dx * scale, y: cy + dy * scale } : { x: cx, y: cy + box.hgt / 2 };
      const len = Math.hypot(dx, dy) || 1;
      const perp = { x: -dy / len, y: dx / len };
      const tail = polygonPoints([
        { x: edge.x + perp.x * 6, y: edge.y + perp.y * 6 },
        { x: edge.x - perp.x * 6, y: edge.y - perp.y * 6 },
        p1,
      ]);
      return (
        <g key={d.id}>
          <polygon points={tail} fill={withAlpha(color, Math.max(0.18, fillA * 1.4))} stroke={withAlpha(color, 0.85)} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <rect x={x} y={y} width={box.w} height={box.hgt} rx={6} fill={withAlpha(color, Math.max(0.14, fillA))} stroke={withAlpha(color, 0.9)} strokeWidth={sw} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
          {box.lines.map((ln, i) => (
            <text key={i} x={x + 9} y={y + 9 + fontSize + i * box.lineH} fill={textColor} fontSize={fontSize} fontWeight={600} fontFamily={SANS} style={{ pointerEvents: "none", userSelect: "none" }}>
              {ln}
            </text>
          ))}
          <polygon points={tail} {...fillHit} />
          <rect x={x} y={y} width={box.w} height={box.hgt} rx={6} {...fillHit} />
          <circle cx={p1.x} cy={p1.y} r={2.8} fill={color} style={{ pointerEvents: "none" }} />
        </g>
      );
    }

    case "priceLabel": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const text = d.text?.trim() || fmtPrice(p.price);
      const w = Math.max(46, text.length * fontSize * 0.6 + 16);
      const hgt = fontSize + 10;
      const x = Math.max(4, W - w - 2);
      const y = clampNum(p.y - hgt / 2, 2, Math.max(2, H - hgt - 2));
      return (
        <g key={d.id}>
          {line(clampNum(p.x, 0, W), p.y, x, p.y, { dash: dash ?? "3 3", opacity: 0.55, width: 1 })}
          <rect x={x} y={y} width={w} height={hgt} rx={3} fill={withAlpha(pal.surface2, 0.96)} stroke={color} strokeWidth={1.2} style={{ pointerEvents: "none" }} />
          <Label x={x + w / 2} y={y + hgt - 5} text={text} color={textColor} anchor="middle" bg={pal.surface2} size={fontSize} weight={700} mono />
          <rect x={x} y={y} width={w} height={hgt} rx={3} {...fillHit} />
          <circle cx={clampNum(p.x, 0, W)} cy={p.y} r={2.6} fill={color} style={{ pointerEvents: "none" }} />
        </g>
      );
    }

    case "arrowMarker": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const up = (d.extra?.arrowDir ?? "down") === "up";
      const x = p.x;
      const y = p.y;
      const wing = 13;
      const stem = 22;
      const tipY = up ? y + 2 : y - 2;
      const baseY = up ? y + wing : y - wing;
      const stemEnd = up ? tipY + stem : tipY - stem;
      const tri = polygonPoints([
        { x, y: tipY },
        { x: x - 6, y: baseY },
        { x: x + 6, y: baseY },
      ]);
      const label = d.text?.trim();
      return (
        <g key={d.id}>
          <line x1={x} y1={baseY} x2={x} y2={stemEnd} stroke={color} strokeWidth={3} strokeLinecap="round" style={{ pointerEvents: "none" }} />
          <polygon points={tri} fill={color} style={{ pointerEvents: "none" }} />
          {label ? <Label x={x + 10} y={clampNum(up ? y + 14 : y - 8, 10, H - 4)} text={label} color={textColor} bg={pal.bg} size={fontSize} /> : null}
          <rect x={x - 10} y={Math.min(tipY, stemEnd) - 2} width={20} height={Math.abs(stemEnd - tipY) + 6} {...fillHit} />
        </g>
      );
    }

    case "priceMarker": {
      if (pts.length < 1) return null;
      const p = pts[0]!;
      const text = d.text?.trim() || fmtPrice(p.price);
      const w = Math.max(44, text.length * fontSize * 0.6 + 18);
      const hgt = fontSize + 12;
      const x = clampNum(p.x + 8, 4, Math.max(4, W - w - 4));
      const y = clampNum(p.y - hgt / 2, 2, Math.max(2, H - hgt - 2));
      return (
        <g key={d.id}>
          <polygon points={polygonPoints([{ x, y: y + hgt / 2 - 5 }, { x, y: y + hgt / 2 + 5 }, { x: p.x, y: p.y }])} fill={color} style={{ pointerEvents: "none" }} />
          <rect x={x} y={y} width={w} height={hgt} rx={4} fill={withAlpha(pal.surface2, 0.96)} stroke={color} strokeWidth={1.2} style={{ pointerEvents: "none" }} />
          <Label x={x + w / 2} y={y + hgt - 6} text={text} color={textColor} anchor="middle" bg={pal.surface2} size={fontSize} weight={700} mono />
          <rect x={x} y={y} width={w} height={hgt} rx={4} {...fillHit} />
          <circle cx={p.x} cy={p.y} r={2.6} fill={color} style={{ pointerEvents: "none" }} />
        </g>
      );
    }

    default:
      return null;
  }
}
