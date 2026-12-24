"use client";

import { fmtPrice } from "@/lib/format";
import { colorWithOpacity } from "@/lib/indicator-style";
import type { VolumeProfileResult } from "@/lib/chart/volume-profile";
import type { ChartPalette } from "./palette";

export interface VolumeProfileOverlayProps {
  profile: VolumeProfileResult;
  xOfIndex: (index: number) => number | null;
  yOfPrice: (price: number) => number | null;
  colors: { histogram: string; poc: string; valueArea: string };
  opacity: number;
  lineWidth: number;
  lineStyle: "solid" | "dashed" | "dotted";
  palette: ChartPalette;
  H: number;
}

/**
 * Volume profile rendered on the SVG overlay (chosen over a Lightweight Charts
 * primitive so it shares the existing viewport/tick redraw and snapshot
 * compositing pipeline with drawings and SMC overlays).
 */
export function VolumeProfileOverlay({
  profile,
  xOfIndex,
  yOfPrice,
  colors,
  opacity,
  lineWidth,
  lineStyle,
  palette,
  H,
}: VolumeProfileOverlayProps) {
  if (!profile.supported || profile.bins.length === 0 || profile.pocPrice === null) return null;
  const xLeft = xOfIndex(profile.startIndex);
  const xRight = xOfIndex(profile.endIndex);
  if (xLeft === null || xRight === null) return null;
  const left = Math.min(xLeft, xRight);
  const right = Math.max(xLeft, xRight);
  const rangeWidth = Math.max(1, right - left);
  const barMax = Math.min(160, Math.max(20, rangeWidth * 0.34));
  const dash = lineStyle === "dashed" ? "5 4" : lineStyle === "dotted" ? "1 3" : undefined;

  const yPoc = yOfPrice(profile.pocPrice);
  const yVah = profile.vah !== null ? yOfPrice(profile.vah) : null;
  const yVal = profile.val !== null ? yOfPrice(profile.val) : null;

  const labelStyle = {
    fontSize: 9.5,
    fontWeight: 600,
    paintOrder: "stroke" as const,
    stroke: palette.bg,
    strokeWidth: 2.5,
    strokeLinejoin: "round" as const,
  };

  return (
    <g data-volume-profile="true" style={{ pointerEvents: "none" }} clipPath="none">
      {/* Histogram bars anchored at the left edge of the selected range */}
      {profile.bins.map((bin) => {
        const yHigh = yOfPrice(bin.priceHigh);
        const yLow = yOfPrice(bin.priceLow);
        if (yHigh === null || yLow === null) return null;
        const top = Math.min(yHigh, yLow);
        const height = Math.max(0.75, Math.abs(yLow - yHigh) - 0.5);
        if (top < -4 || top > H + 4) return null;
        const width = profile.maxBinVolume > 0 ? Math.max(0.5, (bin.volume / profile.maxBinVolume) * barMax) : 0;
        const alphaFactor = bin.kind === "hvn" ? 0.66 : bin.kind === "lvn" ? 0.16 : bin.inValueArea ? 0.46 : 0.26;
        return (
          <rect
            key={`vp-bin-${bin.index}`}
            x={left}
            y={top}
            width={width}
            height={height}
            fill={colorWithOpacity(colors.histogram, opacity * alphaFactor)}
            stroke={bin.kind === "hvn" ? colorWithOpacity(colors.poc, opacity * 0.35) : undefined}
            strokeWidth={bin.kind === "hvn" ? 0.75 : 0}
          />
        );
      })}

      {/* Value area high / low boundaries */}
      {yVah !== null ? (
        <line x1={left} y1={yVah} x2={right} y2={yVah} stroke={colorWithOpacity(colors.valueArea, opacity * 0.9)} strokeWidth={1} strokeDasharray={dash ?? "5 4"} />
      ) : null}
      {yVal !== null ? (
        <line x1={left} y1={yVal} x2={right} y2={yVal} stroke={colorWithOpacity(colors.valueArea, opacity * 0.9)} strokeWidth={1} strokeDasharray={dash ?? "5 4"} />
      ) : null}

      {/* Point of control */}
      {yPoc !== null ? (
        <line
          x1={left}
          y1={yPoc}
          x2={right}
          y2={yPoc}
          stroke={colorWithOpacity(colors.poc, opacity)}
          strokeWidth={Math.min(4, Math.max(1, lineWidth))}
          strokeDasharray={dash}
        />
      ) : null}

      {/* Labels offset to the right of the histogram bars */}
      {yVah !== null && profile.vah !== null ? (
        <text x={left + barMax + 4} y={yVah - 3} fill={colors.valueArea} {...labelStyle}>
          VAH {fmtPrice(profile.vah)}
        </text>
      ) : null}
      {yPoc !== null ? (
        <text x={left + barMax + 4} y={yPoc - 3} fill={colors.poc} {...labelStyle}>
          POC {fmtPrice(profile.pocPrice)}
        </text>
      ) : null}
      {yVal !== null && profile.val !== null ? (
        <text x={left + barMax + 4} y={yVal + 10} fill={colors.valueArea} {...labelStyle}>
          VAL {fmtPrice(profile.val)}
        </text>
      ) : null}

      {/* Range boundary rails */}
      <line x1={left} y1={0} x2={left} y2={H} stroke={colorWithOpacity(palette.muted, 0.15)} strokeWidth={1} />
      <line x1={right} y1={0} x2={right} y2={H} stroke={colorWithOpacity(palette.muted, 0.15)} strokeWidth={1} />
    </g>
  );
}
