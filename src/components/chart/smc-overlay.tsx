"use client";

import type { ReactNode } from "react";
import { fmtPrice } from "@/lib/format";
import type { Direction, StructureResult } from "@/lib/structure";
import type { Candle } from "@/lib/types";
import { withAlpha, type ChartPalette } from "./palette";

export interface SmcOverlaySettings {
  swings: boolean;
  labels: boolean;
  events: boolean;
  fvg: boolean;
  orderBlocks: boolean;
  liquidity: boolean;
  dealingRange: boolean;
}

export interface SmcOverlayProps {
  structure: StructureResult;
  candles: Candle[];
  geom: { W: number; H: number };
  palette: ChartPalette;
  settings: SmcOverlaySettings;
  xOfTime: (time: number) => number | null;
  yOfPrice: (price: number) => number | null;
}

const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const TRI_UP = "▲";
const TRI_DOWN = "▼";

function arrowFor(direction: Direction | undefined | null): string {
  return direction === "bearish" ? TRI_DOWN : TRI_UP;
}

interface PillProps {
  x: number;
  y: number;
  text: string;
  color: string;
  bg: string;
  anchor?: "start" | "middle" | "end";
  size?: number;
  border?: boolean;
}

/** Compact label chip that stays readable over candles, bands and the volume profile. */
function Pill({ x, y, text, color, bg, anchor = "start", size = 9, border = true }: PillProps) {
  const width = text.length * (size * 0.58) + 10;
  const height = size + 6;
  const left = anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x;
  return (
    <g style={{ pointerEvents: "none" }}>
      <rect
        x={left}
        y={y - height + 2}
        width={width}
        height={height}
        rx={4}
        fill={bg}
        stroke={border ? withAlpha(color, 0.45) : "none"}
        strokeWidth={0.8}
      />
      <text
        x={left + width / 2}
        y={y}
        textAnchor="middle"
        fontSize={size}
        fontWeight={700}
        letterSpacing={0.1}
        fill={color}
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        {text}
      </text>
    </g>
  );
}

function PivotLabel({ x, y, text, color, bg }: { x: number; y: number; text: string; color: string; bg: string }) {
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fontSize={9}
      fontWeight={700}
      fill={color}
      stroke={bg}
      strokeWidth={2.8}
      paintOrder="stroke"
      fontFamily="ui-sans-serif, system-ui, sans-serif"
      style={{ pointerEvents: "none", userSelect: "none" }}
    >
      {text}
    </text>
  );
}

