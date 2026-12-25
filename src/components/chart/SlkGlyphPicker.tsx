"use client";

import { useMemo, useRef, useState } from "react";
import { SlkGlyph, SlkUiGlyph } from "@/components/chart/slk-tool-icons";
import {
  SLK_EMOJI_CATEGORIES,
  SLK_ICON_CATEGORIES,
  SLK_RECENTS_ICON,
  encodeEmojiGlyph,
  encodeIconGlyph,
  emojiSrc,
  recentEmojiGlyphs,
  recentIconGlyphs,
  searchSlkGlyphs,
  type SlkEmojiGlyph,
  type SlkIconGlyph,
} from "@/lib/slk-glyphs";
import { cls } from "@/lib/format";
import { useChart } from "@/store/chart";

const SEARCH_GLYPH =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" color="currentColor" stroke-width="1.6" stroke="currentColor" aria-hidden="true"><path d="M17 17L21 21" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"></path><path d="M19 11C19 6.58172 15.4183 3 11 3C6.58172 3 3 6.58172 3 11C3 15.4183 6.58172 19 11 19C15.4183 19 19 15.4183 19 11Z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"></path></svg>';

type PickerTab = "emojis" | "icons";
type PickerCategory = { label: string; icon: string; items: SlkEmojiGlyph[] | SlkIconGlyph[] };

const RECENTS_LABEL = "Recently used";

function firstCategoryLabel(tab: PickerTab, recentGlyphs: readonly string[]): string {
  const recents = tab === "emojis" ? recentEmojiGlyphs(recentGlyphs) : recentIconGlyphs(recentGlyphs);
  if (recents.length > 0) return RECENTS_LABEL;
  return (tab === "emojis" ? SLK_EMOJI_CATEGORIES : SLK_ICON_CATEGORIES)[0]!.label;
}

interface SlkGlyphPickerProps {
  /** Encoded glyph currently active ("emoji:<id>" or "icon:<id>"). */
  value: string;
  onPick: (encoded: string) => void;
  favourite?: boolean;
  onToggleFavourite?: () => void;
  /** Inline variant (used inside the drawing settings dialog) drops the popover border/size limits. */
  inline?: boolean;
}

const CELL =
  "focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors";
const CELL_ON = "bg-[var(--chart-active)] ring-1 ring-accent/60";
const CELL_OFF = "hover:bg-surface-2";

