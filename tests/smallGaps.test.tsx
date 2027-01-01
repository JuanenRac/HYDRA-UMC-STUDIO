// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/smallGaps.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Small things the person using the screens has to be told, or must be able to do.
// =============================================================================
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/i18n';
import manifest from '../hydra-umc.project.json';
import { downloadPackage } from '../scripts/mesh_pack.mjs';
import { ATCToolsConfig } from '../src/components/ATCToolsConfig';
import { CamerasView } from '../src/components/CamerasView';
import { RobotsCatalogView } from '../src/components/RobotsCatalogView';
import { usePlayback } from '../src/hooks/usePlayback';
import { STUDIO_VERSION } from '../src/lib/studioVersion';
import { serverClient } from '../src/lib/serverClient';
import { ScreenHost } from '../src/nav/ScreenHost';
import { defaultControllers, type RobotState } from '../src/store';
import { HydraStoreProviders } from '../src/storeContexts';
import de from '../src/locales/de.json';
import fr from '../src/locales/fr.json';
import italian from '../src/locales/it.json';
import zh from '../src/locales/zh.json';

vi.mock('@react-three/fiber', () => ({ Canvas: () => null, useFrame: () => {}, useLoader: () => null, useThree: () => ({}) }));
vi.mock('@react-three/drei', () => ({ OrbitControls: () => null, Grid: () => null, Box: () => null, Cylinder: () => null, Environment: () => null, ContactShadows: () => null }));
vi.mock('../src/components/3d/Shared3DEnvironment', () => ({ Shared3DEnvironment: () => null }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const robot = defaultControllers[0].robots[0] as RobotState;

function mount(node: React.ReactElement, value: Record<string, unknown> = {}) {
  render(<HydraStoreProviders value={{ robots: [robot], cameras: defaultControllers[0].cameras, updateRobot: vi.fn(), updateCamera: vi.fn(), sendRobotCommand: vi.fn(), settings: {}, updateSettings: vi.fn(), authToken: 't', ...value } as never}>{node}</HydraStoreProviders>);
}

describe('what the screens say', () => {
  it('a photo that was not saved is said', async () => {
    vi.spyOn(serverClient, 'postCameraByIdSnapshot').mockRejectedValue(new Error('offline'));
    const cameras = defaultControllers[0].cameras.map(c => ({ ...c, connected: true }));
    mount(<CamerasView />, { cameras });
    const buttons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-camera'));
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(screen.getByText('The photo was not saved.')).toBeTruthy());
    expect(screen.queryByText(/Hailo-8 AI/)).toBeNull();
    expect(screen.queryByText('1080p 60fps')).toBeNull();
  });

  it('an invalid tool changer file is said', async () => {
    mount(<ATCToolsConfig />, { robots: [{ ...robot, atc: { type: 'vertical_panel', panelGrid: '2x2', revolverSlots: 8, tools: [] } }] });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['not json'], 'atc.json')] } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/not a valid tool changer/));
  });

  it('a selected robot that is gone is said, and another one is only taken when it is chosen', () => {
    const go = vi.fn();
    mount(<ScreenHost view="robot" selectedRobotId={999} hideUI={false} onNavigateToRobot={go} nextSteps={{} as never} onGo={vi.fn()} />);
    expect(screen.getByTestId('robot-gone').textContent).toContain('no longer on this controller');
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: robot.name }));
    expect(go).toHaveBeenCalledWith(robot.id);
  });

  it('the switch of a robot model is a button of its own', () => {
    const updateSettings = vi.fn();
    mount(<RobotsCatalogView />, { updateSettings });
    const toggle = screen.getAllByRole('button').find(b => b.getAttribute('aria-pressed') !== null) as HTMLElement;
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.parentElement?.closest('button')).toBeNull();
    fireEvent.click(toggle);
    expect(updateSettings).toHaveBeenCalled();
  });

  it('the version is the one of the project manifest', () => {
    expect(STUDIO_VERSION).toBe(manifest.version);
  });
});

