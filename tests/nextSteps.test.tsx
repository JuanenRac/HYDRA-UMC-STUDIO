// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/nextSteps.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The next steps of the start screen: what is done, pending and unknown for every combination of what the server and the fleet report (including a
// server that does not answer and an account that may not read some routes), what asks for attention, what the person hides, and the panel.
// =============================================================================
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../src/i18n';
import { NextStepsPanel } from '../src/components/NextStepsPanel';
import {
  badgeCount, evaluateAttention, evaluateSteps, hide, isHidden, LATER_MS, NEXT_STEP_IDS, parseHidden, pendingSteps, restore, STEP_SCREEN,
  type NextStepsInput,
} from '../src/lib/nextSteps';
import type { NextStepsState } from '../src/lib/useNextSteps';
import { parseServerInfo } from '../src/lib/updatesView';
import { SCREENS } from '../src/nav/navModel';

afterEach(() => { cleanup(); });

const info = (controllerCount: number, robotCount: number) => parseServerInfo({ controllerCount, robotCount, hostname: 'cm5' });
const input = (patch: Partial<NextStepsInput> = {}): NextStepsInput => ({ info: info(1, 2), secondFactorOn: true, cameraCount: 1, robotsOffline: 0, studioLatest: null, ...patch });
const states = (value: NextStepsInput) => Object.fromEntries(evaluateSteps(value).map((step) => [step.id, step.state]));

describe('the steps', () => {
  it('has every step in order and each opens a screen that exists', () => {
    const steps = evaluateSteps(input());
    expect(steps.map((step) => step.id)).toEqual([...NEXT_STEP_IDS]);
    for (const id of NEXT_STEP_IDS) expect(Object.keys(SCREENS)).toContain(STEP_SCREEN[id]);
  });

  it('marks a finished installation as done, except what the server does not report', () => {
    expect(states(input())).toEqual({ server: 'done', controller: 'done', robot: 'done', second_factor: 'done', camera: 'done', phone: 'unknown', backup: 'unknown' });
  });

  it('marks what is missing as to do', () => {
    expect(states(input({ info: info(0, 0), secondFactorOn: false, cameraCount: 0 }))).toMatchObject({ controller: 'todo', robot: 'todo', second_factor: 'todo', camera: 'todo' });
  });

  it('leaves what could not be read unknown, never to do', () => {
    const value = states(input({ info: null, secondFactorOn: null, cameraCount: null }));
    expect(value).toMatchObject({ server: 'todo', controller: 'unknown', robot: 'unknown', second_factor: 'unknown', camera: 'unknown' });
    // an account that cannot read the second factor, with the server answering: only that one is unknown
    expect(states(input({ secondFactorOn: null }))).toMatchObject({ controller: 'done', second_factor: 'unknown' });
  });

  it('counts the cameras and the controllers it was told about', () => {
    const steps = evaluateSteps(input({ cameraCount: 3, info: info(2, 4) }));
    expect(steps.find((step) => step.id === 'camera')?.count).toBe(3);
    expect(steps.find((step) => step.id === 'controller')?.count).toBe(2);
    expect(steps.find((step) => step.id === 'phone')?.count).toBeUndefined();
  });
});

describe('what asks for attention', () => {
  it('is empty when all is well', () => {
    expect(evaluateAttention(input())).toEqual([]);
  });

  it('lists a server that does not answer first, then robots without a connection, then a newer Studio', () => {
    const items = evaluateAttention(input({ info: null, robotsOffline: 3, studioLatest: '0.9.0' }));
    expect(items.map((item) => item.id)).toEqual(['server_down', 'robots_offline', 'studio_update']);
    expect(items[1].count).toBe(3);
    expect(items[2].version).toBe('0.9.0');
    for (const item of items) expect(Object.keys(SCREENS)).toContain(item.screen);
  });

  it('does not say anything about robots when the fleet is not known', () => {
    expect(evaluateAttention(input({ robotsOffline: null })).map((item) => item.id)).toEqual([]);
  });
});

