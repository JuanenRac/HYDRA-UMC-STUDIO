// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/operatorSafety.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// What the operator is told, and what is never done without asking: stops, warnings, protections, saving, renewing the session.
// =============================================================================
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { createElement, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NumberInput } from '../src/components/NumberInput';
import { useAuthSession } from '../src/hooks/useAuthSession';
import { useWorkFiles } from '../src/hooks/useWorkFiles';
import { failureCodeFor } from '../src/lib/commandResult';
import { flashPreflight } from '../src/lib/canOta';
import { createGamepadModeEngine, DEFAULT_GAMEPAD_MODE, type GamepadFrame, type PadLike } from '../src/lib/gamepadMode';
import { keepEdits, loweredProtections, notApplied, securityWarningLines, type SecurityState } from '../src/lib/serverSecurity';
import { kinematicsChecked } from '../src/lib/robotModels';
import { saveLoginTokens } from '../src/lib/session';
import { applyRobotCommandMutation, rollbackRobotCommand } from '../src/robotCommandTransition';
import type { RobotState } from '../src/store';
import { clearStopUnconfirmed, markStopUnconfirmed, stopUnconfirmed } from '../src/lib/stopFlag';
import de from '../src/locales/de.json';
import en from '../src/locales/en.json';
import es from '../src/locales/es.json';
import fr from '../src/locales/fr.json';
import itLocale from '../src/locales/it.json';
import ja from '../src/locales/ja.json';
import pt from '../src/locales/pt.json';
import zh from '../src/locales/zh.json';

const LOCALES = { en, es, de, fr, it: itLocale, ja, zh, pt } as unknown as Record<string, Record<string, Record<string, unknown>>>;

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('stops', () => {
  it('a latched global stop is its own failure', () => {
    expect(failureCodeFor(423, 'global-stop-latched')).toBe('global_stop_latched');
  });

  it('STOP ALL of the pad goes out without the focus of the window', () => {
    const engine = createGamepadModeEngine({ ...DEFAULT_GAMEPAD_MODE });
    const pad = (down: number[]): PadLike => ({ buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })), axes: [0, 0, 0, 0] });
    const frame = (over: Partial<GamepadFrame> & { pad: PadLike }): GamepadFrame => ({ armed: true, focused: true, canMove: true, unanswered: 0, nowMs: 0, mapping: { B8: 'STOP ALL' }, ...over });
    engine.step(frame({ pad: pad([]) }));
    expect(engine.step(frame({ pad: pad([8]), focused: false, nowMs: 50 })).events).toEqual([expect.objectContaining({ type: 'press' })]);
  });

  it('an unconfirmed global stop outlives the page', () => {
    expect(stopUnconfirmed()).toBe(false);
    markStopUnconfirmed();
    expect(stopUnconfirmed()).toBe(true);
    clearStopUnconfirmed();
    expect(stopUnconfirmed()).toBe(false);
  });

  it('the stop of the group is not called STOP ALL, and no language calls the disable order a switching off of safe mode', () => {
    for (const [language, texts] of Object.entries(LOCALES)) {
      expect(texts.robot_detail.stop_all, language).not.toBe(texts.robot_detail.estop);
    }
    expect(en.robot_detail.stop_all).toBe('STOP GROUP');
    expect(en.command_issue.listen_only).not.toContain('safe-mode disable');
    expect(es.command_issue.listen_only).not.toContain('desactivación del modo seguro');
    expect(en.command_issue.network).not.toContain('NOT sent');
  });
});

describe('server administration', () => {
  it('says every warning once and does not drop a code it does not know', () => {
    const lines = securityWarningLines(['camera_open', 'device_tokens_on', 'something_new', 'camera_open']);
    expect(lines.map(l => l.code)).toEqual(['camera_open', 'device_tokens_on', 'something_new']);
    expect(lines[2].key).toBe('ecosystem.admin_security_unknown_warning');
    for (const texts of Object.values(LOCALES)) {
      for (const line of lines) expect(texts.ecosystem[line.key.split('.')[1]]).toBeTruthy();
    }
  });

  it('names every protection a change takes away', () => {
    const state = {
      safety: { publishGlobalStop: { value: true }, latchGlobalStop: { value: true }, estopWatchMs: { value: 500 }, globalStopSigning: { value: true } },
      production: { requireAsymmetricSignature: { value: true } },
      jobDispatcher: { stopRelay: { enabled: { value: true }, silentRobot: 'withhold' } },
    } as unknown as SecurityState;
    expect(loweredProtections(state, { safety: { publishGlobalStop: false, latchGlobalStop: false, estopWatchMs: 0, globalStopKey: null } })).toEqual(['publish', 'latch', 'watch', 'signing']);
    expect(loweredProtections(state, { production: { requireAsymmetricSignature: false } })).toEqual(['asymmetric']);
    expect(loweredProtections(state, { jobDispatcher: { stopRelay: { enabled: false, silentRobot: 'server-state' } } })).toEqual(['relay', 'silent']);
    expect(loweredProtections(state, { safety: { publishGlobalStop: true, estopWatchMs: 800 } })).toEqual([]);
  });

  it('keeps what is being typed and takes the server value for what nobody touched', () => {
    expect(keepEdits('typed', 'old', 'new')).toBe('typed');
    expect(keepEdits('old', 'old', 'new')).toBe('new');
    expect(keepEdits({ a: 1, b: 9 }, { a: 1, b: 2 }, { a: 5, b: 2 })).toEqual({ a: 5, b: 9 });
  });

  it('tells a stored change from a 200 that stored nothing', () => {
    const state = { production: { rdpLevel: { value: 0 } } } as unknown as SecurityState;
    expect(notApplied({ production: { rdpLevel: 1 } }, state)).toBe(true);
    expect(notApplied({ production: { rdpLevel: 0 } }, state)).toBe(false);
  });
});

