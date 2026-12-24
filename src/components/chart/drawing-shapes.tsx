"use client";

import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { Drawing } from "@/store/chart";
import { withAlpha, type ChartPalette } from "./palette";
import { fmtPrice } from "@/lib/format";
import {
  FIB_EXTENSION_RATIOS,
  FIB_RETRACEMENT_RATIOS,
  abcdRatios,
  clipLineT,
  dashArray,
  dateRangeStats,
  ellipseBox,
  fibChannelLines,
  fibTimeLines,
  pitchforkRays,
  priceRangeStats,
} from "@/lib/drawing-geometry";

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

    case "pitchfork": {
      if (pts.length < 3) return null;
      const [pivot, p1, p2] = pts as [PxPoint, PxPoint, PxPoint];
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

    case "fib":
    case "fibExt": {
      if (pts.length < 2) return null;
      const p0 = pts[0]!;
      const p1 = pts[1]!;
      const ratios = d.kind === "fib" ? FIB_RETRACEMENT_RATIOS : FIB_EXTENSION_RATIOS;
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
          <line x1={xMin} y1={yE} x2={xMax} y2={yE} stroke={pal.text} strokeWidth={1} strokeDasharray={dash} style={{ pointerEvents: "none" }} />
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

    default:
      return null;
  }
}