describe('what the person hides', () => {
  const t0 = 1_000_000;

  it('hides for a day with "later" and for ever with "does not apply"', () => {
    const map = hide(hide({}, 'camera', 'later', t0), 'phone', 'na', t0);
    expect(isHidden(map, 'camera', t0 + LATER_MS - 1)).toBe(true);
    expect(isHidden(map, 'camera', t0 + LATER_MS)).toBe(false);
    expect(isHidden(map, 'phone', t0 + 100 * LATER_MS)).toBe(true);
    expect(isHidden(map, 'robot', t0)).toBe(false);
  });

  it('shows a hidden step again', () => {
    expect(isHidden(restore(hide({}, 'camera', 'na', t0), 'camera'), 'camera', t0)).toBe(false);
  });

  it('reads a damaged storage as nothing hidden and drops what it does not know', () => {
    expect(parseHidden(null)).toEqual({});
    expect(parseHidden('not json')).toEqual({});
    expect(parseHidden('[1,2]')).toEqual({});
    expect(parseHidden(JSON.stringify({ camera: { kind: 'na', at: 5 }, madeup: { kind: 'na', at: 5 }, robot: { kind: 'forever', at: 5 }, phone: { kind: 'later', at: 'x' } }))).toEqual({ camera: { kind: 'na', at: 5 } });
  });

  it('counts only the steps to do that are not hidden, plus what asks for attention; unknown steps are not counted', () => {
    const steps = evaluateSteps(input({ info: info(0, 0), secondFactorOn: false, cameraCount: 0 }));
    expect(pendingSteps(steps, {}, t0).map((step) => step.id)).toEqual(['controller', 'robot', 'second_factor', 'camera']);
    const map = hide({}, 'camera', 'na', t0);
    expect(pendingSteps(steps, map, t0).map((step) => step.id)).toEqual(['controller', 'robot', 'second_factor']);
    expect(badgeCount(steps, [{ id: 'server_down', screen: 'adminServer' }], map, t0)).toBe(4);
    expect(badgeCount(evaluateSteps(input()), [], {}, t0)).toBe(0);
  });
});

function stateOf(value: NextStepsInput, patch: Partial<NextStepsState> = {}): NextStepsState {
  return {
    steps: evaluateSteps(value), attention: evaluateAttention(value), hidden: {}, badge: 0, loaded: true,
    refresh: vi.fn(), hideStep: vi.fn(), showStep: vi.fn(), ...patch,
  };
}

describe('the panel', () => {
  it('says it is loading before the first answer', () => {
    render(<NextStepsPanel state={stateOf(input(), { loaded: false })} onGo={vi.fn()} />);
    expect(screen.getByTestId('next-steps-loading')).toBeTruthy();
    expect(screen.queryByTestId('next-steps')).toBeNull();
  });

  it('shows the progress, a "?" for what the server does not report and opens the screen of a step', () => {
    const onGo = vi.fn();
    render(<NextStepsPanel state={stateOf(input({ cameraCount: 0 }))} onGo={onGo} />);
    expect(screen.getByTestId('next-steps-progress').textContent).toContain('4 of 7');
    expect(screen.getByTestId('next-step-phone').dataset.state).toBe('unknown');
    expect(screen.getByTestId('next-step-phone').textContent).toContain('counted neither as done nor as pending');
    expect(screen.queryByTestId('next-step-go-phone')).not.toBeNull(); // an unknown step can still be opened
    fireEvent.click(screen.getByTestId('next-step-go-camera'));
    expect(onGo).toHaveBeenCalledWith('cameras');
    expect(screen.queryByTestId('next-step-go-server')).toBeNull(); // a step that is done has no button
  });

  it('hides a step "for later" or as "does not apply", and shows it again', () => {
    const hideStep = vi.fn();
    const showStep = vi.fn();
    const value = input({ cameraCount: 0 });
    const { rerender } = render(<NextStepsPanel state={stateOf(value, { hideStep, showStep })} onGo={vi.fn()} />);
    fireEvent.click(screen.getByTestId('next-step-later-camera'));
    fireEvent.click(screen.getByTestId('next-step-na-camera'));
    expect(hideStep).toHaveBeenNthCalledWith(1, 'camera', 'later');
    expect(hideStep).toHaveBeenNthCalledWith(2, 'camera', 'na');
    rerender(<NextStepsPanel state={stateOf(value, { hideStep, showStep, hidden: hide({}, 'camera', 'na', Date.now()) })} onGo={vi.fn()} />);
    expect(screen.queryByTestId('next-step-camera')).toBeNull();
    expect(screen.getByTestId('next-steps-hidden').textContent).toContain('1');
    fireEvent.click(screen.getByTestId('next-step-show-camera'));
    expect(showStep).toHaveBeenCalledWith('camera');
  });

  it('lists what asks for attention with a way to open it, and says when all is done', () => {
    const onGo = vi.fn();
    render(<NextStepsPanel state={stateOf(input({ info: null, robotsOffline: null }))} onGo={onGo} />);
    expect(screen.getByTestId('next-steps-attention-server_down')).toBeTruthy();
    fireEvent.click(screen.getByTestId('next-steps-attention-server_down').querySelector('button') as HTMLElement);
    expect(onGo).toHaveBeenCalledWith('adminServer');
    cleanup();
    const finished = stateOf(input(), { steps: evaluateSteps(input()).map((step) => ({ ...step, state: 'done' as const })) });
    render(<NextStepsPanel state={finished} onGo={vi.fn()} />);
    expect(screen.getByTestId('next-steps-all-done')).toBeTruthy();
  });

  it('asks again when told to', () => {
    const refresh = vi.fn();
    render(<NextStepsPanel state={stateOf(input(), { refresh })} onGo={vi.fn()} />);
    fireEvent.click(screen.getByTestId('next-steps-refresh'));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
