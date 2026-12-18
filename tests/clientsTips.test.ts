// =============================================================================
// HYDRA-UMC STUDIO - tests/clientsTips.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The tooltips of the Connected apps screen: the refresh button, the two counters and the role, data format and duration of each connection have a tooltip, every tooltip the
// screen asks for exists in the eight languages, is translated, short and free of folders, addresses and keys, and no tooltip of the catalogue is left without a control.
// =============================================================================
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
type Catalogue = { ecosystem: Record<string, string> };
const catalogue = (language: string): Catalogue => JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as Catalogue;
const source = readFileSync('src/components/AdminClients.tsx', 'utf8');
const used = [...new Set([...source.matchAll(/t\('ecosystem\.(clients_tip_[a-z_]+)'\)/g)].map((match) => match[1]!))].sort();
const tipsOf = (language: string): string[] => Object.keys(catalogue(language).ecosystem).filter((key) => key.startsWith('clients_tip_')).sort();

describe('the tooltips of the controls of the Connected apps screen', () => {
  it('cover the refresh button, the two counters and the role, data format and duration of a connection', () => {
    expect(used).toEqual(['clients_tip_admins', 'clients_tip_connected', 'clients_tip_refresh', 'clients_tip_role', 'clients_tip_schema', 'clients_tip_since']);
  });

  it('leave no tooltip of the catalogue without a control', () => {
    expect(tipsOf('en')).toEqual(used);
  });

  it('exist in every language with the same keys as English', () => {
    for (const language of LANGUAGES) expect(tipsOf(language), language).toEqual(tipsOf('en'));
  });

  it('are translated, short and plain in every language', () => {
    const english = catalogue('en').ecosystem;
    for (const language of LANGUAGES) {
      const ecosystem = catalogue(language).ecosystem;
      for (const key of used) {
        const text = ecosystem[key]!;
        expect(text.trim().length, `${language} ${key}`).toBeGreaterThan(8);
        expect(text.length, `${language} ${key}`).toBeLessThan(200);
        expect(text, `${language} ${key}`).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b|[A-Za-z]:\\|\/home\/|\/Users\/|password=|token=|secret/i);
        if (language !== 'en') expect(text, `${language} ${key}`).not.toBe(english[key]);
      }
    }
  });
});
