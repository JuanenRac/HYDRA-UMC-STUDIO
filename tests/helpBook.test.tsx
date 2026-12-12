// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/helpBook.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The Help as a book: a chapter for every entry of the menu and the three general ones, the four levels and what is shown when a chapter lacks one, the search (accents,
// Japanese and Chinese), every text in the eight languages, and the screen of the book (index, level choice, go to the screen, reading aloud off by default).
// =============================================================================
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from '../src/i18n';
import { HelpBook } from '../src/components/HelpBook';
import {
  BOOK_LEVELS, CHAPTERS, GENERAL_CHAPTERS, chapterById, chapterOfView, fold, levelsOf, nearestLevel, paragraphsAt, searchBook, type BookLevel, type ReadParagraphs,
} from '../src/lib/helpBook';
import { MENU, VIEW_IDS } from '../src/nav/navModel';
import { HELP_LEVELS } from '../src/lib/studioPrefs';
import de from '../src/locales/de.json';
import en from '../src/locales/en.json';
import es from '../src/locales/es.json';
import fr from '../src/locales/fr.json';
import itLocale from '../src/locales/it.json';
import ja from '../src/locales/ja.json';
import pt from '../src/locales/pt.json';
import zh from '../src/locales/zh.json';

const LOCALES: Record<string, unknown> = { en, es, de, fr, it: itLocale, ja, zh, pt };
const pick = (locale: unknown, path: string): unknown => path.split('.').reduce<unknown>((node, key) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined), locale);
const readOf = (code: string): ReadParagraphs => (key) => { const value = pick(LOCALES[code], key); return Array.isArray(value) ? (value as string[]) : undefined; };
const titleOfIn = (code: string) => (chapter: (typeof CHAPTERS)[number]): string => String(pick(LOCALES[code], chapter.kind === 'general' ? `helpBook.chapters.${chapter.id}.title` : chapter.label));

beforeEach(() => { void i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the chapters', () => {
  it('are the three general ones and one for every entry of the menu, once each', () => {
    expect(CHAPTERS.map((chapter) => chapter.id)).toEqual([...GENERAL_CHAPTERS, ...MENU.map((entry) => entry.id)]);
    expect(new Set(CHAPTERS.map((chapter) => chapter.id)).size).toBe(CHAPTERS.length);
    expect(CHAPTERS.filter((chapter) => chapter.kind === 'screen')).toHaveLength(MENU.length);
  });

  it('explain every screen: the chapter of a screen is the entry of the menu that holds it', () => {
    for (const view of VIEW_IDS) {
      const chapter = chapterOfView(view);
      const entry = MENU.find((item) => (item.views as readonly string[]).includes(view));
      expect(chapter.id, view).toBe(entry?.id);
    }
    expect(chapterOfView('not-a-screen').id).toBe('first_steps');
    expect(chapterById('nothing')).toBeUndefined();
  });

  it('give the screens that share an entry the same chapter', () => {
    expect(chapterOfView('aiFamilyStatus').id).toBe(chapterOfView('aiDashboard').id);
    expect(chapterOfView('adminLogs').id).toBe(chapterOfView('adminAudit').id);
  });
});

describe('the levels', () => {
  it('are four and the preferences offer them', () => {
    expect([...BOOK_LEVELS]).toEqual(['basic', 'medium', 'advanced', 'technical']);
    for (const level of BOOK_LEVELS) expect([...HELP_LEVELS]).toContain(level);
  });

  it('give every chapter text at the basic level in the eight languages, from its own or from the Help tab of its screen', () => {
    for (const code of Object.keys(LOCALES)) {
      for (const chapter of CHAPTERS) {
        const text = paragraphsAt(readOf(code), chapter, 'basic');
        expect(text && text.length > 0 && text.every((p) => p.length > 3), `${code} ${chapter.id}`).toBe(true);
      }
    }
  });

  it('give the general chapters a title, a basic and a technical text in the eight languages', () => {
    for (const code of Object.keys(LOCALES)) {
      for (const id of GENERAL_CHAPTERS) {
        expect(typeof pick(LOCALES[code], `helpBook.chapters.${id}.title`), `${code} ${id}`).toBe('string');
        const chapter = chapterById(id)!;
        expect(levelsOf(readOf(code), chapter), `${code} ${id}`).toEqual(['basic', 'technical']);
      }
    }
  });

  it('do not offer a level a chapter has no text for', () => {
    const screenChapter = CHAPTERS.find((chapter) => chapter.kind === 'screen')!;
    // a chapter with the basic text only: the other levels are not offered and asking for one gives nothing
    const onlyBasic: ReadParagraphs = (key) => (key.endsWith('.basic') ? ['Only the basic text of this chapter.'] : undefined);
    expect(levelsOf(onlyBasic, screenChapter)).toEqual(['basic']);
    expect(paragraphsAt(onlyBasic, screenChapter, 'advanced')).toBeUndefined();
    expect(levelsOf(() => undefined, screenChapter)).toEqual([]);
  });

  it('show the nearest level, the lower one first, when the one asked is missing', () => {
    expect(nearestLevel(['basic', 'technical'], 'technical')).toBe('technical');
    expect(nearestLevel(['basic', 'technical'], 'medium')).toBe('basic');
    expect(nearestLevel(['basic', 'technical'], 'advanced')).toBe('technical');
    expect(nearestLevel(['basic'], 'technical')).toBe('basic');
    expect(nearestLevel(['advanced'], 'basic')).toBe('advanced');
    expect(nearestLevel([], 'basic')).toBeUndefined();
  });
});

