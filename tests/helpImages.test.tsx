// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/helpImages.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The pictures of the Help book: the index of the capture tool is read strictly, the book draws a numbered mark over each part and a legend, a picture or an index
// that is missing is simply not shown, the pictures kept in the repository stay under their size limit and each has its marks, and the legend exists in the eight languages.
// =============================================================================
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18n from '../src/i18n';
import { HelpBook } from '../src/components/HelpBook';
import { IMAGE_BUDGET_BYTES, MARK_PARTS, forgetImageIndex, imageKey, imageUrl, indexUrl, loadImageIndex, marksOf, parseImageIndex } from '../src/lib/helpImages';
import { MENU } from '../src/nav/navModel';

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
const good = { part: 'menu', x: 0.01, y: 0.1, width: 0.2, height: 0.05 };
const index = (images: Record<string, unknown>) => ({ size: { width: 1280, height: 720 }, images });

beforeEach(() => { forgetImageIndex(); void i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); forgetImageIndex(); });

describe('the index of the pictures', () => {
  it('names the files and the index', () => {
    expect(imageKey('es', 'robot')).toBe('es/robot');
    expect(imageUrl('/', 'es', 'robot')).toBe('/help/es/robot.jpg');
    expect(indexUrl('/studio/')).toBe('/studio/help/index.json');
  });

  it('keeps the well formed pictures and their marks', () => {
    const parsed = parseImageIndex(index({ 'en/robot': { marks: [good, { ...good, part: 'stage', x: 0.3, width: 0.5 }, { ...good, part: 'stop' }] } }));
    expect(Object.keys(parsed)).toEqual(['en/robot']);
    expect(parsed['en/robot']!.map((mark) => mark.part)).toEqual(['menu', 'stage', 'stop']);
    expect(marksOf(parsed, 'en', 'robot')).toHaveLength(3);
    expect(marksOf(parsed, 'es', 'robot')).toBeUndefined();
    expect(marksOf(null, 'en', 'robot')).toBeUndefined();
  });

  it('leaves out damaged content, other parts, marks outside the picture and names that are not a language and a chapter', () => {
    for (const raw of [null, undefined, 'x', 5, [], {}, { images: [] }, { images: 'x' }]) expect(parseImageIndex(raw), String(raw)).toEqual({});
    const bad = index({
      '../etc/passwd': { marks: [good] }, 'en/..': { marks: [good] }, 'english/robot': { marks: [good] }, 'en/a b': { marks: [good] },
      'en/none': { marks: [] }, 'en/notlist': { marks: 'x' }, 'en/nomarks': {},
      'en/parts': { marks: [{ ...good, part: 'secret' }, { ...good, x: -0.1 }, { ...good, width: 0 }, { ...good, y: 0.9, height: 0.5 }, { ...good, x: Number.NaN }, null, 4, { ...good, width: '0.2' }] },
      'en/mixed': { marks: [{ ...good, part: 'secret' }, good] },
    });
    const parsed = parseImageIndex(bad);
    expect(Object.keys(parsed)).toEqual(['en/mixed']);
    expect(parsed['en/mixed']).toHaveLength(1);
  });

  it('is read once, and a missing or damaged index gives no pictures', async () => {
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => index({ 'en/robot': { marks: [good] } }) }) as unknown as Response);
    const first = await loadImageIndex('/', fetcher as unknown as typeof fetch);
    await loadImageIndex('/', fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith('/help/index.json');
    expect(first).toEqual({ 'en/robot': [{ part: 'menu', x: 0.01, y: 0.1, width: 0.2, height: 0.05 }] });
    forgetImageIndex();
    expect(await loadImageIndex('/', (async () => ({ ok: false }) as Response) as unknown as typeof fetch)).toBeNull();
    forgetImageIndex();
    expect(await loadImageIndex('/', (async () => { throw new Error('offline'); }) as unknown as typeof fetch)).toBeNull();
    forgetImageIndex();
    expect(await loadImageIndex('/', (async () => ({ ok: true, json: async () => { throw new Error('not json'); } }) as unknown as Response) as unknown as typeof fetch)).toBeNull();
  });
});

