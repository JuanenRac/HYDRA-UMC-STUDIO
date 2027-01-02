// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/operatorFollowUps.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The confirmation before an unchecked arm moves, the check that the server still answers, the CSV text, the camera
// picture that fails and the list of distributed libraries.
// =============================================================================
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { noticesText, productionPackages } from '../scripts/third_party_notices.mjs';
import { CameraStream } from '../src/components/robotDetail/CameraPIP';
import { useSettingsSocket } from '../src/hooks/useSettingsSocket';
import { toCsv } from '../src/lib/csv';
import { HEARTBEAT_MS, serverAnswers } from '../src/lib/heartbeat';
import { allowUncheckedModel, resetAllowedModels, robotsToConfirm } from '../src/lib/modelConfirm';
import { resetStudioPrefs, setStudioPrefs, STUDIO_DEFAULTS } from '../src/lib/studioPrefs';

beforeEach(() => { resetStudioPrefs(); resetAllowedModels(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); resetStudioPrefs(); resetAllowedModels(); });

describe('the defaults of the new switches', () => {
  it('keeps the protections on and the new actions off', () => {
    expect(STUDIO_DEFAULTS).toMatchObject({ confirmUncheckedModels: true, heartbeat: true, fileButtons: false, tableDrag: false });
  });
});

describe('moving an arm nobody has checked', () => {
  const robots = [{ id: 1, model: 'Parol6 (6-DOF)' }, { id: 2, model: 'Faze4 (6-DOF)' }];
  const ids = (command: string, params?: Record<string, unknown>) => robotsToConfirm(command, params, robots).map((r) => r.id);

  it('asks for every command that moves the arm, and only for the unchecked one', () => {
    for (const command of ['jog', 'joints', 'reset', 'play']) expect(ids(command)).toEqual([2]);
  });

  it('never holds a STOP, a table move or a switch back', () => {
    for (const command of ['stop', 'pause', 'table', 'valve', 'disable']) expect(ids(command)).toEqual([]);
    expect(ids('reset', { target: 'xytable' })).toEqual([]);
  });

  it('remembers the permission for that robot and model only', () => {
    allowUncheckedModel(2, 'Faze4 (6-DOF)');
    expect(ids('jog')).toEqual([]);
    expect(robotsToConfirm('jog', undefined, [{ id: 2, model: 'AR4 (6-DOF)' }])).toHaveLength(1);
  });
});

describe('the server that stops answering', () => {
  it('takes a gateway error or silence as no answer, and anything else as an answer', async () => {
    for (const [status, alive] of [[200, true], [404, true], [502, false], [504, false]] as const) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status })));
      expect(await serverAnswers()).toBe(alive);
    }
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
    expect(await serverAnswers()).toBe(false);
  });

  function connect() {
    vi.useFakeTimers();
    const opened: FakeSocket[] = [];
    class FakeSocket {
      readyState = 1;
      onopen: null | (() => void) = null;
      onmessage: null | (() => void) = null;
      onclose: null | (() => void) = null;
      onerror: null | (() => void) = null;
      close = vi.fn();
      constructor() { opened.push(this); }
    }
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
    const setServerReachable = vi.fn();
    const options = {
      authToken: 't', setServerReachable, attemptTokenRefresh: async () => false, logout: vi.fn(),
      applyRobotDelta: vi.fn(), applyServerData: vi.fn(), publishClaims: vi.fn(), publishStopState: vi.fn(), setCanotaProgress: vi.fn(),
    };
    renderHook(() => useSettingsSocket(options));
    return { opened, setServerReachable };
  }

  it('drops a socket that looks open after two checks without answer and opens another', async () => {
    const { opened, setServerReachable } = connect();
    await act(() => vi.advanceTimersByTimeAsync(HEARTBEAT_MS));
    expect(opened).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(HEARTBEAT_MS));
    expect(opened[0].close).toHaveBeenCalled();
    expect(opened).toHaveLength(2);
    expect(setServerReachable).toHaveBeenLastCalledWith(false);
  });

  it('asks nothing while the switch is off', async () => {
    setStudioPrefs({ heartbeat: false });
    const { opened } = connect();
    await act(() => vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 5));
    expect(fetch).not.toHaveBeenCalled();
    expect(opened).toHaveLength(1);
  });
});

describe('the files that can be saved', () => {
  it('quotes what CSV asks for and keeps a text from being read as a formula', () => {
    expect(toCsv(['a', 'b'], [['x,y', -2], ['=1+1', 'say "hi"']])).toBe('a,b\r\n"x,y",-2\r\n\'=1+1,"say ""hi"""\r\n');
  });
});

describe('a camera picture that fails', () => {
  it('says so and asks again on request', () => {
    render(<CameraStream src="http://example.invalid/stream" alt="cam" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('img')).toBeTruthy();
  });
});

describe('the libraries distributed with the page', () => {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as unknown;

  it('lists every dependency of the program with its licence and no development tool', () => {
    const names = productionPackages(lock).map((p) => p.name);
    const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
    for (const name of Object.keys(manifest.dependencies)) expect(names, name).toContain(name);
    expect(names).not.toContain('vitest');
    expect(noticesText(lock)).toContain('| react |');
  });
});
