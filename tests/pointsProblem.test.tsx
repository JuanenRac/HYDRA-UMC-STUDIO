// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - Tests: the warning of a damaged points file
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PointsProblemBanner } from '../src/components/PointsProblemBanner';
import { publishPointsProblems, pointsProblemsSnapshot } from '../src/lib/pointsProblemsFeed';
import { readSettings } from '../src/lib/serverClient';
import en from '../src/locales/en.json';
import es from '../src/locales/es.json';
import de from '../src/locales/de.json';
import fr from '../src/locales/fr.json';
import italian from '../src/locales/it.json';
import ja from '../src/locales/ja.json';
import pt from '../src/locales/pt.json';
import zh from '../src/locales/zh.json';

const fleet = { controllers: [{ id: 'c1', robots: [{ id: 1, name: 'Alpha', recordedPoints: [] as unknown[] }, { id: 2, name: 'Beta', recordedPoints: [{}] }] }] };
vi.mock('../src/storeContexts', () => ({ useFleet: () => fleet }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string, o?: { robots?: string }) => (o?.robots ? `${key}:${o.robots}` : key) }),
}));

const problem = (robotId: number, kind: string) => ({ controllerId: 'c1', robotId, kind });
const say = (list: unknown) => act(() => publishPointsProblems({ pointsProblems: list }));

afterEach(() => {
  cleanup();
  publishPointsProblems({});
});

describe('the warning of a damaged points file', () => {
  it('names the robots, and goes away when a later read has nothing to report', () => {
    render(<PointsProblemBanner />);
    expect(screen.queryByTestId('points-problem-banner')).toBeNull();
    say([problem(1, 'damaged'), problem(2, 'unreadable'), { nonsense: true }]);
    const text = screen.getByTestId('points-problem-banner').textContent;
    expect(text).toContain('command_issue.points_damaged:Alpha');
    expect(text).toContain('command_issue.points_unreadable:Beta');
    act(() => publishPointsProblems({ controllers: [] }));
    expect(screen.queryByTestId('points-problem-banner')).toBeNull();
  });

  it('says nothing about a damaged file once new points were recorded, and can be closed', () => {
    render(<PointsProblemBanner />);
    say([problem(2, 'damaged')]);
    expect(screen.queryByTestId('points-problem-banner')).toBeNull();
    say([problem(1, 'damaged')]);
    fireEvent.click(screen.getByTitle('command_issue.dismiss'));
    expect(screen.queryByTestId('points-problem-banner')).toBeNull();
  });

  it('takes the report from the read of the settings', async () => {
    const client = { getSettingsWithHeaders: async () => ({ body: { pointsProblems: [problem(1, 'damaged')] }, headers: {} }) };
    await readSettings(client as never);
    expect(pointsProblemsSnapshot()).toEqual([problem(1, 'damaged')]);
  });

  it('is written in the eight languages with the names of the robots in it', () => {
    for (const locale of [en, es, de, fr, italian, ja, pt, zh]) {
      const strings = locale.command_issue as Record<string, string>;
      expect(strings.points_damaged).toContain('{{robots}}');
      expect(strings.points_unreadable).toContain('{{robots}}');
    }
  });
});