describe('the picture in the book', () => {
  const open = (chapter: string) => render(<HelpBook initialChapter={chapter} level="all" onLevel={() => {}} onGo={() => {}} onClose={() => {}} onGuides={() => {}} />);
  const serve = (images: Record<string, unknown>) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => index(images) })));

  it('draws a numbered mark over each part and a legend', async () => {
    serve({ 'en/robot': { marks: [good, { ...good, part: 'stage', x: 0.3, width: 0.5 }, { ...good, part: 'stop', x: 0.9, width: 0.05 }] } });
    open('robot');
    expect(await screen.findByTestId('help-book-picture')).toBeTruthy();
    for (const part of MARK_PARTS) {
      expect(screen.getByTestId(`help-book-mark-${part}`)).toBeTruthy();
      expect(screen.getByTestId(`help-book-legend-${part}`).textContent).toContain(i18n.t(`helpMarks.${part}`));
    }
    expect(screen.getByTestId('help-book-legend-stage').textContent?.startsWith('2.')).toBe(true);
    expect((screen.getByTestId('help-book-mark-menu') as HTMLElement).style.left).toBe('1%');
    expect(document.querySelector('figure img')?.getAttribute('src')).toBe('/help/en/robot.jpg');
    expect(document.querySelector('figure img')?.getAttribute('loading')).toBe('lazy');
  });

  it('is not shown for a chapter or a language that has no picture, or for a general chapter', async () => {
    serve({ 'en/robot': { marks: [good] } });
    open('cameras');
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByTestId('help-book-picture')).toBeNull();
    cleanup();
    open('first_steps');
    expect(screen.queryByTestId('help-book-picture')).toBeNull();
    cleanup();
    await i18n.changeLanguage('es');
    open('robot');
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByTestId('help-book-picture')).toBeNull();
  });

  it('is hidden when the file is missing, without leaving a hole', async () => {
    serve({ 'en/robot': { marks: [good] } });
    open('robot');
    const picture = await screen.findByTestId('help-book-picture');
    fireEvent.error(picture.querySelector('img')!);
    await waitFor(() => expect(screen.queryByTestId('help-book-picture')).toBeNull());
    expect(screen.getByTestId('help-book-chapter')).toBeTruthy();
  });

  it('is not shown without an index and the book still works', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    open('robot');
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByTestId('help-book-picture')).toBeNull();
    expect(screen.getByTestId('help-book-chapter').getAttribute('data-chapter')).toBe('robot');
  });
});

describe('the legend', () => {
  it('exists in the eight languages', () => {
    for (const language of LANGUAGES) {
      const catalogue = JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as { helpMarks: Record<string, string> };
      for (const part of MARK_PARTS) expect(catalogue.helpMarks[part]?.length, `${language} ${part}`).toBeGreaterThan(3);
    }
  });
});

describe('the pictures kept in the repository', () => {
  const folder = path.join('public', 'help');
  const files = (directory: string): string[] => (existsSync(directory) ? readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  }) : []);
  const chapters = new Set(MENU.map((entry) => entry.id));

  it('stay under the size limit and are only pictures and their index', () => {
    const all = files(folder);
    expect(all.reduce((sum, file) => sum + statSync(file).size, 0)).toBeLessThanOrEqual(IMAGE_BUDGET_BYTES);
    for (const file of all) expect(/\.(jpg|json)$/.test(file), file).toBe(true);
  });

  it('each have their marks, belong to a chapter and a language, and the index lists no missing picture', () => {
    const indexFile = path.join(folder, 'index.json');
    const parsed = existsSync(indexFile) ? parseImageIndex(JSON.parse(readFileSync(indexFile, 'utf8'))) : {};
    const pictures = files(folder).filter((file) => file.endsWith('.jpg')).map((file) => path.relative(folder, file).replace(/\\/g, '/').replace(/\.jpg$/, ''));
    for (const key of pictures) {
      const [language, chapter] = key.split('/');
      expect(LANGUAGES, key).toContain(language);
      expect(chapters.has(chapter!), key).toBe(true);
      expect(parsed[key], `${key} has no marks`).toBeDefined();
    }
    for (const key of Object.keys(parsed)) expect(pictures, `${key} is in the index but has no file`).toContain(key);
  });

  it('hold no address of a private network or anything that looks like a secret in the index', () => {
    const indexFile = path.join(folder, 'index.json');
    if (!existsSync(indexFile)) return;
    const text = readFileSync(indexFile, 'utf8');
    expect(/\b(10|172\.(1[6-9]|2\d|3[01])|192\.168)\.\d+\.\d+/.test(text)).toBe(false);
    expect(/token|password|secret|bearer/i.test(text)).toBe(false);
  });
});
