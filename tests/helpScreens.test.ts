// =============================================================================
// HYDRA-UMC STUDIO - tests/helpScreens.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The text of the chapters of the Help book that have their own: it belongs to a chapter and a level that exist, every language has the same chapters, levels and number of
// paragraphs as English, no paragraph is the English one in another language, and a chapter that has its own text no longer shows the one of the Help tab it shared.
// =============================================================================
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOOK_LEVELS, CHAPTERS, chapterById, levelsOf, paragraphsAt, type ReadParagraphs } from '../src/lib/helpBook';

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
type Catalogue = { helpScreens: Record<string, Record<string, string[]>> } & Record<string, unknown>;
const catalogue = (language: string): Catalogue => JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as Catalogue;
const pick = (locale: unknown, path: string): unknown => path.split('.').reduce<unknown>((node, key) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined), locale);
const readOf = (language: string): ReadParagraphs => { const data = catalogue(language); return (key) => { const value = pick(data, key); return Array.isArray(value) ? (value as string[]) : undefined; }; };

const english = catalogue('en').helpScreens;
const MODULES = ['pickandplace', 'cnc', 'laser', 'xytable', 'atctools', 'rack', 'vacuumtable', 'heatedbed'];
const REST = ['robots', 'hydraFlasher', 'hydraTester', 'kinematicBrainStage', 'flasher', 'tester', 'ecosystemServices', 'ecosystemMap', 'ecosystemHealth', 'ecosystemPlanning', 'ecosystemTelemetry', 'aiFamilyStatus', 'adminClients', 'adminLogs', 'adminSafety', 'adminServer', 'settings'];

describe('the text of the chapters that have their own', () => {
  it('belongs to chapters of screens that exist and to the four levels', () => {
    for (const [id, levels] of Object.entries(english)) {
      expect(chapterById(id)?.kind, id).toBe('screen');
      for (const level of Object.keys(levels)) expect(BOOK_LEVELS as readonly string[], `${id} ${level}`).toContain(level);
      expect(levels.basic, `${id} has no basic text`).toBeDefined();
    }
  });

  it('is the same in every language: chapters, levels and number of paragraphs', () => {
    for (const language of LANGUAGES) {
      const other = catalogue(language).helpScreens;
      expect(Object.keys(other).sort(), language).toEqual(Object.keys(english).sort());
      for (const [id, levels] of Object.entries(english)) {
        expect(Object.keys(other[id]!).sort(), `${language} ${id}`).toEqual(Object.keys(levels).sort());
        for (const [level, paragraphs] of Object.entries(levels)) {
          expect(other[id]![level]!.length, `${language} ${id} ${level}`).toBe(paragraphs.length);
          for (const text of other[id]![level]!) expect(text.trim().length, `${language} ${id} ${level}`).toBeGreaterThan(8);
        }
      }
    }
  });

  it('is translated: no paragraph of another language is the English one', () => {
    for (const language of LANGUAGES.filter((item) => item !== 'en')) {
      const other = catalogue(language).helpScreens;
      for (const [id, levels] of Object.entries(english)) for (const [level, paragraphs] of Object.entries(levels)) {
        paragraphs.forEach((text, index) => expect(other[id]![level]![index], `${language} ${id} ${level} ${index}`).not.toBe(text));
      }
    }
  });

  it('gives the robot three levels, the cameras two and the others the basic one', () => {
    for (const language of LANGUAGES) {
      const read = readOf(language);
      expect(levelsOf(read, chapterById('robot')!), language).toEqual(['basic', 'medium', 'advanced']);
      expect(levelsOf(read, chapterById('cameras')!), language).toEqual(['basic', 'medium']);
      for (const id of ['overview', 'cameraMedia', ...MODULES, ...REST]) expect(levelsOf(read, chapterById(id)!), `${language} ${id}`).toEqual(['basic']);
    }
  });

  it('replaces the text of the Help tab the screen shared, and the modules say when they are not assigned', () => {
    const read = readOf('en');
    const tab = (id: string): string[] | undefined => read(`help.tabs.${(chapterById(id) as { tab: string }).tab}.paragraphs`);
    for (const id of ['robot', 'cameras', ...MODULES]) expect(paragraphsAt(read, chapterById(id)!, 'basic'), id).not.toEqual(tab(id));
    for (const id of MODULES) expect(english[id]!.basic!.at(-1), id).toContain('Not Assigned');
  });

  it('gives every screen of the menu a text of its own, so that none still shows the one of the Help tab it shared', () => {
    const read = readOf('en');
    for (const chapter of CHAPTERS.filter((item) => item.kind === 'screen')) {
      expect(Object.keys(english), chapter.id).toContain(chapter.id);
      expect(paragraphsAt(read, chapter, 'basic'), chapter.id).not.toEqual(read(`help.tabs.${(chapter as { tab: string }).tab}.paragraphs`));
    }
  });
});
