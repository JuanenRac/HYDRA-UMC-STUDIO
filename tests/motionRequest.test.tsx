// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/motionRequest.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The motion request of version 2.0 from the client side: off by default, sent only when the option is on and the server announces it, only for the moves the request says
// exactly, the option and the preset in Configuration > Preferences, and the eight languages.
// =============================================================================
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import '../src/i18n';
import { PreferencesTab } from '../src/components/config/PreferencesTab';
import { activeMotionRequest, motionAnnounced, motionRequestFor, refreshMotionCapability, setMotionAnnounced } from '../src/lib/motionRequest';
import { postRobotCommand } from '../src/lib/robotCommandPost';
import { getStudioPrefs, resetStudioPrefs, setStudioPrefs } from '../src/lib/studioPrefs';

const joints = { j1: 1, j2: 2, j3: 3, j4: 4, j5: 5, j6: 6 };

function serve(handler: (url: string) => { status: number; body: unknown }) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const reply = handler(String(input));
    return { ok: reply.status < 300, status: reply.status, headers: new Headers(), json: async () => reply.body } as unknown as Response;
  }));
  return calls;
}
const post = (command: string, params?: Record<string, unknown>) => postRobotCommand({ attemptTokenRefresh: async () => false, commandSequence: { next: () => 7 } }, 3, command, params);

beforeEach(() => { localStorage.clear(); resetStudioPrefs(); setMotionAnnounced('unknown'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetStudioPrefs(); setMotionAnnounced('unknown'); });

describe('the version 2.0 request that says a command', () => {
  it('translates the joint sliders, a plain jog and the reset of the arm', () => {
    expect(motionRequestFor('joints', { joints }, 'medium')).toEqual({ schema_version: '2.0', motion_type: 'joint', target: { joints }, preset: 'medium' });
    expect(motionRequestFor('jog', { axis: 'x', amount: 5, target: 'robot' }, 'slow')).toEqual({ schema_version: '2.0', motion_type: 'jog', target: { axis: 'x', amount: 5 }, preset: 'slow' });
    expect(motionRequestFor('jog', { axis: 'a', amount: -1, absolute: true }, 'slow')?.target).toEqual({ axis: 'a', amount: -1, absolute: true });
    expect(motionRequestFor('jog', { axis: 'x', amount: 0, target: 'robot', joints }, 'slow')?.target).toEqual({ joints });
    expect(motionRequestFor('reset', { target: 'robot', joints }, 'slow')).toEqual({ schema_version: '2.0', motion_type: 'home', target: {}, preset: 'slow' });
  });

  it('leaves alone what it cannot say exactly', () => {
    expect(motionRequestFor('jog', { axis: 'x', amount: 5, joints }, 'slow')).toBeNull();
    expect(motionRequestFor('jog', { axis: 'tx', amount: 5 }, 'slow')).toBeNull();
    expect(motionRequestFor('jog', { axis: 'x', amount: Number.NaN }, 'slow')).toBeNull();
    expect(motionRequestFor('joints', { joints: { ...joints, j6: undefined } }, 'slow')).toBeNull();
    expect(motionRequestFor('reset', { target: 'xytable' }, 'slow')).toBeNull();
    for (const command of ['stop', 'play', 'table', 'speed', 'valve']) expect(motionRequestFor(command, {}, 'slow'), command).toBeNull();
  });
});

describe('when it is sent', () => {
  it('is off by default and needs both the option and the announcement', () => {
    expect(getStudioPrefs().motionV2).toBe(false);
    setMotionAnnounced('yes');
    expect(activeMotionRequest('joints', { joints })).toBeNull();
    setStudioPrefs({ motionV2: true });
    expect(activeMotionRequest('joints', { joints })?.preset).toBe('slow');
    setMotionAnnounced('no');
    expect(activeMotionRequest('joints', { joints })).toBeNull();
  });

  it('asks the server and takes a refusal or an old server as no', async () => {
    serve(() => ({ status: 200, body: { motion_v2: true, max_preset: 'slow' } }));
    expect(await refreshMotionCapability()).toBe('yes');
    serve(() => ({ status: 404, body: null }));
    expect(await refreshMotionCapability()).toBe('no');
    expect(motionAnnounced()).toBe('no');
  });

  it('posts to the motion route with the controller in a header, and to the command route otherwise', async () => {
    setStudioPrefs({ motionV2: true, motionPreset: 'fast' });
    setMotionAnnounced('yes');
    const calls = serve(() => ({ status: 200, body: { success: true } }));
    await post('joints', { joints });
    await post('stop', {});
    expect(calls[0]!.url).toContain('/api/robot/3/motion');
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ schema_version: '2.0', motion_type: 'joint', target: { joints }, preset: 'fast', seq: 7 });
    expect(new Headers(calls[0]!.init?.headers).get('X-Controller-Id')).toBeTruthy();
    expect(calls[1]!.url).toContain('/api/robot/3/command');
  });

  it('stops using it when the server says it was switched off', async () => {
    setStudioPrefs({ motionV2: true });
    setMotionAnnounced('yes');
    const calls = serve(() => ({ status: 404, body: { error: 'off', code: 'motion-v2-disabled' } }));
    const result = await post('joints', { joints });
    expect(result.ok).toBe(false);
    expect(motionAnnounced()).toBe('no');
    expect(calls).toHaveLength(1);
  });
});

describe('Configuration > Preferences', () => {
  it('turns the option on, shows what the server says and lets the preset be chosen', async () => {
    serve(() => ({ status: 200, body: { motion_v2: false } }));
    render(<PreferencesTab />);
    const preset = screen.getByTestId('prefs-motion-preset') as HTMLSelectElement;
    expect(preset.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('prefs-motion-v2'));
    await waitFor(() => expect(screen.getByTestId('prefs-motion-server')).toBeTruthy());
    fireEvent.change(preset, { target: { value: 'medium' } });
    expect(getStudioPrefs()).toMatchObject({ motionV2: true, motionPreset: 'medium' });
  });

  it('has its texts in the eight languages', () => {
    const keys = ['motion_title', 'motion_v2', 'motion_v2_hint', 'motion_preset', 'motion_server_yes', 'motion_server_no', 'tip_motion_v2', 'tip_motion_preset'];
    const read = (language: string) => (JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as { prefs: Record<string, string> }).prefs;
    for (const language of ['es', 'de', 'fr', 'it', 'ja', 'zh', 'pt']) {
      for (const key of keys) {
        expect(read(language)[key]?.length, `${language} ${key}`).toBeGreaterThan(0);
        expect(read(language)[key], `${language} ${key}`).not.toBe(read('en')[key]);
      }
    }
  });
});
