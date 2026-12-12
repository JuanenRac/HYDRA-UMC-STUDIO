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

  it('gives every screen of the menu the four levels, in the order of the book', () => {
    for (const language of LANGUAGES) {
      const read = readOf(language);
      for (const chapter of CHAPTERS.filter((item) => item.kind === 'screen')) expect(levelsOf(read, chapter), `${language} ${chapter.id}`).toEqual(['basic', 'medium', 'advanced', 'technical']);
    }
  });

  it('keeps the earlier text of the robot and the cameras and adds the new levels after it', () => {
    for (const language of LANGUAGES) {
      const other = catalogue(language).helpScreens;
      expect(other.robot!.medium!.length, language).toBe(3);
      expect(other.robot!.advanced!.length, language).toBe(1);
      expect(other.cameras!.medium!.length, language).toBe(1);
      for (const id of ['overview', 'cameraMedia', ...MODULES, ...REST]) for (const level of ['medium', 'advanced', 'technical']) expect(other[id]![level]!.length, `${language} ${id} ${level}`).toBeGreaterThan(0);
    }
  });

  it('says in the medium level what is on the screen, and in the technical level only routes the contract has', () => {
    const routes = new Set([...readFileSync('src/generated/hydra-server-client.ts', 'utf8').matchAll(/\/\*\* (GET|POST|PUT|DELETE|PATCH) (\/\S+) \(access: \w+\)/g)].map((match) => `${match[1]} ${match[2]}`));
    expect(routes.size).toBeGreaterThan(100);
    const mentioned: string[] = [];
    for (const language of LANGUAGES) {
      for (const [id, levels] of Object.entries(catalogue(language).helpScreens)) {
        for (const paragraph of levels.technical ?? []) {
          for (const match of paragraph.matchAll(/\b(GET|POST|PUT|DELETE|PATCH)(?: and (GET|POST|PUT|DELETE|PATCH))? (\/api\/[A-Za-z0-9_<>/-]+)/g)) {
            for (const method of [match[1], match[2]].filter((item): item is string => !!item)) {
              const path = match[3]!.replace(/<(\w+)>/g, '{$1}');
              expect(routes.has(`${method} ${path}`), `${language} ${id}: ${method} ${path} is not in the contract`).toBe(true);
              if (language === 'en') mentioned.push(`${method} ${path}`);
            }
          }
        }
      }
    }
    // the technical text names many routes of the contract, and the same ones in every language
    expect(new Set(mentioned).size).toBeGreaterThan(25);
    for (const language of LANGUAGES.filter((item) => item !== 'en')) {
      for (const [id, levels] of Object.entries(catalogue('en').helpScreens)) {
        const names = (texts: string[]) => [...texts.join(' ').replace(/<[^>]*>/g, '<x>').matchAll(/\/api\/[A-Za-z0-9_<>/-]+/g)].map((match) => match[0]).sort();
        expect(names(catalogue(language).helpScreens[id]!.technical ?? []), `${language} ${id}`).toEqual(names(levels.technical ?? []));
      }
    }
  });

  it('puts no folder, address, key or private name in the text of the levels', () => {
    for (const language of LANGUAGES) {
      for (const [id, levels] of Object.entries(catalogue(language).helpScreens)) {
        for (const [level, paragraphs] of Object.entries(levels)) {
          for (const text of paragraphs) {
            expect(text, `${language} ${id} ${level}`).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b|[A-Za-z]:\\|\/home\/|\/Users\/|password=|token=|secret/i);
          }
        }
      }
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
