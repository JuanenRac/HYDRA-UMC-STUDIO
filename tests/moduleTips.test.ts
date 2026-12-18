// =============================================================================
// HYDRA-UMC STUDIO - tests/moduleTips.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The tooltips of the tool changer, XY table and firmware screens: every control has one, each tooltip asked for exists in the eight languages, is translated and short, and no
// tooltip of these groups is left without a control.
// =============================================================================
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
const SCREENS = ['ATCToolsConfig', 'XYTableConfig', 'Flasher'];
type Catalogue = Record<'modules' | 'flasher', Record<string, string>>;
const catalogue = (language: string): Catalogue => JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as Catalogue;
const sources = SCREENS.map((name) => readFileSync(`src/components/${name}.tsx`, 'utf8')).join('\n');
const used = [...new Set([...sources.matchAll(/t\('((?:modules|flasher)\.tip_[a-z_]+)'\)/g)].map((match) => match[1]!))].sort();
const read = (language: string, key: string): string | undefined => {
  const [group, name] = key.split('.') as ['modules' | 'flasher', string];
  return catalogue(language)[group][name];
};
const tipsOf = (language: string): string[] =>
  (['flasher', 'modules'] as const).flatMap((group) => Object.keys(catalogue(language)[group]).filter((key) => key.startsWith('tip_')).map((key) => `${group}.${key}`)).sort();

describe('the tooltips of the tool changer, XY table and firmware screens', () => {
  it('leave no tooltip without a control and no control of the list without a tooltip', () => {
    expect(used.length).toBe(36);
    expect(tipsOf('en')).toEqual(used);
  });

  it('exist in every language, translated and short', () => {
    for (const language of LANGUAGES) {
      expect(tipsOf(language), language).toEqual(used);
      for (const key of used) {
        const text = read(language, key)!;
        expect(text.length, `${language} ${key}`).toBeGreaterThan(5);
        expect(text.length, `${language} ${key}`).toBeLessThan(120);
        if (language !== 'en') expect(text, `${language} ${key}`).not.toBe(read('en', key));
      }
    }
  });
});
