import type { ComponentType } from "react";
import type { DrawingTool } from "@/store/chart";

/**
 * SLK Radar's own 28×28 rail and menu glyphs for the Long / Short position tools,
 * copied verbatim from the live chart workspace (`charts.slkradar.com`) so the rail,
 * flyouts, favourites and object tree use the same icons instead of generic arrows.
 */
const SLK_GLYPH_PATHS: Partial<Record<DrawingTool, string[]>> = {
  long: ["M4.5 4.5H23.5V17.5H4.5ZM4.5 17.5V23.5H23.5V17.5", "M9.5 13.5L14.5 8.5L19.5 13.5M14.5 8.5V14.5"],
  short: ["M4.5 4.5H23.5V10.5H4.5ZM4.5 10.5V23.5H23.5V10.5", "M9.5 14.5L14.5 19.5L19.5 14.5M14.5 19.5V13.5"],
};

export function hasSlkToolGlyph(tool: DrawingTool): boolean {
  return Boolean(SLK_GLYPH_PATHS[tool]);
}

export function SlkToolGlyph({ tool, size = 17, className }: { tool: DrawingTool; size?: number; className?: string }) {
  const paths = SLK_GLYPH_PATHS[tool];
  if (!paths) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

type ToolIconProps = { size?: number; className?: string };

/** Drop-in component for places that render `<Icon size={n} />` from the chart tool icon map. */
export function slkToolIcon(tool: DrawingTool): ComponentType<ToolIconProps> {
  function SlkIcon({ size = 17, className }: ToolIconProps) {
    return <SlkToolGlyph tool={tool} size={size} className={className} />;
  }
  SlkIcon.displayName = `SlkIcon(${tool})`;
  return SlkIcon;
}
