"use client";

import type { ReactNode } from "react";
import { fmtCompact, fmtPrice } from "@/lib/format";
import type { VolumeProfileResult, VolumeProfileMode } from "@/lib/volume-profile";
import { withAlpha, type ChartPalette } from "./palette";

const MODE_LABEL: Record<VolumeProfileMode, string> = {
  visible: "Visible range",
  session: "UTC session",
  fixed: "Fixed range",
};

export interface VolumeProfileOverlayProps {
  profile: VolumeProfileResult;
  geom: { W: number; H: number };
  palette: ChartPalette;
  yOfPrice: (price: number) => number | null;
  mode: VolumeProfileMode;
  fixedBars: number;
}

export function VolumeProfileOverlay({ profile, geom, palette: pal, yOfPrice, mode, fixedBars }: VolumeProfileOverlayProps): ReactNode {
  const { W, H } = geom;
  const header = `Volume Profile · ${mode === "fixed" ? `${fixedBars} bars` : MODE_LABEL[mode]}`;
  const xRight = W - 6;
  const histW = Math.min(Math.max(64, W * 0.22), 190);
  const labelProps = { stroke: pal.bg, strokeWidth: 3, paintOrder: "stroke" as const, fontFamily: "ui-sans-serif, system-ui, sans-serif" };

  if (!profile.hasVolume) {
    return (
      <g data-volume-profile="empty" style={{ pointerEvents: "none" }}>
        <text x={xRight} y={14} textAnchor="end" fontSize={9.5} fontWeight={600} fill={pal.muted} {...labelProps}>
          {header} · no volume data
        </text>
      </g>
    );
  }

  const nodes: ReactNode[] = [];
  profile.rows.forEach((row, i) => {
    if (row.volume <= 0 || profile.maxVolume <= 0) return;
    const yHigh = yOfPrice(row.priceHigh);
    const yLow = yOfPrice(row.priceLow);
    if (yHigh === null || yLow === null) return;
    const yTop = Math.min(yHigh, yLow);
    const height = Math.max(1, Math.abs(yLow - yHigh) - 0.6);
    if (yTop + height < 0 || yTop > H) return;
    const barW = Math.max(1, (row.volume / profile.maxVolume) * histW);
    const fill = row.isPoc ? withAlpha(pal.accent, 0.62) : row.inValueArea ? withAlpha(pal.accent, 0.32) : withAlpha(pal.muted, 0.2);
    nodes.push(<rect key={`vp-${i}`} x={xRight - barW} y={yTop + 0.3} width={barW} height={height} fill={fill} rx={0.5} />);
  });

  const line = (price: number | null, color: string, dash: string | undefined, label: string, weight: number): ReactNode => {
    if (price === null) return null;
    const y = yOfPrice(price);
    if (y === null || y < -4 || y > H + 4) return null;
    return (
      <g key={label}>
        <line x1={xRight - histW} y1={y} x2={xRight} y2={y} stroke={color} strokeWidth={1} strokeDasharray={dash} opacity={0.9} />
        <text x={xRight - 2} y={Math.min(Math.max(10, y - 3), Math.max(10, H - 3))} textAnchor="end" fontSize={9} fontWeight={weight} fill={color} {...labelProps}>
          {label}
        </text>
      </g>
    );
  };

  nodes.push(line(profile.vah, pal.warn, "4 3", `VAH ${fmtPrice(profile.vah)}`, 600));
  nodes.push(line(profile.val, pal.warn, "4 3", `VAL ${fmtPrice(profile.val)}`, 600));
  nodes.push(line(profile.poc, pal.accent, undefined, `POC ${fmtPrice(profile.poc)}`, 700));

  return (
    <g data-volume-profile="true" style={{ pointerEvents: "none" }}>
      <rect x={xRight - histW} y={0} width={histW} height={H} fill="none" />
      <text x={xRight} y={14} textAnchor="end" fontSize={9.5} fontWeight={600} fill={pal.muted} {...labelProps}>
        {header} · {fmtCompact(profile.totalVolume)}
      </text>
      {nodes}
    </g>
  );
}
