// =============================================================================
// HYDRA-UMC STUDIO - tests/safetyTips.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The tooltips of the controls inside the Safety limits screen: every control of the form that takes a value or does something has a tooltip, every tooltip the screen asks for exists
// in the eight languages, is translated, short enough to read at a glance and free of folders, addresses and keys, and no tooltip of the catalogue is left without a control.
// =============================================================================
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
type Catalogue = { safety: Record<string, string> };
const catalogue = (language: string): Catalogue => JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as Catalogue;
const source = readFileSync('src/components/AdminSafety.tsx', 'utf8');
const used = [...new Set([...source.matchAll(/t\('safety\.(tip_[a-z_]+)'\)/g)].map((match) => match[1]!))].sort();

describe('the tooltips of the controls of the Safety limits screen', () => {
  it('cover the form: the switches, the numbers, the presets, the types and the three buttons', () => {
    expect(used).toEqual([
      'tip_add_model', 'tip_arm_required', 'tip_arm_ttl', 'tip_audit_motion', 'tip_default_bed', 'tip_default_jog_absolute', 'tip_default_jog_relative', 'tip_model_row',
      'tip_motion_default_preset', 'tip_motion_enabled', 'tip_motion_max_preset', 'tip_motion_tcp', 'tip_motion_type', 'tip_require_controller', 'tip_restore', 'tip_save',
    ]);
  });

  it('leave no tooltip of the catalogue without a control', () => {
    const inCatalogue = Object.keys(catalogue('en').safety).filter((key) => key.startsWith('tip_')).sort();
    expect(inCatalogue).toEqual(used);
  });

  it('exist in every language with the same keys as English', () => {
    const english = Object.keys(catalogue('en').safety).filter((key) => key.startsWith('tip_')).sort();
    for (const language of LANGUAGES) {
      const keys = Object.keys(catalogue(language).safety).filter((key) => key.startsWith('tip_')).sort();
      expect(keys, language).toEqual(english);
    }
  });

  it('are translated, short and plain in every language', () => {
    const english = catalogue('en').safety;
    for (const language of LANGUAGES) {
      const safety = catalogue(language).safety;
      for (const key of used) {
        const text = safety[key]!;
        expect(text.trim().length, `${language} ${key}`).toBeGreaterThan(8);
        expect(text.length, `${language} ${key}`).toBeLessThan(200);
        expect(text, `${language} ${key}`).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b|[A-Za-z]:\\|\/home\/|\/Users\/|password=|token=|secret/i);
        if (language !== 'en') expect(text, `${language} ${key}`).not.toBe(english[key]);
      }
    }
  });

  it('are written in the form of the screen: the same tooltip for the three values of a model row', () => {
    expect(source.match(/t\('safety\.tip_model_row'\)/g)?.length).toBe(3);
  });
});
