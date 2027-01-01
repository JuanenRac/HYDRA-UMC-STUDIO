// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/commandSending.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// What leaves this window and what the operator is told: the sender of robot commands (guards, rollback, warnings),
// the time limit of STOP and the direction and refusal of the Cartesian jog.
// =============================================================================
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useRobotCommandSender } from '../src/hooks/useRobotCommandSender';
import { useRobotCommands as robotCommands } from '../src/hooks/useRobotCommands';
import { postRobotCommand, STOP_RETRY_DELAY_MS, STOP_TIMEOUT_MS } from '../src/lib/robotCommandPost';
import { jointsToCartesianForModel } from '../src/examples/robotKinematicsDispatch';
import { resetStudioPrefs, setStudioPrefs } from '../src/lib/studioPrefs';
import { resetAccessStores, setRobotMode } from '../src/lib/accessStore';
import { defaultControllers, type HydraController, type RobotState } from '../src/store';

const MODEL = 'Parol6 (6-DOF)';
const robot = { ...(defaultControllers[0].robots[0] as RobotState), id: 1, model: MODEL, combinedWith: [] } as RobotState;

const answer = (status: number, body: unknown = {}) =>
  vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

/** A server that never answers: only the abort of the caller ends the request. */
const silent = () => vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
  init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
}));

function sender() {
  let controllers: HydraController[] = [{ ...defaultControllers[0], id: 'c1', robots: [robot] }];
  const controllersRef = { current: controllers };
  const reportCommandIssue = vi.fn();
  const view = renderHook(() => useRobotCommandSender({
    attemptTokenRefresh: async () => false,
    commandSequence: { next: () => 1 } as never,
    controllersRef,
    activeControllerIdRef: { current: 'c1' },
    setControllers: (next) => {
      controllers = typeof next === 'function' ? next(controllers) : next;
      controllersRef.current = controllers;
    },
    skipNextSaveRef: { current: false },
    applyRobotDelta: vi.fn(),
    reportCommandIssue,
  }));
  const shown = () => controllers[0].robots[0];
  return { api: () => view.result.current, reportCommandIssue, shown };
}

const speed = (value: number) => (r: RobotState) => ({ playbackState: { ...r.playbackState, speed: value } as RobotState['playbackState'] });

beforeEach(() => { resetAccessStores(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); resetAccessStores(); });