/** SLK Radar's Emojis and icons picker: searchable Twemoji emojis and SLK icon glyphs. */
export function SlkGlyphPicker({ value, onPick, favourite, onToggleFavourite, inline = false }: SlkGlyphPickerProps) {
  const [tab, setTab] = useState<PickerTab>("emojis");
  const [query, setQuery] = useState("");
  const recentGlyphs = useChart((s) => s.recentGlyphs);
  const pushRecentGlyph = useChart((s) => s.pushRecentGlyph);
  const [activeCat, setActiveCat] = useState<string>(() => firstCategoryLabel("emojis", useChart.getState().recentGlyphs));
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const searching = query.trim().length > 0;
  const results = useMemo(() => searchSlkGlyphs(query), [query]);
  const categories = useMemo<PickerCategory[]>(() => {
    const base: PickerCategory[] = tab === "emojis" ? SLK_EMOJI_CATEGORIES : SLK_ICON_CATEGORIES;
    const recents = tab === "emojis" ? recentEmojiGlyphs(recentGlyphs) : recentIconGlyphs(recentGlyphs);
    if (recents.length === 0) return base;
    return [{ label: RECENTS_LABEL, icon: SLK_RECENTS_ICON, items: recents }, ...base];
  }, [tab, recentGlyphs]);
  const favLabel = favourite ? "Remove Icons from favourites" : "Add Icons to favourites";

  function jumpToCategory(label: string) {
    setActiveCat(label);
    const body = bodyRef.current;
    const section = sectionRefs.current[label];
    if (!body || !section) return;
    const top = section.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 2;
    body.scrollTo({ top, behavior: "smooth" });
  }

  function switchTab(next: PickerTab) {
    setTab(next);
    setQuery("");
    setActiveCat(firstCategoryLabel(next, recentGlyphs));
    bodyRef.current?.scrollTo({ top: 0 });
  }

  function pickGlyph(encoded: string) {
    pushRecentGlyph(encoded);
    onPick(encoded);
  }

  function emojiCell(item: SlkEmojiGlyph) {
    const encoded = encodeEmojiGlyph(item.id);
    const selected = value === encoded;
    return (
      <button
        key={`emoji:${item.id}`}
        type="button"
        title={item.label}
        aria-label={item.label}
        aria-pressed={selected}
        onClick={() => pickGlyph(encoded)}
        className={cls(CELL, selected ? CELL_ON : CELL_OFF)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={emojiSrc(item.id)} alt="" width={26} height={26} draggable={false} loading="lazy" decoding="async" className="select-none" />
      </button>
    );
  }

  function iconCell(item: SlkIconGlyph) {
    const encoded = encodeIconGlyph(item.id);
    const selected = value === encoded;
    return (
      <button
        key={`icon:${item.id}`}
        type="button"
        title={item.label}
        aria-label={item.label}
        aria-pressed={selected}
        onClick={() => pickGlyph(encoded)}
        className={cls(CELL, selected ? CELL_ON : CELL_OFF)}
      >
        <SlkGlyph markup={item.markup} size={22} />
      </button>
    );
  }

  return (
    <div
      className={cls(
        "bt-glyph-picker flex w-[272px] max-w-full flex-col overflow-hidden bg-surface text-ink",
        !inline && "rounded-[10px] border border-line shadow-[var(--c-shadow)]",
      )}
    >
      <div className="flex items-center gap-1.5 border-b border-line px-2 py-1.5">
        <SlkGlyph markup={SEARCH_GLYPH} size={16} className="text-faint" />
        <input
          type="text"
          inputMode="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Search"
          aria-label="Search emojis and icons"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") e.stopPropagation();
          }}
          className="h-6 min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-faint"
        />
      </div>

      {!searching ? (
        <div className="flex items-center gap-0.5 overflow-x-auto border-b border-line px-1.5 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="toolbar" aria-label="Categories">
          {categories.map((cat) => {
            const pressed = activeCat === cat.label;
            const iconIsPath = cat.icon.startsWith("/");
            return (
              <button
                key={cat.label}
                type="button"
                title={cat.label}
                aria-label={cat.label}
                aria-pressed={pressed}
                onClick={() => jumpToCategory(cat.label)}
                className={cls(
                  "focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors",
                  pressed ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                {iconIsPath ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cat.icon} alt="" width={18} height={18} draggable={false} loading="lazy" className="select-none" />
                ) : (
                  <SlkGlyph markup={cat.icon} size={18} />
                )}
              </button>
            );
          })}
        </div>
      ) : null}

      <div ref={bodyRef} className={cls("overflow-y-auto overscroll-contain px-1 py-1", inline ? "max-h-[260px]" : "h-[282px]")}>
        {searching ? (
          <section aria-label="Search results">
            {results.emojis.length + results.icons.length === 0 ? (
              <p className="px-2 py-8 text-center text-[11.5px] text-faint">Nothing matches &ldquo;{query.trim()}&rdquo;.</p>
            ) : (
              <div role="group" className="grid grid-cols-6 gap-0.5">
                {results.emojis.map(emojiCell)}
                {results.icons.map(iconCell)}
              </div>
            )}
          </section>
        ) : (
          categories.map((cat) => (
            <section
              key={cat.label}
              aria-label={cat.label}
              ref={(el) => {
                sectionRefs.current[cat.label] = el;
              }}
            >
              <p className="px-1.5 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">{cat.label}</p>
              <div role="group" className="grid grid-cols-6 gap-0.5">
                {tab === "emojis"
                  ? (cat.items as SlkEmojiGlyph[]).map(emojiCell)
                  : (cat.items as SlkIconGlyph[]).map(iconCell)}
              </div>
            </section>
          ))
        )}
      </div>

      <div className="flex items-center justify-between gap-1 border-t border-line px-1.5 py-1">
        <div role="tablist" aria-label="Glyph type" className="flex items-center gap-0.5">
          {(["emojis", "icons"] as const).map((id) => {
            const selected = tab === id && !searching;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => switchTab(id)}
                className={cls(
                  "focus-ring h-6 cursor-pointer rounded-md px-2 text-[11.5px] font-medium transition-colors",
                  selected ? "bg-[var(--chart-active)] text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                {id === "emojis" ? "Emojis" : "Icons"}
              </button>
            );
          })}
        </div>
        {onToggleFavourite ? (
          <button
            type="button"
            title={favLabel}
            aria-label={favLabel}
            aria-pressed={Boolean(favourite)}
            onClick={onToggleFavourite}
            className={cls(
              "focus-ring flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-surface-2",
              favourite ? "text-warn [&_svg_path]:fill-current" : "text-faint hover:text-ink",
            )}
          >
            <SlkUiGlyph name="favourites" size={15} />
          </button>
        ) : null}
      </div>
      <p className="border-t border-line px-2 py-1 text-[10px] text-faint">Emoji art: Twemoji (CC BY 4.0)</p>
    </div>
  );
}