describe('boards and models', () => {
  it('a board that reports 0.2.x is not upgraded blindly with another 0.2', () => {
    const input = { hardwareId: '0x47343031', versionTag: '0.2.5', installedVersion: '0.2.x', allowDowngrade: false, eraseFram: false };
    expect(flashPreflight(input)).toBe('patch_unknown');
    expect(flashPreflight({ ...input, allowDowngrade: true })).toBeNull();
    expect(flashPreflight({ ...input, versionTag: '0.3.0' })).toBeNull();
  });

  it('only the model tried on a real arm is marked as checked', () => {
    expect(kinematicsChecked('Parol6 (6-DOF)')).toBe(true);
    expect(kinematicsChecked('UR5e (6-DOF)')).toBe(false);
  });
});

describe('typing a number', () => {
  function Box() {
    const [value, setValue] = useState(0);
    return createElement('div', null, createElement(NumberInput, { value, onValue: setValue, 'aria-label': 'n' }), createElement('output', null, String(value)));
  }

  it('a minus sign and a decimal point survive', () => {
    render(createElement(Box));
    const box = screen.getByLabelText('n') as HTMLInputElement;
    for (const text of ['-', '-9', '-90']) fireEvent.change(box, { target: { value: text } });
    expect(screen.getByRole('status').textContent).toBe('-90');
    fireEvent.change(box, { target: { value: '-90.' } });
    expect(box.value).toBe('-90.');
    fireEvent.change(box, { target: { value: '-90.5' } });
    expect(screen.getByRole('status').textContent).toBe('-90.5');
  });
});

describe('saving a Work', () => {
  const base = { robotId: 3, robotName: 'Arm', worksPaths: undefined, authToken: 'tok', recordedPoints: [{ x: 1 }], selectedWorkFile: 'a.json', onSaved: () => undefined };

  it('asks before replacing a file and keeps the dialog open when the server refuses', async () => {
    let uploads = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('index.json')) return answer(200, ['a.json']);
      uploads += 1;
      return answer(507, { error: 'disk full' });
    });
    const { result } = renderHook(() => useWorkFiles(base));
    await waitFor(() => expect(result.current.workFiles).toEqual(['a.json']));
    act(() => result.current.saveWorkFile());
    await act(() => result.current.confirmSave());
    expect(uploads).toBe(0);
    expect(result.current.saveProblem).toEqual({ kind: 'exists', name: 'a.json' });
    await act(() => result.current.confirmSave());
    expect(uploads).toBe(1);
    expect(result.current.saveProblem).toEqual({ kind: 'failed', reason: 'disk full' });
    expect(result.current.nameToSave).toBe('a');
  });
});

describe('renewing the session', () => {
  it('spends one token for two callers and does not call a network cut a refusal', async () => {
    saveLoginTokens('old', 'r1', undefined, false);
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    const { result } = renderHook(() => useAuthSession());
    await act(async () => { await Promise.all([result.current.attemptTokenRefresh(), result.current.attemptTokenRefresh()]); });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.current.sessionRefused()).toBe(false);
    fetch.mockResolvedValue(answer(401, {}));
    await act(async () => { await result.current.attemptTokenRefresh(); });
    expect(result.current.sessionRefused()).toBe(true);
  });
});

describe('undoing a refused order', () => {
  it('does not bring back what another screen stopped in between', () => {
    const generations: Record<number, number> = {};
    const before = [{ id: 1, playbackState: { isPlaying: false }, valves: [false] }] as unknown as RobotState[];
    const sent = applyRobotCommandMutation(before, [1], () => ({ playbackState: { isPlaying: true }, valves: [true] }) as unknown as Partial<RobotState>, generations);
    const stopped = sent.robots.map(r => ({ ...r, playbackState: { isPlaying: false, activeStep: -1 } })) as unknown as RobotState[];
    const [after] = rollbackRobotCommand(stopped, sent.snapshots, sent.myGeneration, generations, sent.changes);
    expect(after.playbackState).toEqual({ isPlaying: false, activeStep: -1 });
    expect((after as unknown as { valves: boolean[] }).valves).toEqual([false]);
  });
});