export function SmcOverlay({ structure, candles, geom, palette: pal, settings, xOfTime, yOfPrice }: SmcOverlayProps): ReactNode {
  const { W, H } = geom;
  const nodes: ReactNode[] = [];
  const pillBg = withAlpha(pal.surface2, 0.92);
  const placedRightLabels: number[] = [];
  const placedSwingLabels: Array<{ x: number; y: number }> = [];
  const labelYFree = (y: number, placed: number[], gap = 12) => !placed.some((py) => Math.abs(py - y) < gap);
  const placeRightLabel = (y: number) => {
    if (labelYFree(y, placedRightLabels)) {
      placedRightLabels.push(y);
      return y;
    }
    for (const shift of [-12, 12, -24, 24]) {
      const candidate = clampNum(y + shift, 12, H - 2);
      if (labelYFree(candidate, placedRightLabels)) {
        placedRightLabels.push(candidate);
        return candidate;
      }
    }
    return null;
  };

  // -------------------------------------------------------------------------
  // Dealing range — premium / equilibrium / discount
  // -------------------------------------------------------------------------
  if (settings.dealingRange && Number.isFinite(structure.dealingRange.high) && Number.isFinite(structure.dealingRange.low)) {
    const yH = yOfPrice(structure.dealingRange.high);
    const yL = yOfPrice(structure.dealingRange.low);
    const yE = yOfPrice(structure.dealingRange.equilibrium);
    if (yH !== null && yL !== null && Math.abs(yL - yH) > 4) {
      const top = Math.min(yH, yL);
      const bot = Math.max(yH, yL);
      const eq = yE ?? (top + bot) / 2;
      const isDiscount = structure.dealingRange.zone === "discount";
      nodes.push(
        <g key="dr" style={{ pointerEvents: "none" }}>
          <rect x={0} y={top} width={W} height={Math.max(0, eq - top)} fill={withAlpha(pal.down, 0.065)} />
          <rect x={0} y={eq} width={W} height={Math.max(0, bot - eq)} fill={withAlpha(pal.up, 0.065)} />
          <line x1={0} y1={top} x2={W} y2={top} stroke={withAlpha(pal.down, 0.55)} strokeWidth={1} strokeDasharray="6 4" />
          <line x1={0} y1={bot} x2={W} y2={bot} stroke={withAlpha(pal.up, 0.55)} strokeWidth={1} strokeDasharray="6 4" />
          <line x1={0} y1={eq} x2={W} y2={eq} stroke={withAlpha(pal.muted, 0.5)} strokeWidth={1} strokeDasharray="2 4" />
          {top > 8 ? (
            <text x={W - 8} y={clampNum(top + 12, 12, H - 4)} textAnchor="end" fontSize={9} fontWeight={700} letterSpacing={0.4} fill={withAlpha(pal.down, 0.95)} style={{ pointerEvents: "none" }}>
              PREMIUM
            </text>
          ) : null}
          {bot < H - 4 ? (
            <text x={W - 8} y={clampNum(bot - 5, 12, H - 4)} textAnchor="end" fontSize={9} fontWeight={700} letterSpacing={0.4} fill={withAlpha(pal.up, 0.95)} style={{ pointerEvents: "none" }}>
              DISCOUNT
            </text>
          ) : null}
          <Pill
            x={8}
            y={clampNum(eq - 3, 12, H - 2)}
            text={`EQ ${fmtPrice(structure.dealingRange.equilibrium)}`}
            color={isDiscount ? pal.up : pal.down}
            bg={pillBg}
            anchor="start"
            size={8.5}
          />
        </g>,
      );
    }
  }

  // -------------------------------------------------------------------------
  // Liquidity pools — resting levels and recent wick sweeps
  // -------------------------------------------------------------------------
  if (settings.liquidity) {
    const pools = structure.liquidity.slice(-7);
    pools.forEach((p, i) => {
      const y = yOfPrice(p.price);
      const x0 = xOfTime(p.time);
      if (y === null || x0 === null || y < -6 || y > H + 6) return;
      const isHigh = p.kind === "equal_highs" || p.kind === "swing_high";
      const isEqual = p.kind === "equal_highs" || p.kind === "equal_lows";
      const col = isEqual ? pal.warn : pal.muted;
      const short = p.kind === "equal_highs" ? "EQH" : p.kind === "equal_lows" ? "EQL" : isHigh ? "LIQ H" : "LIQ L";

      if (p.state === "resting") {
        const x = Math.max(-2, x0);
        if (W - x < 30) return;
        const labelY = placeRightLabel(isHigh ? clampNum(y - 5, 12, H - 2) : clampNum(y + 12, 12, H - 2));
        nodes.push(
          <g key={`liq-${i}`} style={{ pointerEvents: "none" }}>
            <line x1={x} y1={y} x2={W} y2={y} stroke={withAlpha(col, 0.6)} strokeWidth={0.9} strokeDasharray="2 3" />
            <circle cx={x} cy={y} r={2.2} fill={withAlpha(col, 0.85)} />
            {labelY !== null ? <Pill x={W - 6} y={labelY} text={`${short} ${fmtPrice(p.price)}`} color={col} bg={pillBg} anchor="end" size={8.5} /> : null}
          </g>,
        );
      } else if (p.state === "swept" && p.sweptIndex !== null && p.sweptTime !== null && p.sweptIndex >= Math.max(0, candles.length - 14)) {
        const xs = xOfTime(p.sweptTime);
        if (xs === null || xs < -4 || xs > W + 4) return;
        const markerY = y;
        nodes.push(
          <g key={`sweep-${i}`} style={{ pointerEvents: "none" }}>
            <line x1={x0} y1={y} x2={xs} y2={y} stroke={withAlpha(pal.warn, 0.55)} strokeWidth={0.9} strokeDasharray="2 3" />
            <circle cx={xs} cy={markerY} r={5} fill="none" stroke={withAlpha(pal.warn, 0.95)} strokeWidth={1.2} />
            <line x1={xs - 3} y1={markerY - 3} x2={xs + 3} y2={markerY + 3} stroke={withAlpha(pal.warn, 0.95)} strokeWidth={1.1} />
            <line x1={xs + 3} y1={markerY - 3} x2={xs - 3} y2={markerY + 3} stroke={withAlpha(pal.warn, 0.95)} strokeWidth={1.1} />
            <Pill
              x={clampNum(xs, 26, W - 6)}
              y={isHigh ? clampNum(markerY - 9, 10, H - 2) : clampNum(markerY + 15, 10, H - 2)}
              text={`${short} sweep`}
              color={pal.warn}
              bg={pillBg}
              anchor="middle"
              size={8}
            />
          </g>,
        );
      }
    });
  }

  // -------------------------------------------------------------------------
  // Fair value gaps / inverse FVGs — fresh and partially filled zones
  // -------------------------------------------------------------------------
  if (settings.fvg) {
    const zones = structure.fvgs.filter((z) => z.state !== "filled").slice(-6);
    zones.forEach((z, i) => {
      const x0 = xOfTime(z.time);
      const yT = yOfPrice(z.top);
      const yB = yOfPrice(z.bottom);
      if (x0 === null || yT === null || yB === null) return;
      const x = Math.max(-2, x0);
      const w = W - x;
      if (w < 8) return;
      const bull = z.direction === "bullish";
      const col = bull ? pal.up : pal.down;
      const top = Math.min(yT, yB);
      const h = Math.abs(yB - yT);
      if (h < 1.5 || top + h < -4 || top > H + 4) return;
      const partial = z.state === "partially_filled";
      const filledH = h * (Math.min(100, Math.max(0, z.fillPct)) / 100);
      const penetrationY = bull ? top : top + (h - filledH);
      nodes.push(
        <g key={`fvg-${i}`} style={{ pointerEvents: "none" }}>
          <rect
            x={x}
            y={top}
            width={w}
            height={h}
            fill={withAlpha(col, partial ? 0.055 : 0.1)}
            stroke={withAlpha(col, z.kind === "iFVG" ? 0.42 : 0.58)}
            strokeWidth={0.9}
            strokeDasharray={z.kind === "iFVG" ? "3 3" : partial ? "6 3" : undefined}
          />
          {partial && filledH > 0.5 ? <rect x={x} y={penetrationY} width={w} height={filledH} fill={withAlpha(col, 0.12)} /> : null}
          {w >= 66 && h >= 14 ? (
            <Pill
              x={x + 5}
              y={clampNum(top + 12, 12, H - 2)}
              text={`${z.kind === "iFVG" ? "iFVG" : "FVG"} ${arrowFor(z.direction)}${partial ? ` ${z.fillPct.toFixed(0)}%` : ""}`}
              color={col}
              bg={pillBg}
              size={8.5}
            />
          ) : null}
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Order blocks and breakers — active (untested) blocks
  // -------------------------------------------------------------------------
  if (settings.orderBlocks) {
    const blocks = structure.orderBlocks.filter((o) => o.state === "active").slice(-5);
    blocks.forEach((o, i) => {
      const x0 = xOfTime(o.time);
      const yT = yOfPrice(o.top);
      const yB = yOfPrice(o.bottom);
      if (x0 === null || yT === null || yB === null) return;
      const x = Math.max(-2, x0);
      const w = W - x;
      if (w < 8) return;
      const bull = o.direction === "bullish";
      const col = o.kind === "Breaker" ? pal.warn : bull ? pal.up : pal.down;
      const top = Math.min(yT, yB);
      const h = Math.abs(yB - yT);
      if (h < 1.5 || top + h < -4 || top > H + 4) return;
      nodes.push(
        <g key={`ob-${i}`} style={{ pointerEvents: "none" }}>
          <rect
            x={x}
            y={top}
            width={w}
            height={h}
            fill={withAlpha(col, o.kind === "Breaker" ? 0.08 : 0.065)}
            stroke={withAlpha(col, 0.52)}
            strokeWidth={0.9}
            strokeDasharray={o.kind === "Breaker" ? "5 3" : undefined}
          />
          <rect x={x} y={top} width={2.4} height={h} fill={withAlpha(col, 0.85)} />
          {w >= 70 && h >= 14 ? (
            <Pill
              x={x + 6}
              y={clampNum(top + h - 5, 12, H - 2)}
              text={`${o.kind === "Breaker" ? "BRK" : "OB"} ${arrowFor(o.direction)}`}
              color={col}
              bg={pillBg}
              size={8.5}
            />
          ) : null}
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Structure events — BOS / CHoCH with origin level and break marker
  // -------------------------------------------------------------------------
  if (settings.events) {
    const events = structure.events.slice(-6);
    events.forEach((e, i) => {
      const y = yOfPrice(e.level);
      if (y === null || y < -6 || y > H + 6) return;
      const x2 = xOfTime(e.time);
      if (x2 === null) return;
      const originTime = e.originTime ?? candles[Math.max(0, e.index - 14)]?.time;
      const x1 = originTime !== undefined ? xOfTime(originTime) : null;
      const xa = clampNum(Math.min(x1 ?? x2 - 20, x2), -2, W);
      const xb = clampNum(Math.max(x1 ?? x2 - 20, x2), -2, W);
      const bull = e.direction === "bullish";
      const col = e.kind === "CHoCH" ? (bull ? pal.purple : pal.warn) : bull ? pal.up : pal.down;
      const markerY = clampNum(y, 2, H - 2);
      const tri = bull ? `${x2},${markerY - 5} ${x2 - 4},${markerY + 2} ${x2 + 4},${markerY + 2}` : `${x2},${markerY + 5} ${x2 - 4},${markerY - 2} ${x2 + 4},${markerY - 2}`;
      const baseLabelY = markerY < 22 ? clampNum(markerY + 17, 12, H - 2) : clampNum(markerY - 7, 12, H - 2);
      const anchor: "start" | "end" = x2 > W - 72 ? "end" : "start";
      const labelY = anchor === "end" ? (placeRightLabel(baseLabelY) ?? baseLabelY) : baseLabelY;
      nodes.push(
        <g key={`ev-${i}`} style={{ pointerEvents: "none" }}>
          {x1 !== null ? <circle cx={clampNum(x1, 0, W)} cy={markerY} r={2.2} fill={withAlpha(col, 0.85)} /> : null}
          <line
            x1={xa}
            y1={y}
            x2={xb}
            y2={y}
            stroke={withAlpha(col, 0.92)}
            strokeWidth={1.3}
            strokeDasharray={e.kind === "CHoCH" ? "4 3" : undefined}
            strokeLinecap="round"
          />
          <polygon points={tri} fill={col} />
          {xb - xa > 12 || e.kind === "CHoCH" ? (
            <Pill
              x={anchor === "end" ? clampNum(x2 + 4, 20, W - 4) : clampNum(x2 + 6, 4, W - 60)}
              y={labelY}
              text={`${e.kind} ${arrowFor(e.direction)}`}
              color={col}
              bg={pillBg}
              anchor={anchor}
              size={8.5}
            />
          ) : null}
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Swing pivots + labels (HH / HL / LH / LL / EQH / EQL)
  // -------------------------------------------------------------------------
  if (settings.swings) {
    const swings = structure.swings.slice(-20);
    swings.forEach((s, i) => {
      const x = xOfTime(s.time);
      const y = yOfPrice(s.price);
      if (x === null || y === null || x < -8 || x > W + 8 || y < -8 || y > H + 8) return;
      const isLow = s.kind === "low";
      const isEq = s.label === "EQH" || s.label === "EQL";
      const bullLabel = s.label === "HH" || s.label === "HL";
      const col = isEq ? pal.warn : bullLabel ? pal.up : pal.down;
      const lx = clampNum(x, 10, W - 10);
      const ly = clampNum(isLow ? y + 14 : y - 8, 10, H - 2);
      const showLabel =
        settings.labels && !placedSwingLabels.some((p) => Math.abs(p.x - lx) < 22 && Math.abs(p.y - ly) < 11);
      if (showLabel) placedSwingLabels.push({ x: lx, y: ly });
      nodes.push(
        <g key={`sw-${i}`} style={{ pointerEvents: "none" }}>
          <circle cx={x} cy={y} r={2.8} fill={withAlpha(col, 0.95)} />
          {isEq ? <circle cx={x} cy={y} r={5} fill="none" stroke={withAlpha(col, 0.45)} strokeWidth={0.9} /> : null}
          {showLabel ? <PivotLabel x={lx} y={ly} text={s.label} color={col} bg={pal.bg} /> : null}
        </g>,
      );
    });
  }

  return (
    <g data-smc-layer="true">
      {nodes}
    </g>
  );
}
