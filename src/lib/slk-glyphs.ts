import { SLK_EMOJI_CATEGORIES, SLK_ICON_CATEGORIES, type SlkEmojiGlyph, type SlkIconGlyph } from "./slk-glyph-picker";

export { SLK_EMOJI_CATEGORIES, SLK_ICON_CATEGORIES, type SlkEmojiGlyph, type SlkIconGlyph };

export const SLK_EMOJIS: SlkEmojiGlyph[] = SLK_EMOJI_CATEGORIES.flatMap((c) => c.items);
export const SLK_ICONS: SlkIconGlyph[] = SLK_ICON_CATEGORIES.flatMap((c) => c.items);

const EMOJI_BY_ID = new Map(SLK_EMOJIS.map((e) => [e.id, e]));
const ICON_BY_ID = new Map(SLK_ICONS.map((i) => [i.id, i]));

const EMOJI_PREFIX = "emoji:";
const ICON_PREFIX = "icon:";

/** Encoded glyphs are stored in `Drawing.text`, so legacy unicode glyphs keep rendering as text. */
export const SLK_DEFAULT_ICON_GLYPH = `${EMOJI_PREFIX}1f601`;

export function emojiSrc(id: string): string {
  return `/emoji/${id}.svg`;
}

export function encodeEmojiGlyph(id: string): string {
  return `${EMOJI_PREFIX}${id}`;
}

export function encodeIconGlyph(id: string): string {
  return `${ICON_PREFIX}${id}`;
}

export type ParsedIconGlyph =
  | { kind: "emoji"; id: string; label: string; src: string }
  | { kind: "icon"; id: string; label: string; markup: string }
  | { kind: "text"; text: string; label: string };

export function parseIconGlyph(value: string | undefined | null): ParsedIconGlyph {
  const raw = value?.trim() ?? "";
  if (raw.startsWith(EMOJI_PREFIX)) {
    const id = raw.slice(EMOJI_PREFIX.length);
    const emoji = EMOJI_BY_ID.get(id);
    if (emoji) return { kind: "emoji", id, label: emoji.label, src: emojiSrc(id) };
  }
  if (raw.startsWith(ICON_PREFIX)) {
    const id = raw.slice(ICON_PREFIX.length);
    const icon = ICON_BY_ID.get(id);
    if (icon) return { kind: "icon", id, label: icon.label, markup: icon.markup };
  }
  const text = raw || "\u25C9";
  return { kind: "text", text, label: text };
}

export function iconGlyphLabel(value?: string | null): string {
  return parseIconGlyph(value).label;
}

/** Search across both tabs, matching SLK's picker (emojis first, then icons). */
export function searchSlkGlyphs(query: string): { emojis: SlkEmojiGlyph[]; icons: SlkIconGlyph[] } {
  const q = query.trim().toLowerCase();
  if (!q) return { emojis: [], icons: [] };
  return {
    emojis: SLK_EMOJIS.filter((e) => e.label.toLowerCase().includes(q)),
    icons: SLK_ICONS.filter((i) => i.label.toLowerCase().includes(q)),
  };
}