describe('the path preview', () => {
  it.each([[{ isPlaying: true }], [{ isPaused: true }]])('does not send play when the robot is no longer stopped: %o', async (state) => {
    window.localStorage.clear();
    const sendRobotCommand = vi.fn(async () => undefined);
    const onPlayBlocked = vi.fn();
    const point = { id: 1, name: 'P1', joints: { j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0 }, pos: { x: 1, y: 0, z: 0, a: 0, b: 0, c: 0 } };
    const stopped = { ...robot, recordedPoints: [point], playbackState: { isPlaying: false, isPaused: false, activeStep: -1 } } as unknown as RobotState;
    const view = renderHook(({ r }: { r: RobotState }) => usePlayback({ robot: r, sendRobotCommand: sendRobotCommand as never, updateRobot: vi.fn(), onPlayBlocked }), { initialProps: { r: stopped } });
    act(() => view.result.current.changePreviewOn(true));
    await act(async () => { await view.result.current.handlePlay(); });
    view.rerender({ r: { ...stopped, playbackState: { ...stopped.playbackState, ...state } } as RobotState });
    act(() => view.result.current.runPendingPreview());
    expect(sendRobotCommand).not.toHaveBeenCalled();
    expect(onPlayBlocked).toHaveBeenCalledTimes(1);
  });
});

describe('the example of scattered points', () => {
  it('has the same points on every load', async () => {
    vi.resetModules();
    const first = (await import('../src/examples/list/example-24-chaotic-nodes')).default.points;
    vi.resetModules();
    const second = (await import('../src/examples/list/example-24-chaotic-nodes')).default.points;
    expect(second).toEqual(first);
  });
});

describe('the download of the meshes', () => {
  it('goes on past the time limit while data keeps arriving, and stops when nothing does', async () => {
    const body = Buffer.alloc(600, 7);
    const pack = { size: body.length, sha256: createHash('sha256').update(body).digest('hex') };
    const server = http.createServer((req, res) => {
      res.writeHead(200);
      let sent = 0;
      const next = () => {
        if (req.url === '/stalls' && sent === 200) return;
        res.write(body.subarray(sent, sent + 100));
        sent += 100;
        if (sent < body.length) setTimeout(next, 150); else res.end();
      };
      next();
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const dest = path.join(os.tmpdir(), `studio-mesh-${process.pid}.part`);
    try {
      await downloadPackage(`${base}/slow`, pack, dest, 0.5); // 750 ms in all, never 500 ms of silence
      await expect(downloadPackage(`${base}/stalls`, pack, dest, 0.5)).rejects.toMatchObject({ key: 'failed' });
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

describe('texts and workflows', () => {
  it('the CAN transport description names both groups of boards in German, French and Italian', () => {
    for (const catalog of [de, fr, italian]) expect(JSON.stringify(catalog)).toMatch(/"can_ota_desc":"[^"]*HYDRA \(/);
  });

  it('in Chinese the droid stop does not use the word of the robot arms', () => {
    expect(JSON.stringify(zh.droidEstop)).not.toMatch(/(?<!足式)机器人/);
  });

  it('each build keeps its own failure notice', () => {
    const titles = ['dist-build', 'package-build'].map(name => {
      const text = readFileSync(`.github/workflows/${name}.yml`, 'utf8');
      const title = /gh issue create[^\n]*--title "([^"]+)"/.exec(text)?.[1] ?? '';
      expect(text).toContain(`select(.title == "${title}")`);
      return title;
    });
    expect(new Set(titles).size).toBe(2);
  });

  it('the CAN mode selector that saved nothing is gone', () => {
    expect(readFileSync('src/components/config/ControllersTab.tsx', 'utf8')).not.toContain('ct_canmode');
  });

  it('the robot number of the address is read once, not on every change of theme', () => {
    const text = readFileSync('src/Dashboard.tsx', 'utf8');
    const effect = text.slice(text.indexOf("get('robotId')"));
    expect(effect.slice(0, effect.indexOf('useEffect'))).toContain('}, []);');
  });
});