describe('sending a robot command', () => {
  it('undoes the change on screen and says so when the server refuses, a STOP included', async () => {
    vi.stubGlobal('fetch', answer(500));
    for (const command of ['speed', 'stop']) {
      const h = sender();
      const before = h.shown().playbackState?.speed;
      await act(async () => { await h.api().sendRobotCommand(1, command, undefined, speed(321)); });
      expect(h.shown().playbackState?.speed).toBe(before);
      expect(h.reportCommandIssue).toHaveBeenCalledWith(expect.objectContaining({ code: 'server', command, robotIds: [1] }));
    }
  });

  it('keeps the change and says nothing when the server accepts', async () => {
    vi.stubGlobal('fetch', answer(200, { success: true }));
    const h = sender();
    await act(async () => { await h.api().sendRobotCommand(1, 'speed', { speed: 321 }, speed(321)); });
    expect(h.shown().playbackState?.speed).toBe(321);
    expect(h.reportCommandIssue).not.toHaveBeenCalled();
  });

  it('sends nothing for a robot in Sim mode', async () => {
    const fetchMock = answer(200);
    vi.stubGlobal('fetch', fetchMock);
    setRobotMode(1, 'sim');
    const h = sender();
    await act(async () => { await h.api().sendRobotCommand(1, 'play'); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.reportCommandIssue).toHaveBeenCalledWith(expect.objectContaining({ code: 'sim_blocked' }));
  });

  it('sends only STOP when this window only listens', async () => {
    const fetchMock = answer(200, { success: true });
    vi.stubGlobal('fetch', fetchMock);
    setStudioPrefs({ listenOnly: true });
    const h = sender();
    await act(async () => { await h.api().sendRobotCommand(1, 'play'); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.reportCommandIssue).toHaveBeenCalledWith(expect.objectContaining({ code: 'listen_only' }));
    await act(async () => { await h.api().sendRobotCommand(1, 'stop'); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resetStudioPrefs();
  });

  it('sends nothing for a jog beyond the limit', async () => {
    const fetchMock = answer(200);
    vi.stubGlobal('fetch', fetchMock);
    const h = sender();
    await act(async () => { await h.api().sendRobotCommand(1, 'jog', { axis: 'x', amount: 100000, target: 'robot' }); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.reportCommandIssue).toHaveBeenCalledWith(expect.objectContaining({ code: 'jog_limit' }));
  });
});

describe('a STOP that nobody answers', () => {
  const deps = { attemptTokenRefresh: async () => false, commandSequence: { next: () => 1 } };

  it('is given up after its time limit, sent once more and then reported as not delivered', async () => {
    vi.useFakeTimers();
    const fetchMock = silent();
    vi.stubGlobal('fetch', fetchMock);
    const result = postRobotCommand(deps, 1, 'stop');
    await vi.advanceTimersByTimeAsync(2 * STOP_TIMEOUT_MS + STOP_RETRY_DELAY_MS);
    await expect(result).resolves.toMatchObject({ ok: false, code: 'network' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not repeat a movement', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('down'); });
    vi.stubGlobal('fetch', fetchMock);
    await expect(postRobotCommand(deps, 1, 'play')).resolves.toMatchObject({ code: 'network' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('the Cartesian jog', () => {
  const joints = { j1: 0, j2: -45, j3: 45, j4: 0, j5: 90, j6: 0 };

  function jog(dx: number, step: number) {
    const send = vi.fn();
    const report = vi.fn();
    const api = robotCommands({ robot: { ...robot, joints }, jogStep: step, sendRobotCommand: send, updateRobot: vi.fn(), reportCommandIssue: report, stopPlayback: vi.fn() });
    api.handleXYZJog(dx, 0, 0);
    return { send, report };
  }

  it('moves towards the side that was asked for', () => {
    const start = jointsToCartesianForModel(MODEL, joints);
    for (const direction of [1, -1]) {
      const { send, report } = jog(direction, 1);
      expect(report).not.toHaveBeenCalled();
      expect(send).toHaveBeenCalledTimes(1);
      const params = send.mock.calls[0][2];
      expect(params.amount).toBe(direction);
      expect(Math.sign(jointsToCartesianForModel(MODEL, params.joints).x - start.x)).toBe(direction);
    }
  });

  it('says where the tool ends up, so the server does not keep adding steps to an old position', () => {
    const start = jointsToCartesianForModel(MODEL, joints);
    const { send } = jog(1, 1);
    expect(send.mock.calls[0][2].position.x).toBeCloseTo(start.x + 1, 6);
    expect(send.mock.calls[0][2].position.y).toBeCloseTo(start.y, 6);
  });

  it('sends nothing and says so when the arm cannot put the tool there', () => {
    const { send, report } = jog(1, 5000);
    expect(send).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ code: 'jog_unreachable' }));
  });

  it('caps the turn of the base like any other jog', () => {
    const send = vi.fn();
    const report = vi.fn();
    const api = robotCommands({ robot: { ...robot, joints }, jogStep: 100, sendRobotCommand: send, updateRobot: vi.fn(), reportCommandIssue: report, stopPlayback: vi.fn() });
    api.handleJ1Jog(1);
    expect(send).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ code: 'jog_jump' }));
  });

  it('sends nothing and says so when the step would swing a joint a long way', () => {
    const { send, report } = jog(-1, 120);
    expect(send).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ code: 'jog_jump', robotIds: [1] }));
  });
});
