import type { ComponentType } from "react";
import type { DrawingTool } from "@/store/chart";
import { SLK_TOOL_GLYPHS } from "./slk-tool-glyphs";
import { SLK_UI_GLYPHS, type SlkUiGlyphName } from "./slk-ui-glyphs";

type IconProps = { size?: number; className?: string };

/**
 * Renders one of SLK Radar's own SVG glyphs verbatim (static markup captured from the live
 * chart workspace) scaled to `size` and inheriting the current text colour.
 */
export function SlkGlyph({ markup, size = 17, className }: { markup: string } & IconProps) {
  return (
    <span
      aria-hidden="true"
      className={["inline-flex shrink-0 [&_svg]:h-full [&_svg]:w-full", className].filter(Boolean).join(" ")}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

export function hasSlkToolGlyph(tool: DrawingTool): boolean {
  return tool === "icon" || Boolean(SLK_TOOL_GLYPHS[tool as Exclude<DrawingTool, "icon">]);
}

export function SlkToolGlyph({ tool, size = 17, className }: { tool: DrawingTool } & IconProps) {
  if (tool === "icon") return <SlkIconToolGlyph size={size} className={className} />;
  return <SlkGlyph markup={SLK_TOOL_GLYPHS[tool as Exclude<DrawingTool, "icon">]} size={size} className={className} />;
}

/** Drop-in component for places that render `<Icon size={n} />` from the chart tool icon map. */
export function slkToolIcon(tool: DrawingTool): ComponentType<IconProps> {
  function SlkIcon({ size = 17, className }: IconProps) {
    return <SlkToolGlyph tool={tool} size={size} className={className} />;
  }
  SlkIcon.displayName = `SlkIcon(${tool})`;
  return SlkIcon;
}

export function SlkUiGlyph({ name, size = 17, className }: { name: SlkUiGlyphName } & IconProps) {
  return <SlkGlyph markup={SLK_UI_GLYPHS[name]} size={size} className={className} />;
}

export function slkUiIcon(name: SlkUiGlyphName): ComponentType<IconProps> {
  function SlkUiIcon({ size = 17, className }: IconProps) {
    return <SlkUiGlyph name={name} size={size} className={className} />;
  }
  SlkUiIcon.displayName = `SlkUiIcon(${name})`;
  return SlkUiIcon;
}

/** SLK's rail button for the Icons tool shows the Twemoji beaming face image rather than a line glyph. */
export function SlkIconToolGlyph({ size = 17, className }: IconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/emoji/1f601.svg"
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={["shrink-0 select-none", className].filter(Boolean).join(" ")}
    />
  );
}
