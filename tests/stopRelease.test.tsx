// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - Tests: the release of the global stop
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StopReleaseButton } from '../src/components/StopRelease';
import { serverClient } from '../src/lib/serverClient';
import { publishStopStateEvent, resetStopStateFeed } from '../src/lib/stopStateFeed';

const session = { isAdmin: true };
vi.mock('../src/storeContexts', () => ({ useSession: () => session }));
vi.mock('react-i18next', async (original) => ({ ...(await original<typeof import('react-i18next')>()), useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(() => {
  cleanup();
  resetStopStateFeed();
  vi.restoreAllMocks();
  session.isAdmin = true;
});

const stopped = (software: 'stopped' | 'ready') => act(() => {
  publishStopStateEvent({ type: 'stop-state', schema: 2, state: { schema: 1, state: 'STOPPED', physical: 'latched', software, physicalLinkOk: true, source: 'brain-telemetry', changedAt: 1 } });
});

describe('StopReleaseButton', () => {
  it('is offered only to an administrator while the global stop is on', () => {
    render(<StopReleaseButton />);
    expect(screen.queryByTestId('stop-release')).toBeNull();
    stopped('ready');
    expect(screen.queryByTestId('stop-release')).toBeNull();
    stopped('stopped');
    expect(screen.getByTestId('stop-release')).toBeTruthy();
    cleanup();
    session.isAdmin = false;
    render(<StopReleaseButton />);
    expect(screen.queryByTestId('stop-release')).toBeNull();
  });

  it('releases only after the confirmation, and says when it could not', async () => {
    const release = vi.spyOn(serverClient, 'postStopAllRelease').mockRejectedValue(new Error('refused'));
    stopped('stopped');
    render(<StopReleaseButton />);
    fireEvent.click(screen.getByTestId('stop-release'));
    expect(release).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByTitle('tips.cd_ok')); });
    expect(release).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toBe('stop_all.release_failed');
  });
});
