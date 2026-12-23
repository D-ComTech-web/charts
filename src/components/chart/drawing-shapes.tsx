"use client";

import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { Drawing } from "@/store/chart";
import { withAlpha, type ChartPalette } from "./palette";
import { fmtPrice } from "@/lib/format";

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
}

function clipLine(p0: { x: number; y: number }, p1: { x: number; y: number }, W: number, H: number, tMinAllowed: number, tMaxAllowed: number): [number, number] | null {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  let t0 = tMinAllowed;
  let t1 = tMaxAllowed;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  if (clip(-dx, p0.x) && clip(dx, W - p0.x) && clip(-dy, p0.y) && clip(dy, H - p0.y) && t0 <= t1) return [t0, t1];
  return null;
}

function seg(p0: PxPoint, p1: PxPoint, W: number, H: number, mode: "segment" | "ray" | "extended"): { a: { x: number; y: number }; b: { x: number; y: number } } | null {
  if (mode === "segment") return { a: p0, b: p1 };
  const t = clipLine(p0, p1, W, H, mode === "ray" ? 0 : -1e6, 1e6);
  if (!t) return null;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  return { a: { x: p0.x + dx * t[0], y: p0.y + dy * t[0] }, b: { x: p0.x + dx * t[1], y: p0.y + dy * t[1] } };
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
  const h = (e: ReactPointerEvent<SVGElement>) => ctx.onShapePointerDown(e, d);
  const hitProps = { stroke: "transparent", strokeWidth: 16, fill: "none" as const, pointerEvents: (hit ? "stroke" : "none") as "stroke" | "none", onPointerDown: h, style: { cursor: hit ? "pointer" : "crosshair" } };
  const allHit = { fill: "transparent", pointerEvents: (hit ? "all" : "none") as "all" | "none", onPointerDown: h, style: { cursor: hit ? "pointer" : "crosshair" } };
  const baseLine = (x1: number, y1: number, x2: number, y2: number, extra: { strokeDasharray?: string; opacity?: number; width?: number } = {}) => (
    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={extra.width ?? sw} strokeDasharray={extra.strokeDasharray} opacity={extra.opacity ?? 1} strokeLinecap="round" style={{ pointerEvents: "none" }} />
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
        <line key="v" x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke={color} strokeWidth={sw} strokeLinecap="round" style={{ pointerEvents: "none" }} />,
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
          <line x1={0} y1={p.y} x2={W} y2={p.y} stroke={color} strokeWidth={sw} strokeDasharray="6 4" opacity={0.95} style={{ pointerEvents: "none" }} />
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
          <line x1={p.x} y1={0} x2={p.x} y2={H} stroke={color} strokeWidth={sw} strokeDasharray="4 4" opacity={0.9} style={{ pointerEvents: "none" }} />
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
          {baseLine(b0.x, b0.y, b1.x, b1.y, { strokeDasharray: "5 4" })}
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
          <rect x={x} y={y} width={w} height={hh} fill={withAlpha(color, 0.12)} stroke={color} strokeWidth={sw} style={{ pointerEvents: "none" }} />
          {d.text ? <Label x={x + 6} y={y + 14} text={d.text} color={color} bg={pal.bg} /> : null}
          <rect x={x} y={y} width={w} height={hh} stroke="transparent" strokeWidth={10} {...allHit} />
        </g>
      );
    }

    case "fib":
    case "fibExt": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const ratios = d.kind === "fib" ? [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] : [0, 0.618, 1, 1.272, 1.618, 2, 2.618];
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

    case "long":
    case "short": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const isLong = d.kind === "long";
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
      return (
        <g key={d.id}>
          {/* profit zone */}
          <rect x={xMin} y={Math.min(yE, yT)} width={xMax - xMin} height={Math.abs(yT - yE)} fill={withAlpha(up, 0.13)} stroke={withAlpha(up, 0.55)} strokeWidth={0.9} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />
          {/* loss zone */}
          <rect x={xMin} y={Math.min(yE, yS)} width={xMax - xMin} height={Math.abs(yS - yE)} fill={withAlpha(down, 0.15)} stroke={withAlpha(down, 0.6)} strokeWidth={0.9} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />
          <line x1={xMin} y1={yE} x2={xMax} y2={yE} stroke={pal.text} strokeWidth={1} style={{ pointerEvents: "none" }} />
          <Label x={labelX} y={clampLabelY(yE - 4)} text={`${isLong ? "LONG" : "SHORT"} · Entry ${fmtPrice(entry)}`} color={pal.text} bg={pal.bg} />
          <Label x={labelX} y={clampLabelY(midStopY + 3)} text={`Stop ${fmtPrice(stop)} (${stopPct >= 0 ? "+" : ""}${stopPct.toFixed(2)}%)`} color={down} bg={pal.bg} />
          <Label x={labelX} y={clampLabelY(midTargetY + 3)} text={`Target ${fmtPrice(targetPrice)} (${targetPct >= 0 ? "+" : ""}${targetPct.toFixed(2)}%)`} color={up} bg={pal.bg} />
          <Label x={labelX} y={clampLabelY(Math.max(yE, yS, yT) + 13)} text={`R:R ${rr.toFixed(2)}${wrongSide ? " · ⚠ stop on wrong side" : ""}`} color={wrongSide ? pal.warn : selected ? pal.accent : pal.muted} bg={pal.bg} size={9.5} />
          <rect x={xMin} y={Math.min(yE, yS, yT, H)} width={xMax - xMin} height={Math.max(8, Math.min(H, Math.max(yE, yS, yT)) - Math.min(yE, yS, yT))} {...allHit} />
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

    default:
      return null;
  }
}
