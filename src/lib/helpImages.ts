// =============================================================================
// HYDRA-UMC STUDIO - src/lib/helpImages.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The pictures of the Help book: one picture of each screen in each language (taken by tools/capture_screenshots.mjs --help-images on a GitHub runner, with sample machines
// and a made-up administrator) and, for each, where three parts of the page are as fractions of the picture. The book draws numbered marks over those parts and a translated
// legend, so the pictures themselves carry no drawing. A picture that is not there, or an index that is not there, is simply not shown.
export const MARK_PARTS = ['menu', 'stage', 'stop'] as const;
export type MarkPart = (typeof MARK_PARTS)[number];
export type Mark = { part: MarkPart; x: number; y: number; width: number; height: number };
export type ImageIndex = Record<string, Mark[]>;

/** The size the pictures of the book may add up to in the repository (checked by a test). */
export const IMAGE_BUDGET_BYTES = 12 * 1024 * 1024;

export const imageKey = (language: string, chapterId: string): string => `${language}/${chapterId}`;
export const imageUrl = (base: string, language: string, chapterId: string): string => `${base}help/${imageKey(language, chapterId)}.jpg`;
export const indexUrl = (base: string): string => `${base}help/index.json`;

const fraction = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

/** Reads the index written by the capture tool; whatever is damaged is left out, and a picture without a valid mark is left out too. */
export function parseImageIndex(raw: unknown): ImageIndex {
  const images = raw && typeof raw === 'object' ? (raw as { images?: unknown }).images : undefined;
  if (!images || typeof images !== 'object' || Array.isArray(images)) return {};
  const out: ImageIndex = {};
  for (const [key, value] of Object.entries(images as Record<string, unknown>)) {
    if (!/^[a-z]{2}\/[A-Za-z0-9_-]+$/.test(key)) continue;
    const list = value && typeof value === 'object' ? (value as { marks?: unknown }).marks : undefined;
    if (!Array.isArray(list)) continue;
    const marks: Mark[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const { part, x, y, width, height } = item as Record<string, unknown>;
      if ((MARK_PARTS as readonly unknown[]).includes(part) && fraction(x) && fraction(y) && fraction(width) && fraction(height) && width > 0 && height > 0 && x + width <= 1.001 && y + height <= 1.001) {
        marks.push({ part: part as MarkPart, x, y, width, height });
      }
    }
    if (marks.length > 0) out[key] = marks;
  }
  return out;
}

/** The marks of the picture of a chapter in a language; undefined when there is no such picture in the index. */
export const marksOf = (index: ImageIndex | null, language: string, chapterId: string): Mark[] | undefined => index?.[imageKey(language, chapterId)];

let cached: Promise<ImageIndex | null> | null = null;

/** Reads the index once (undefined or damaged: null, so the book shows no pictures). `fetcher` is for the tests. */
export function loadImageIndex(base: string, fetcher?: typeof fetch): Promise<ImageIndex | null> {
  if (cached) return cached;
  try {
    cached = (fetcher ?? fetch)(indexUrl(base))
      .then((response) => (response.ok ? response.json() as Promise<unknown> : null))
      .then((raw) => (raw === null ? null : parseImageIndex(raw)))
      .catch(() => null);
  } catch {
    cached = Promise.resolve(null);
  }
  return cached;
}

/** For the tests: forget what was read. */
export function forgetImageIndex(): void {
  cached = null;
}
