// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/appUpdates.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The section "Android apps" of Configuration, Updates, against a simulated server: switched off, what it holds, the upload of an APK as it is, a refusal, the proof of
// a recent sign-in the server asks for and taking an app away. Evidence: simulator.
// =============================================================================
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../src/i18n';
import { AppUpdatesPanel } from '../src/components/config/AppUpdatesPanel';
import { appRefusalKey, parseAppsStatus, uploadApp } from '../src/lib/appUpdates';
import en from '../src/locales/en.json';

const app = (name: string, patch: Record<string, unknown> = {}) => ({
  app: name, packageName: 'com.hydraumc.control', versionName: '0.8.1.2', versionCode: 81, size: 4_800_000, sha256: 'ab'.repeat(32), signerSha256: ['cd'.repeat(32)], source: 'upload', addedAt: '2030-01-01T00:00:00Z', ...patch,
});
const status = (apps: unknown[] = [], maxBytes = 200 * 1024 * 1024) => ({ maxBytes, signerPinned: false, apps });

type Reply = { status: number; body?: unknown };
function serve(routes: Record<string, Reply[]>) {
  const seen: Array<{ url: string; method: string; body: unknown; type: string }> = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    seen.push({ url, method, body: init?.body, type: new Headers(init?.headers).get('Content-Type') ?? '' });
    const key = Object.keys(routes).sort((a, b) => b.length - a.length).find((route) => `${method} ${url}`.includes(route) || url.includes(route));
    const list = key ? routes[key] : [{ status: 404 }];
    const reply = list.length > 1 ? (list.shift() as Reply) : list[0];
    return { ok: reply.status < 300, status: reply.status, headers: new Headers(), json: async () => reply.body ?? {} } as unknown as Response;
  }));
  return seen;
}
const find = (id: string) => screen.findByTestId(id);
const choose = async () => fireEvent.change(await find('apps-file'), { target: { files: [new File(['the app'], 'app.apk')] } });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Android apps handed out by the server', () => {
  it('says so when the server does not hand out apps', async () => {
    serve({ '/api/admin/app-updates': [{ status: 404 }] });
    render(<AppUpdatesPanel />);
    expect((await find('apps-unavailable')).textContent).toBe(en.apps.off);
    expect(screen.queryByTestId('apps-file')).toBeNull();
  });

  it('shows the version held of each app, and offers to take away only an uploaded one', async () => {
    serve({ '/api/admin/app-updates': [{ status: 200, body: status([app('phone'), app('watch', { versionName: '0.3.8', versionCode: 31, source: 'bundle' })]) }] });
    render(<AppUpdatesPanel />);
    expect((await find('apps-row-phone')).textContent).toContain('0.8.1.2 (81)');
    expect(screen.getByTestId('apps-row-watch').textContent).toContain('0.3.8 (31)');
    expect(screen.getByTestId('apps-remove-phone')).toBeTruthy();
    expect(screen.queryByTestId('apps-remove-watch')).toBeNull();
  });

  it('sends the APK as it is and shows what the server then holds', async () => {
    const seen = serve({ '/api/admin/app-updates/upload': [{ status: 200, body: status([app('phone')]) }], '/api/admin/app-updates': [{ status: 200, body: status() }] });
    render(<AppUpdatesPanel />);
    expect((await find('apps-row-phone')).textContent).toContain(en.apps.none);
    await choose();
    fireEvent.click(screen.getByTestId('apps-upload'));
    expect((await find('apps-message')).textContent).toBe(en.apps.uploaded);
    expect(screen.getByTestId('apps-row-phone').textContent).toContain('0.8.1.2');
    const sent = seen.find((call) => call.url.includes('/upload'));
    expect(sent?.method).toBe('POST');
    expect(sent?.type).toBe('application/octet-stream');
    expect(sent?.body).toBeInstanceOf(Blob);
  });

  it('says why the server refused the file', async () => {
    serve({ '/api/admin/app-updates/upload': [{ status: 409, body: { error: 'The server already holds version 0.8.1.2', code: 'app_not_newer' } }], '/api/admin/app-updates': [{ status: 200, body: status() }] });
    render(<AppUpdatesPanel />);
    await choose();
    fireEvent.click(screen.getByTestId('apps-upload'));
    expect((await find('apps-message')).textContent).toContain(en.apps.refused_app_not_newer);
  });

  it('asks for the password when the server wants a recent sign-in', async () => {
    serve({ '/api/admin/app-updates/upload': [{ status: 403, body: { code: 'REAUTH_REQUIRED' } }], '/api/admin/app-updates': [{ status: 200, body: status() }] });
    render(<AppUpdatesPanel />);
    await choose();
    fireEvent.click(screen.getByTestId('apps-upload'));
    expect((await find('apps-message')).textContent).toBe(en.guard.start_reauth);
    expect(await find('apps-proof-password')).toBeTruthy();
    await waitFor(() => expect((screen.getByTestId('apps-upload') as HTMLButtonElement).disabled).toBe(true));
  });

  it('takes an uploaded app away', async () => {
    const seen = serve({ '/api/admin/app-updates/phone': [{ status: 200, body: status() }], '/api/admin/app-updates': [{ status: 200, body: status([app('phone')]) }] });
    render(<AppUpdatesPanel />);
    fireEvent.click(await find('apps-remove-phone'));
    expect((await find('apps-message')).textContent).toBe(en.apps.removed);
    expect(seen.find((call) => call.method === 'DELETE')?.url).toContain('/api/admin/app-updates/phone');
  });

  it('does not send a file over the limit', async () => {
    const seen = serve({ '/api/admin/app-updates': [{ status: 200, body: status([], 3) }] });
    render(<AppUpdatesPanel />);
    await choose();
    expect(await find('apps-too-large')).toBeTruthy();
    expect((screen.getByTestId('apps-upload') as HTMLButtonElement).disabled).toBe(true);
    expect(seen.some((call) => call.url.includes('/upload'))).toBe(false);
  });

  it('reads a status and has a sentence for every refusal', async () => {
    expect(parseAppsStatus(status([app('phone'), app('tablet')])).apps.map((one) => one.app)).toEqual(['phone']);
    expect(parseAppsStatus({}).apps).toEqual([]);
    expect(appRefusalKey('app_signer_changed')).toBe('apps.refused_app_signer_changed');
    expect(appRefusalKey('something new')).toBe('apps.refused_refused');
    serve({ '/api/admin/app-updates/upload': [{ status: 413 }] });
    expect(await uploadApp(new Blob(['x']))).toMatchObject({ ok: false, reason: 'app_too_large' });
  });
});
