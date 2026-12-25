import { describe, expect, it } from "vitest";
import {
  SLK_DEFAULT_ICON_GLYPH,
  SLK_EMOJIS,
  SLK_EMOJI_CATEGORIES,
  SLK_ICONS,
  SLK_ICON_CATEGORIES,
  encodeEmojiGlyph,
  encodeIconGlyph,
  iconGlyphLabel,
  parseIconGlyph,
  recentEmojiGlyphs,
  recentIconGlyphs,
  searchSlkGlyphs,
  SLK_RECENTS_ICON,
} from "./slk-glyphs";

describe("SLK Emojis and icons picker data", () => {
  it("carries SLK's full emoji catalogue (244 emojis in 8 categories)", () => {
    expect(SLK_EMOJI_CATEGORIES.map((c) => c.label)).toEqual([
      "Smileys & people",
      "Animals & nature",
      "Food & drink",
      "Activities",
      "Travel & places",
      "Objects",
      "Symbols",
      "Flags",
    ]);
    expect(SLK_EMOJIS).toHaveLength(244);
    expect(new Set(SLK_EMOJIS.map((e) => e.id)).size).toBe(244);
    for (const cat of SLK_EMOJI_CATEGORIES) expect(cat.icon).toMatch(/^\/emoji\/.+\.svg$/);
  });

  it("carries SLK's 120 icon glyphs in 5 categories with inline SVG markup", () => {
    expect(SLK_ICON_CATEGORIES.map((c) => c.label)).toEqual([
      "Gestures & smileys",
      "Symbols & flags",
      "Nature",
      "Currency & charts",
      "Objects",
    ]);
    expect(SLK_ICONS).toHaveLength(120);
    expect(new Set(SLK_ICONS.map((i) => i.id)).size).toBe(120);
    for (const icon of SLK_ICONS) {
      expect(icon.markup).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/);
      expect(icon.markup).toContain("currentColor");
    }
    for (const cat of SLK_ICON_CATEGORIES) expect(cat.icon).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/);
  });

  it("round-trips encoded emoji and icon glyphs", () => {
    const emoji = parseIconGlyph(encodeEmojiGlyph("1f601"));
    expect(emoji).toMatchObject({ kind: "emoji", id: "1f601", label: "Beaming face", src: "/emoji/1f601.svg" });

    const icon = parseIconGlyph(encodeIconGlyph("thumbs-up"));
    expect(icon.kind).toBe("icon");
    if (icon.kind === "icon") {
      expect(icon.label).toBe("Thumbs up");
      expect(icon.markup).toContain("<path");
    }
    expect(iconGlyphLabel(encodeIconGlyph("rocket"))).toBe("Rocket");
  });

  it("keeps legacy unicode glyphs and unknown ids as plain text", () => {
    expect(parseIconGlyph("\u25B2")).toEqual({ kind: "text", text: "\u25B2", label: "\u25B2" });
    expect(parseIconGlyph("emoji:not-a-codepoint")).toEqual({ kind: "text", text: "emoji:not-a-codepoint", label: "emoji:not-a-codepoint" });
    expect(parseIconGlyph(undefined)).toEqual({ kind: "text", text: "\u25C9", label: "\u25C9" });
  });

  it("resolves picked glyphs for the Recently used section, keeping order and dropping unknown ids", () => {
    const stored = [
      encodeIconGlyph("rocket"),
      encodeEmojiGlyph("1f680"),
      "legacy-text",
      encodeEmojiGlyph("not-a-codepoint"),
      encodeIconGlyph("thumbs-up"),
    ];
    expect(recentEmojiGlyphs(stored).map((e) => e.label)).toEqual(["Rocket"]);
    expect(recentIconGlyphs(stored).map((i) => i.label)).toEqual(["Rocket", "Thumbs up"]);
    expect(recentEmojiGlyphs([])).toEqual([]);
    expect(SLK_RECENTS_ICON).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/);
  });

  it("defaults to SLK's rail marker and searches both tabs", () => {
    expect(parseIconGlyph(SLK_DEFAULT_ICON_GLYPH).label).toBe("Beaming face");
    const results = searchSlkGlyphs("heart");
    expect(results.emojis.map((e) => e.label)).toEqual(["Heart eyes", "Red heart", "Broken heart", "Green heart", "Black heart"]);
    expect(results.icons.map((i) => i.label)).toEqual(["Heart", "Broken heart"]);
    expect(searchSlkGlyphs("  ")).toEqual({ emojis: [], icons: [] });
  });
});
