// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/helpAndModules.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The help names things as the screens do, the safety texts are reviewed in every language, and the module screens are never blank.
// =============================================================================
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import { RackConfigView } from '../src/components/RackConfigView';
import { defaultControllers } from '../src/store';
import { HydraStoreProviders } from '../src/storeContexts';
import en from '../src/locales/en.json';
import reviewed from './fixtures/safety-texts-reviewed.json';

vi.mock('@react-three/fiber', () => ({ Canvas: () => null, useFrame: () => {}, useLoader: () => null, useThree: () => ({}) }));
vi.mock('@react-three/drei', () => ({ OrbitControls: () => null, Grid: () => null, Box: () => null, Cylinder: () => null }));
vi.mock('../src/components/3d/Shared3DEnvironment', () => ({ Shared3DEnvironment: () => null }));
vi.mock('../src/components/3d/Rack3DView', () => ({ default: () => null }));

afterEach(cleanup);

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
const catalog = (lang: string) => readFileSync(`src/locales/${lang}.json`, 'utf8');

describe('the help', () => {
  it('writes the STOP button as the button reads', () => {
    expect(catalog('es')).not.toMatch(/\bPARO\b/);
    expect(catalog('de')).not.toMatch(/\bSTOPP\b/);
    expect(catalog('pt')).not.toMatch(/\bPARAGEM\b/);
    for (const lang of LANGUAGES) expect(catalog(lang), lang).not.toMatch(/停止ボタン|停止按钮/);
  });

  it('the gamepad guide says to reserve and arm before moving the sticks', () => {
    const knowledge = readFileSync('src/assistant/knowledge.ts', 'utf8');
    expect(knowledge).not.toContain('4. Move the sticks: the selected robot follows.');
    expect(knowledge).toContain('4. Reserve the robot (Robot access > Reserve) and arm the control mode');
  });
});

// A text about stopping, arming or confirming that changes in English has to be looked at in the other seven languages. When one fails here,
// review the eight and then write the new first twelve digits of the SHA-256 of the English text in tests/fixtures/safety-texts-reviewed.json.
describe('the safety texts', () => {
  const textAt = (key: string) => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en) as string | undefined;

  it.each(Object.entries(reviewed as Record<string, string>))('%s has not changed since the last review', (key, digest) => {
    expect(createHash('sha256').update(textAt(key) ?? '').digest('hex').slice(0, 12)).toBe(digest);
  });
});

describe('a controller whose first robot is not number 1', () => {
  it('the rack screen shows it', () => {
    const robot = { ...defaultControllers[0].robots[0], id: 9, name: 'Nine' };
    const { container } = render(<HydraStoreProviders value={{ robots: [robot], updateRobot: vi.fn() } as never}><RackConfigView /></HydraStoreProviders>);
    expect(container.firstChild).not.toBeNull();
    expect(screen.getAllByText(/Nine/).length).toBeGreaterThan(0);
  });

  it('every module screen starts on the first robot there is', () => {
    for (const name of ['CNC', 'Laser', 'HeatedBedConfig', 'PickAndPlace', 'RackConfigView', 'VacuumTableConfig']) {
      expect(readFileSync(`src/components/${name}.tsx`, 'utf8'), name).toContain('useState<number>(() => robots[0]?.id ?? 1)');
    }
  });
});

describe('the flasher', () => {
  it('says that a local file is only for the simulated transport and drops it when the board changes', () => {
    const text = readFileSync('src/components/Flasher.tsx', 'utf8');
    expect(text).toContain("t('flasher.local_file_simulated_only')");
    expect(text).toMatch(/setGhAssets\(null\);\s+setGhLoading\(false\);\s+setFile\(null\);/);
  });
});

describe('the tool changer of the kinematic stage', () => {
  it('keeps the present slot inside the number of slots', () => {
    expect(readFileSync('src/components/KinematicBrainStage.tsx', 'utf8')).toContain('currentIndex: Math.min(stage.atcRevolver.currentIndex, toolCount - 1)');
  });
});
