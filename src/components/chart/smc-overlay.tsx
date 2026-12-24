"use client";

import type { ReactNode } from "react";
import { fmtPrice } from "@/lib/format";
import type { StructureResult } from "@/lib/structure";
import type { Candle } from "@/lib/types";
import type { SmcSettings } from "@/store/chart";
import { withAlpha, type ChartPalette } from "./palette";

interface SmcOverlayProps {
  structure: StructureResult;
  candles: Candle[];
  geom: { W: number; H: number };
  palette: ChartPalette;
  settings: SmcSettings;
  xOfTime: (time: number) => number | null;
  yOfPrice: (price: number) => number | null;
}

function pickColor(override: string, fallback: string): string {
  return override.trim() ? override.trim() : fallback;
}

/**
 * Deterministic SMC / ICT overlay. Every shape is drawn from the structure engine's
 * lifecycle-aware output — the overlay itself performs no market calculations beyond
 * price/time → pixel projection.
 */
export function SmcOverlay({ structure, candles, geom, palette: pal, settings, xOfTime, yOfPrice }: SmcOverlayProps) {
  const { W, H } = geom;
  const nodes: ReactNode[] = [];
  const n = candles.length;
  if (n === 0) return null;

  const bullCol = pickColor(settings.colors.bullish, pal.up);
  const bearCol = pickColor(settings.colors.bearish, pal.down);
  const zoneCol = pickColor(settings.colors.zone, pal.warn);
  const neutralCol = pickColor(settings.colors.neutral, pal.muted);
  const labels = settings.labels;

  const rightEdgeX = (startTime: number): number | null => {
    const x0 = xOfTime(startTime);
    if (x0 === null) return null;
    return Math.max(-2, x0);
  };

  // -------------------------------------------------------------------------
  // Kill zone session bands
  // -------------------------------------------------------------------------
  if (settings.killZones) {
    structure.killZones.slice(-8).forEach((k, i) => {
      const x1 = xOfTime(k.startTime);
      const x2 = xOfTime(k.endTime);
      if (x1 === null || x2 === null) return;
      const next = candles[k.lastIndex + 1];
      const xEnd = next ? xOfTime(next.time) : null;
      const xa = Math.max(-2, x1);
      const xb = Math.min(W, xEnd ?? x2 + 6);
      if (xb - xa < 2) return;
      const top = Math.max(0, yOfPrice(k.high) ?? 0);
      const bottom = Math.min(H, yOfPrice(k.low) ?? H);
      if (Math.abs(bottom - top) < 2) return;
      nodes.push(
        <g key={`kz-${k.id}-${i}`} style={{ pointerEvents: "none" }}>
          <rect x={xa} y={top} width={xb - xa} height={bottom - top} fill={withAlpha(zoneCol, k.complete ? 0.035 : 0.06)} stroke={withAlpha(zoneCol, 0.22)} strokeWidth={0.7} strokeDasharray="2 3" />
          {labels && xb - xa > 34 ? (
            <text x={xa + 3} y={Math.max(10, top - 3)} fontSize={8} fontWeight={700} fill={withAlpha(zoneCol, 0.9)} style={{ pointerEvents: "none" }}>
              {k.label}
            </text>
          ) : null}
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Dealing range: premium / equilibrium / discount + OTE
  // -------------------------------------------------------------------------
  if (settings.dealingRange && Number.isFinite(structure.dealingRange.high) && Number.isFinite(structure.dealingRange.low)) {
    const yH = yOfPrice(structure.dealingRange.high);
    const yL = yOfPrice(structure.dealingRange.low);
    const yE = yOfPrice(structure.dealingRange.equilibrium);
    if (yH !== null && yL !== null && Math.abs(yL - yH) > 4) {
      const top = Math.min(yH, yL);
      const bot = Math.max(yH, yL);
      const eq = yE ?? (top + bot) / 2;
      nodes.push(
        <g key="dr" style={{ pointerEvents: "none" }}>
          <rect x={0} y={top} width={W} height={Math.max(0, eq - top)} fill={withAlpha(bearCol, 0.045)} />
          <rect x={0} y={eq} width={W} height={Math.max(0, bot - eq)} fill={withAlpha(bullCol, 0.045)} />
          <line x1={0} y1={top} x2={W} y2={top} stroke={withAlpha(bearCol, 0.5)} strokeWidth={1} strokeDasharray="6 4" />
          <line x1={0} y1={bot} x2={W} y2={bot} stroke={withAlpha(bullCol, 0.5)} strokeWidth={1} strokeDasharray="6 4" />
          <line x1={0} y1={eq} x2={W} y2={eq} stroke={withAlpha(neutralCol, 0.45)} strokeWidth={1} strokeDasharray="2 4" />
          {labels ? (
            <>
              <text x={W - 6} y={top + 11} textAnchor="end" fontSize={9} fontWeight={700} fill={withAlpha(bearCol, 0.9)} style={{ pointerEvents: "none" }}>PREMIUM</text>
              <text x={W - 6} y={bot - 4} textAnchor="end" fontSize={9} fontWeight={700} fill={withAlpha(bullCol, 0.9)} style={{ pointerEvents: "none" }}>DISCOUNT</text>
              <text x={W - 6} y={eq - 3} textAnchor="end" fontSize={8.5} fontWeight={600} fill={withAlpha(neutralCol, 0.9)} style={{ pointerEvents: "none" }}>EQ {fmtPrice(structure.dealingRange.equilibrium)}</text>
            </>
          ) : null}
        </g>,
      );
    }
  }

  // -------------------------------------------------------------------------
  // Optimal trade entry band (works with or without the dealing range shading)
  // -------------------------------------------------------------------------
  if (settings.ote && structure.oteZone) {
    const o = structure.oteZone;
    const yT = yOfPrice(o.top);
    const yB = yOfPrice(o.bottom);
    if (yT !== null && yB !== null) {
      const topO = Math.min(yT, yB);
      const hO = Math.max(1.5, Math.abs(yB - yT));
      const col = o.direction === "bullish" ? bullCol : bearCol;
      nodes.push(
        <g key="ote" style={{ pointerEvents: "none" }}>
          <rect x={0} y={topO} width={W} height={hO} fill={withAlpha(col, 0.12)} stroke={withAlpha(col, 0.55)} strokeWidth={0.8} strokeDasharray="3 2" />
          {labels ? (
            <text x={6} y={topO + hO + 10} fontSize={8.5} fontWeight={700} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
              OTE 0.62–0.79 {o.direction === "bullish" ? "▲" : "▼"}
            </text>
          ) : null}
        </g>,
      );
    }
  }

  // -------------------------------------------------------------------------
  // Previous day / week / month levels
  // -------------------------------------------------------------------------
  if (settings.previousLevels) {
    const defs: Array<{ key: "day" | "week" | "month"; label: string }> = [
      { key: "day", label: "PD" },
      { key: "week", label: "PW" },
      { key: "month", label: "PM" },
    ];
    defs.forEach(({ key, label }) => {
      const lv = structure.previousLevels[key];
      if (!lv) return;
      const x0 = rightEdgeX(lv.appliesFromTime);
      if (x0 === null) return;
      const x = Math.min(W - 4, x0);
      const w = W - x;
      if (w < 8) return;
      const yHi = yOfPrice(lv.high);
      const yLo = yOfPrice(lv.low);
      const drawLevel = (y: number | null, name: string) => {
        if (y === null || y < -6 || y > H + 6) return;
        nodes.push(
          <g key={`prev-${key}-${name}`} style={{ pointerEvents: "none" }}>
            <line x1={x} y1={y} x2={W} y2={y} stroke={withAlpha(neutralCol, 0.5)} strokeWidth={0.9} strokeDasharray="5 3" />
            {labels && w > 64 ? (
              <text x={x + 4} y={y - 2} fontSize={8} fontWeight={700} fill={withAlpha(neutralCol, 0.95)} style={{ pointerEvents: "none" }}>
                {label}
                {name} {fmtPrice(name === "H" ? lv.high : lv.low)}
              </text>
            ) : null}
          </g>,
        );
      };
      drawLevel(yHi, "H");
      drawLevel(yLo, "L");
    });
  }

  // -------------------------------------------------------------------------
  // Previous session highs / lows
  // -------------------------------------------------------------------------
  if (settings.sessionLevels) {
    const lastIdx = structure.killZones.length > 0 ? Math.max(0, structure.killZones[0]!.firstIndex - 80) : Math.max(0, n - 80);
    const x0 = xOfTime(candles[lastIdx]?.time ?? candles[0]!.time);
    if (x0 !== null) {
      const x = Math.max(0, x0);
      structure.sessionLevels.forEach((s) => {
        const yH = yOfPrice(s.high);
        const yL = yOfPrice(s.low);
        const col = s.zone === "nyAm" || s.zone === "nyPm" ? zoneCol : neutralCol;
        [yH, yL].forEach((y, idx) => {
          if (y === null || y < -4 || y > H + 4) return;
          nodes.push(
            <g key={`sl-${s.zone}-${idx}`} style={{ pointerEvents: "none" }}>
              <line x1={x} y1={y} x2={W} y2={y} stroke={withAlpha(col, 0.4)} strokeWidth={0.8} strokeDasharray="1 3" />
              {labels ? (
                <text x={W - 6} y={idx === 0 ? y - 3 : y + 9} textAnchor="end" fontSize={7.8} fontWeight={600} fill={withAlpha(col, 0.9)} style={{ pointerEvents: "none" }}>
                  {s.label} {idx === 0 ? "H" : "L"}
                </text>
              ) : null}
            </g>,
          );
        });
      });
    }
  }

  // -------------------------------------------------------------------------
  // Opening ranges
  // -------------------------------------------------------------------------
  if (settings.openingRanges) {
    structure.openingRanges.slice(-2).forEach((o) => {
      const x1 = xOfTime(o.startTime);
      const next = candles[o.lastIndex + 1];
      const x2 = (next ? xOfTime(next.time) : null) ?? xOfTime(o.endTime);
      const yH = yOfPrice(o.high);
      const yL = yOfPrice(o.low);
      if (x1 === null || x2 === null || yH === null || yL === null) return;
      const xa = Math.max(-2, x1);
      if (xa > W || x2 < 0) return;
      // Keep short windows (e.g. one bar on a high timeframe) visible and labelable.
      const xb = Math.min(W, Math.max(x2, xa + 18));
      const top = Math.min(yH, yL);
      const h = Math.max(1.5, Math.abs(yL - yH));
      nodes.push(
        <g key={`or-${o.id}`} style={{ pointerEvents: "none" }}>
          <rect x={xa} y={top} width={Math.max(2, xb - xa)} height={h} fill={withAlpha(pal.accent, 0.06)} stroke={withAlpha(pal.accent, 0.5)} strokeWidth={0.8} />
          {labels && xb - xa > 14 ? (
            <text x={xa + 3} y={top - 3} fontSize={8} fontWeight={700} fill={withAlpha(pal.accent, 0.95)} style={{ pointerEvents: "none" }}>
              OR
            </text>
          ) : null}
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Fair value gaps, inverse FVGs, liquidity voids, consequent encroachment
  // -------------------------------------------------------------------------
  const showGapZones = settings.fvg || settings.fvgMidpoint;
  const drawZones = structure.fvgs.filter((z) => {
    if (z.state === "invalidated" || z.state === "mitigated") {
      if (!(z.state === "mitigated" && z.isVoid && settings.liquidityVoids)) return false;
    }
    if (showGapZones) return true;
    return settings.liquidityVoids && z.isVoid;
  });

  drawZones.slice(-8).forEach((z, i) => {
    const x0 = xOfTime(candles[z.index]?.time ?? z.time);
    const yT = yOfPrice(z.top);
    const yB = yOfPrice(z.bottom);
    if (x0 === null || yT === null || yB === null) return;
    const x = Math.max(-2, x0);
    const w = W - x;
    if (w < 6) return;
    const bull = z.direction === "bullish";
    const col = bull ? bullCol : bearCol;
    const top = Math.min(yT, yB);
    const h = Math.max(1, Math.abs(yB - yT));
    if (Math.max(top, top + h) < 0 || Math.min(top, top + h) > H) return;
    const partial = z.state === "partially_mitigated";
    const isVoid = z.isVoid && settings.liquidityVoids;
    nodes.push(
      <g key={`fvg-${z.id}-${i}`} style={{ pointerEvents: "none" }}>
        <rect
          x={x}
          y={top}
          width={w}
          height={h}
          fill={withAlpha(col, partial ? 0.05 : isVoid ? 0.11 : 0.085)}
          stroke={withAlpha(col, partial ? 0.3 : 0.42)}
          strokeWidth={0.8}
          strokeDasharray={z.kind === "iFVG" ? "3 3" : isVoid ? "1 3" : undefined}
        />
        {settings.fvgMidpoint ? (
          <line x1={x} y1={top + h / 2} x2={x + w} y2={top + h / 2} stroke={withAlpha(col, 0.65)} strokeWidth={0.8} strokeDasharray="2 2" />
        ) : null}
        {labels && w > 74 ? (
          <text x={x + 4} y={top + 10} fontSize={8.5} fontWeight={700} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
            {z.kind === "iFVG" ? "iFVG" : "FVG"}
            {isVoid ? " VOID" : ""} {bull ? "▲" : "▼"}
            {partial ? ` ${Math.round(z.filledPct)}%` : ""}
          </text>
        ) : null}
      </g>,
    );
  });

  // -------------------------------------------------------------------------
  // Supply / demand zones
  // -------------------------------------------------------------------------
  if (settings.supplyDemand) {
    structure.supplyDemand
      .filter((z) => z.state === "active" || z.state === "partially_mitigated")
      .slice(-6)
      .forEach((z, i) => {
        const x0 = xOfTime(candles[z.index]?.time ?? z.time);
        const yT = yOfPrice(z.top);
        const yB = yOfPrice(z.bottom);
        if (x0 === null || yT === null || yB === null) return;
        const x = Math.max(-2, x0);
        const w = W - x;
        if (w < 6) return;
        const col = z.direction === "bullish" ? bullCol : bearCol;
        const top = Math.min(yT, yB);
        const h = Math.max(1, Math.abs(yB - yT));
        nodes.push(
          <g key={`sd-${z.id}-${i}`} style={{ pointerEvents: "none" }}>
            <rect x={x} y={top} width={w} height={h} fill={withAlpha(col, 0.045)} stroke={withAlpha(col, 0.4)} strokeWidth={0.9} strokeDasharray="1 2" />
            {labels && w > 82 ? (
              <text x={x + 4} y={top + h - 4} fontSize={8.2} fontWeight={700} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
                {z.kind === "demand" ? "DEMAND" : "SUPPLY"} {z.direction === "bullish" ? "▲" : "▼"}
              </text>
            ) : null}
          </g>,
        );
      });
  }

  // -------------------------------------------------------------------------
  // Order blocks, breakers, mitigation blocks, retests
  // -------------------------------------------------------------------------
  if (settings.orderBlocks || settings.mitigationBlocks) {
    structure.orderBlocks
      .filter((o) => o.state === "active" || o.state === "partially_mitigated")
      .filter((o) => settings.orderBlocks || o.mitigationBlock)
      .slice(-6)
      .forEach((o, i) => {
        const x0 = xOfTime(candles[o.index]?.time ?? o.time);
        const yT = yOfPrice(o.top);
        const yB = yOfPrice(o.bottom);
        if (x0 === null || yT === null || yB === null) return;
        const x = Math.max(-2, x0);
        const w = W - x;
        if (w < 6) return;
        const bull = o.direction === "bullish";
        const col = o.kind === "Breaker" ? zoneCol : bull ? bullCol : bearCol;
        const top = Math.min(yT, yB);
        const h = Math.max(1, Math.abs(yB - yT));
        if (Math.max(top, top + h) < 0 || Math.min(top, top + h) > H) return;
        const tag = o.kind === "Breaker" ? "BREAKER" : o.mitigationBlock && settings.mitigationBlocks ? "MB" : "OB";
        nodes.push(
          <g key={`ob-${o.id}-${i}`} style={{ pointerEvents: "none" }}>
            <rect x={x} y={top} width={w} height={h} fill={withAlpha(col, 0.06)} stroke={withAlpha(col, 0.42)} strokeWidth={0.9} />
            {labels && w > 86 ? (
              <text x={x + 4} y={top + h - 4} fontSize={8.5} fontWeight={700} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
                {tag} {bull ? "▲" : "▼"}
                {o.kind === "Breaker" && o.retests > 0 ? ` ×${o.retests}` : ""}
              </text>
            ) : null}
            {o.kind === "Breaker" && o.retestIndex !== null
              ? (() => {
                  const xr = xOfTime(candles[o.retestIndex]?.time ?? o.retestTime ?? o.time);
                  const yr = yOfPrice((o.top + o.bottom) / 2);
                  if (xr === null || yr === null || xr < -4 || xr > W + 4) return null;
                  return (
                    <g>
                      <circle cx={xr} cy={yr} r={3.2} fill="none" stroke={withAlpha(zoneCol, 0.9)} strokeWidth={1.1} />
                      <circle cx={xr} cy={yr} r={1} fill={zoneCol} />
                    </g>
                  );
                })()
              : null}
          </g>,
        );
      });
  }

  // -------------------------------------------------------------------------
  // Liquidity pools, equal-high/low clusters, wick sweeps
  // -------------------------------------------------------------------------
  if (settings.liquidity) {
    structure.liquidity.slice(-12).forEach((p, i) => {
      const y = yOfPrice(p.price);
      const x0 = xOfTime(candles[p.index]?.time ?? p.time);
      if (y === null || x0 === null || y < -4 || y > H + 4) return;
      const isHigh = p.kind === "equal_highs" || p.kind === "swing_high";
      const equal = p.kind === "equal_highs" || p.kind === "equal_lows";
      const col = equal ? zoneCol : neutralCol;
      if (!p.swept) {
        const x = Math.max(-2, x0);
        const short = p.kind === "equal_highs" ? "EQH" : p.kind === "equal_lows" ? "EQL" : isHigh ? "BSL" : "SSL";
        nodes.push(
          <g key={`liq-${p.id}-${i}`} style={{ pointerEvents: "none" }}>
            <line x1={x} y1={y} x2={W} y2={y} stroke={withAlpha(col, 0.55)} strokeWidth={0.9} strokeDasharray="2 3" />
            {labels && W - x > 56 ? (
              <text x={x + 4} y={isHigh ? y - 3 : y + 10} fontSize={8.5} fontWeight={600} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
                {short}
                {equal && p.touches > 2 ? ` ×${p.touches}` : ""} {fmtPrice(p.price)}
              </text>
            ) : null}
          </g>,
        );
      } else if (p.sweptTime !== null && p.sweptIndex !== null && p.sweptBy === "wick" && p.sweptIndex >= Math.max(0, n - 12)) {
        const xs = xOfTime(candles[p.sweptIndex]?.time ?? p.sweptTime);
        if (xs === null) return;
        nodes.push(
          <g key={`sweep-${p.id}-${i}`} style={{ pointerEvents: "none" }}>
            <circle cx={xs} cy={y} r={4} fill="none" stroke={withAlpha(zoneCol, 0.9)} strokeWidth={1.2} />
            <line x1={xs - 3} y1={y - 3} x2={xs + 3} y2={y + 3} stroke={withAlpha(zoneCol, 0.9)} strokeWidth={1.1} />
            <line x1={xs + 3} y1={y - 3} x2={xs - 3} y2={y + 3} stroke={withAlpha(zoneCol, 0.9)} strokeWidth={1.1} />
          </g>,
        );
      }
    });
  }

  // -------------------------------------------------------------------------
  // Displacement candles
  // -------------------------------------------------------------------------
  if (settings.displacement) {
    structure.displacements.slice(-6).forEach((d, i) => {
      const c = candles[d.index];
      if (!c) return;
      const x = xOfTime(c.time);
      const y = yOfPrice(d.direction === "bullish" ? c.high : c.low);
      if (x === null || y === null || y < -8 || y > H + 8) return;
      const col = d.direction === "bullish" ? bullCol : bearCol;
      const dir = d.direction === "bullish" ? 1 : -1;
      nodes.push(
        <g key={`disp-${d.index}-${i}`} style={{ pointerEvents: "none" }}>
          <path d={`M ${x} ${y + dir * 9} L ${x - 4} ${y + dir * 16} L ${x + 4} ${y + dir * 16} Z`} fill={withAlpha(col, 0.9)} />
          {labels ? (
            <text x={x} y={y + dir * 25} textAnchor="middle" fontSize={7.6} fontWeight={700} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
              DISP {d.ratio.toFixed(1)}×
            </text>
          ) : null}
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Inducement markers
  // -------------------------------------------------------------------------
  if (settings.inducement) {
    structure.inducements.slice(-6).forEach((idm, i) => {
      const y = yOfPrice(idm.price);
      const x = xOfTime(candles[idm.swingIndex]?.time ?? idm.time);
      const xs = xOfTime(candles[idm.sweepIndex]?.time ?? idm.sweepTime);
      if (y === null || x === null || xs === null) return;
      if (y < -4 || y > H + 4) return;
      const col = idm.direction === "bullish" ? bullCol : bearCol;
      nodes.push(
        <g key={`idm-${idm.id}-${i}`} style={{ pointerEvents: "none" }}>
          <line x1={Math.max(0, x)} y1={y} x2={Math.min(W, xs)} y2={y} stroke={withAlpha(col, 0.5)} strokeWidth={0.8} strokeDasharray="2 2" />
          <circle cx={Math.min(W, xs)} cy={y} r={2.4} fill={withAlpha(col, 0.95)} />
          {labels ? (
            <text x={Math.min(W - 4, xs + 5)} y={y - 3} fontSize={7.8} fontWeight={700} fill={withAlpha(col, 0.95)} style={{ pointerEvents: "none" }}>
              IDM
            </text>
          ) : null}
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Internal structure: minor swings & internal BOS/CHoCH
  // -------------------------------------------------------------------------
  if (settings.internalStructure) {
    structure.internalEvents.slice(-4).forEach((e, i) => {
      const y = yOfPrice(e.level);
      const x1 = xOfTime(candles[Math.max(0, e.index - 10)]?.time ?? e.time);
      const x2 = xOfTime(e.time);
      if (y === null || x1 === null || x2 === null || y < -2 || y > H + 2) return;
      const bull = e.direction === "bullish";
      const col = e.kind === "CHoCH" ? (bull ? pal.purple : zoneCol) : bull ? bullCol : bearCol;
      const xa = Math.max(0, Math.min(x1, x2));
      const xb = Math.min(W, Math.max(x1, x2));
      nodes.push(
        <g key={`int-ev-${e.index}-${i}`} style={{ pointerEvents: "none" }}>
          <line x1={xa} y1={y} x2={xb} y2={y} stroke={withAlpha(col, 0.55)} strokeWidth={0.8} strokeDasharray="2 3" />
          {labels && xb - xa > 20 ? (
            <text x={Math.min(W - 6, xb)} y={y + (bull ? 9 : -3)} textAnchor="end" fontSize={7.4} fontWeight={700} fill={withAlpha(col, 0.85)} style={{ pointerEvents: "none" }}>
              i{e.kind === "CHoCH" ? "CHoCH" : "BOS"}
            </text>
          ) : null}
        </g>,
      );
    });
    structure.internalSwings.slice(-24).forEach((s, i) => {
      const x = xOfTime(s.time);
      const y = yOfPrice(s.price);
      if (x === null || y === null || x < -6 || x > W + 6 || y < -6 || y > H + 6) return;
      const col = s.kind === "high" ? neutralCol : neutralCol;
      nodes.push(
        <g key={`int-sw-${s.index}-${i}`} style={{ pointerEvents: "none" }}>
          <circle cx={x} cy={y} r={1.3} fill={withAlpha(col, 0.75)} />
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // External structure events (BOS / CHoCH)
  // -------------------------------------------------------------------------
  if (settings.events) {
    structure.events.slice(-6).forEach((e, i) => {
      const y = yOfPrice(e.level);
      const x1 = xOfTime(candles[Math.max(0, e.index - 14)]?.time ?? e.time);
      const x2 = xOfTime(e.time);
      if (y === null || x1 === null || x2 === null || y < -2 || y > H + 2) return;
      const bull = e.direction === "bullish";
      const col = e.kind === "CHoCH" ? (bull ? pal.purple : zoneCol) : bull ? bullCol : bearCol;
      const xa = Math.max(0, Math.min(x1, x2));
      const xb = Math.min(W, Math.max(x1, x2));
      nodes.push(
        <g key={`ev-${e.index}-${i}`} style={{ pointerEvents: "none" }}>
          <line x1={xa} y1={y} x2={xb} y2={y} stroke={withAlpha(col, 0.9)} strokeWidth={1.2} strokeDasharray={e.kind === "CHoCH" ? "4 3" : undefined} />
          <circle cx={xb} cy={y} r={2.6} fill={col} />
          {labels && xb - xa > 18 ? (
            <text x={Math.min(xb - 6, W - 8)} y={y - 4} textAnchor="end" fontSize={8.8} fontWeight={700} fill={col} style={{ pointerEvents: "none" }}>
              {e.kind === "CHoCH" ? "CHoCH" : "BOS"} {bull ? "▲" : "▼"}
            </text>
          ) : null}
        </g>,
      );
    });
  }

  // -------------------------------------------------------------------------
  // External swing markers + labels (HH / HL / LH / LL / EQH / EQL)
  // -------------------------------------------------------------------------
  if (settings.swings) {
    structure.swings.slice(-20).forEach((s, i) => {
      const x = xOfTime(s.time);
      const y = yOfPrice(s.price);
      if (x === null || y === null || x < -8 || x > W + 8 || y < -8 || y > H + 8) return;
      const isLow = s.kind === "low";
      const isEq = s.label === "EQH" || s.label === "EQL";
      const bullLabel = s.label === "HH" || s.label === "HL";
      const col = isEq ? zoneCol : bullLabel ? bullCol : bearCol;
      nodes.push(
        <g key={`sw-${s.index}-${i}`} style={{ pointerEvents: "none" }}>
          <circle cx={x} cy={y} r={2.6} fill={withAlpha(col, 0.95)} />
          {labels ? (
            <text
              x={x}
              y={isLow ? y + 13 : y - 7}
              textAnchor="middle"
              fontSize={8.8}
              fontWeight={700}
              fill={col}
              stroke={pal.bg}
              strokeWidth={2.6}
              paintOrder="stroke"
              style={{ pointerEvents: "none" }}
            >
              {s.label}
            </text>
          ) : null}
        </g>,
      );
    });
  }

  return <g data-smc-layer="true">{nodes}</g>;
}
