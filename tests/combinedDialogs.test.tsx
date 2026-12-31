// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - Tests: the movement dialogs of combined robots
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RobotDetailDialogs, type PendingAction } from '../src/components/robotDetail/RobotDetailDialogs';

const t = (key: string, options?: { names?: string }) => (options?.names ? `${key}:${options.names}` : key);
vi.mock('react-i18next', async (original) => ({ ...(await original<typeof import('react-i18next')>()), useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(cleanup);

function open(pendingAction: PendingAction, movingNames: string[]) {
  const nothing = () => {};
  render(
    <RobotDetailDialogs
      t={t} robotModel="m" movingNames={movingNames} pendingAction={pendingAction} setPendingAction={nothing} runPendingAction={nothing}
      pendingPreview={null} runPendingPreview={nothing} cancelPreview={nothing}
      pendingReach={null} runPendingReach={nothing} cancelPendingReach={nothing}
      pendingTool={null} setPendingTool={nothing} runPendingTool={nothing}
      pendingModel={null} setPendingModel={nothing} runPendingModel={nothing}
    />,
  );
  return screen.getByRole('dialog').textContent ?? '';
}

describe('a dialog that moves combined robots', () => {
  it.each(['home', 'reset', 'play'] as const)('names every robot before %s', (action) => {
    expect(open(action, ['Alpha', 'Beta'])).toContain('robot_detail.confirm_moves:Alpha, Beta');
  });

  it('adds nothing for one robot alone, nor when only points are deleted', () => {
    expect(open('home', [])).not.toContain('confirm_moves');
    cleanup();
    expect(open('delete_points', ['Alpha', 'Beta'])).not.toContain('confirm_moves');
  });
});
