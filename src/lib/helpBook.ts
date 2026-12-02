// =============================================================================
// HYDRA-UMC STUDIO - src/lib/helpBook.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The Help as a book: one chapter for each entry of the menu (read from the list of screens, so a new screen cannot be left without a chapter) and three general chapters
// (first steps, safety and STOP, if something fails). Each chapter can have text at four levels: basic, medium, advanced and technical. A chapter that has no text of its own at
// the basic level shows the paragraphs of the Help tab of its screen, so every screen has something to read; a level with no text is not offered, and asking for one a chapter
// does not have shows the nearest one that exists. The text lives in the locale files ("helpBook"); nothing here changes the machine.
import { MENU, type MenuEntry, type NavGroup, type ViewId } from '../nav/navModel';
import { helpTabOf, type HelpTab } from '../assistant/helpTabs';

export const BOOK_LEVELS = ['basic', 'medium', 'advanced', 'technical'] as const;
export type BookLevel = (typeof BOOK_LEVELS)[number];
export const GENERAL_CHAPTERS = ['first_steps', 'safety_stop', 'when_it_fails'] as const;
export type GeneralChapter = (typeof GENERAL_CHAPTERS)[number];

export type Chapter =
  | { kind: 'general'; id: GeneralChapter }
  | { kind: 'screen'; id: string; group: NavGroup; label: string; view: ViewId; tab: HelpTab };

/** The general chapters first, then one chapter per entry of the menu, in the order of the menu. */
export const CHAPTERS: readonly Chapter[] = [
  ...GENERAL_CHAPTERS.map((id): Chapter => ({ kind: 'general', id })),
  ...MENU.map((entry: MenuEntry): Chapter => ({ kind: 'screen', id: entry.id, group: entry.group, label: entry.label, view: entry.views[0], tab: helpTabOf(entry.views[0]) })),
];

export const chapterById = (id: string): Chapter | undefined => CHAPTERS.find((chapter) => chapter.id === id);

/** The chapter that explains a screen (the entry of the menu that holds it); the first steps when the screen is not in the menu. */
export function chapterOfView(view: string): Chapter {
  const entry = MENU.find((item) => (item.views as readonly string[]).includes(view));
  return (entry && chapterById(entry.id)) || CHAPTERS[0];
}

/** Reads the paragraphs of a key of the catalogue: undefined when there is none (the function of the interface that knows the language). */
export type ReadParagraphs = (key: string) => string[] | undefined;

const keyOf = (chapter: Chapter, level: BookLevel): string => (chapter.kind === 'general' ? `helpBook.chapters.${chapter.id}.${level}` : `helpBook.screens.${chapter.id}.${level}`);

/** The paragraphs of a chapter at a level, or undefined when it has none. Basic falls back to the Help tab of the screen. */
export function paragraphsAt(read: ReadParagraphs, chapter: Chapter, level: BookLevel): string[] | undefined {
  const own = read(keyOf(chapter, level));
  if (own && own.length > 0) return own;
  if (level === 'basic' && chapter.kind === 'screen') {
    const tab = read(`help.tabs.${chapter.tab}.paragraphs`);
    return tab && tab.length > 0 ? tab : undefined;
  }
  return undefined;
}

/** The levels a chapter has text for, from the simplest. */
export const levelsOf = (read: ReadParagraphs, chapter: Chapter): BookLevel[] => BOOK_LEVELS.filter((level) => paragraphsAt(read, chapter, level) !== undefined);

/** The level to show for the one asked: the same when it exists, else the nearest (the lower one first); undefined when the chapter has no text at all. */
export function nearestLevel(available: readonly BookLevel[], wanted: BookLevel): BookLevel | undefined {
  if (available.length === 0) return undefined;
  if (available.includes(wanted)) return wanted;
  const at = BOOK_LEVELS.indexOf(wanted);
  let best: BookLevel | undefined;
  let bestDistance = Infinity;
  for (const level of available) {
    const distance = Math.abs(BOOK_LEVELS.indexOf(level) - at);
    if (distance < bestDistance || (distance === bestDistance && BOOK_LEVELS.indexOf(level) < BOOK_LEVELS.indexOf(best as BookLevel))) { best = level; bestDistance = distance; }
  }
  return best;
}

/** Text the way the search compares it: without accents or case. */
export const fold = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** The chapters whose title or text (at any level) holds every word of the query; all of them for an empty query. Japanese and Chinese match anywhere in the text. */
export function searchBook(read: ReadParagraphs, titleOf: (chapter: Chapter) => string, query: string): Chapter[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...CHAPTERS];
  return CHAPTERS.filter((chapter) => {
    const haystack = fold([titleOf(chapter), ...BOOK_LEVELS.flatMap((level) => paragraphsAt(read, chapter, level) ?? [])].join(' '));
    return words.every((word) => haystack.includes(word));
  });
}