describe('the search', () => {
  it('ignores accents and case and needs every word', () => {
    expect(fold('Seguridad y PARO ÁÉÍ')).toBe('seguridad y paro aei');
    const found = searchBook(readOf('es'), titleOfIn('es'), 'SEGURIDAD paro');
    expect(found.map((chapter) => chapter.id)).toContain('safety_stop');
    expect(searchBook(readOf('es'), titleOfIn('es'), 'seguridad zzzqqq')).toEqual([]);
  });

  it('gives every chapter for an empty query and finds text of a deeper level', () => {
    expect(searchBook(readOf('en'), titleOfIn('en'), '   ')).toHaveLength(CHAPTERS.length);
    expect(searchBook(readOf('en'), titleOfIn('en'), 'decided by the server and the controller').map((chapter) => chapter.id)).toEqual(['safety_stop']);
  });

  it('finds Japanese and Chinese anywhere in the text', () => {
    expect(searchBook(readOf('ja'), titleOfIn('ja'), '非常停止').map((chapter) => chapter.id)).toContain('safety_stop');
    expect(searchBook(readOf('zh'), titleOfIn('zh'), '急停').map((chapter) => chapter.id)).toContain('safety_stop');
  });
});

describe('the screen of the book', () => {
  const open = (level: BookLevel | 'all' = 'all', initialChapter?: string) => {
    const onGo = vi.fn();
    const onClose = vi.fn();
    const onLevel = vi.fn();
    const onGuides = vi.fn();
    render(<HelpBook initialChapter={initialChapter} level={level} onLevel={onLevel} onGo={onGo} onClose={onClose} onGuides={onGuides} />);
    return { onGo, onClose, onLevel, onGuides };
  };
  const current = () => screen.getByTestId('help-book-chapter').getAttribute('data-chapter');

  it('lists every chapter and opens the first steps unless told otherwise', () => {
    open();
    for (const chapter of CHAPTERS) expect(screen.getByTestId(`help-chapter-${chapter.id}`), chapter.id).toBeTruthy();
    expect(current()).toBe('first_steps');
  });

  it('opens the chapter it was asked for, and the first steps for a name it does not know', () => {
    cleanup();
    open('all', 'cameras');
    expect(current()).toBe('cameras');
    cleanup();
    open('all', 'nothing');
    expect(current()).toBe('first_steps');
  });

  it('changes chapter and goes to the screen of a screen chapter, not of a general one', () => {
    const { onGo, onClose } = open();
    expect(screen.queryByTestId('help-book-go')).toBeNull();
    fireEvent.click(screen.getByTestId('help-chapter-robot'));
    expect(current()).toBe('robot');
    fireEvent.click(screen.getByTestId('help-book-go'));
    expect(onGo).toHaveBeenCalledWith('robot');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('filters the index with the search and says when nothing matches', () => {
    open();
    fireEvent.change(screen.getByTestId('help-book-search'), { target: { value: 'decided by the server' } });
    expect(screen.queryByTestId('help-chapter-robot')).toBeNull();
    expect(screen.getByTestId('help-chapter-safety_stop')).toBeTruthy();
    fireEvent.change(screen.getByTestId('help-book-search'), { target: { value: 'zzzqqq' } });
    expect(screen.getByTestId('help-book-none')).toBeTruthy();
  });

  it('shows every level the chapter has for "all", and one with a note when the level asked is missing', () => {
    open('all');
    expect(screen.getByTestId('help-book-text-basic')).toBeTruthy();
    expect(screen.getByTestId('help-book-text-technical')).toBeTruthy();
    expect(screen.queryByTestId('help-book-level-note')).toBeNull();
    cleanup();
    open('advanced');
    expect(screen.queryByTestId('help-book-text-basic')).toBeNull();
    expect(screen.getByTestId('help-book-text-technical')).toBeTruthy();
    expect(screen.getByTestId('help-book-level-note')).toBeTruthy();
  });

  it('reports the level that was picked, with four levels and "all"', () => {
    const { onLevel } = open('all');
    for (const level of ['all', ...BOOK_LEVELS]) expect(screen.getByTestId(`help-book-level-${level}`)).toBeTruthy();
    fireEvent.click(screen.getByTestId('help-book-level-medium'));
    expect(onLevel).toHaveBeenCalledWith('medium');
  });

  it('leads to the step-by-step guides', () => {
    const { onGuides } = open();
    fireEvent.click(screen.getByTestId('help-book-guides'));
    expect(onGuides).toHaveBeenCalledTimes(1);
  });

  it('offers no reading aloud by default', () => {
    open();
    expect(screen.queryByTestId('help-book-read')).toBeNull();
  });
});
