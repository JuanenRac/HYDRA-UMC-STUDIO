// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/updateBundle.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The section "Update from a file" of Configuration, Updates, against a simulated server: switched off, the upload and what it shows before anything is installed, a file
// the device refuses, the confirmation, the password asked again for an older version, and the device going back by itself. Evidence: simulator; the CM5 is not proved here.
// =============================================================================
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../src/i18n';
import { BundleUpdatePanel } from '../src/components/config/BundleUpdatePanel';
import { resetStudioPrefs, setStudioPrefs } from '../src/lib/studioPrefs';
import { bundleRefusalKey, followBundle, installBundle, parseBundleStatus, uploadBundle } from '../src/lib/updateBundle';
import en from '../src/locales/en.json';

const PLAN = 'a'.repeat(32);
const row = (name: string, patch: Record<string, unknown> = {}) => ({
  name, kind: 'svc', repo: `HYDRA-UMC-${name.toUpperCase()}`, installed: '0.2.6', latest: 'v0.2.7', action: 'update', reason: '', state: 'waiting', step: '', detail: '', error: '', order: 0, log: [], downgrade: false,
  changes: ['Keeps the data longer'], ...patch,
});
const report = (extra: Record<string, unknown> = {}, rows: unknown[] = [row('datalake')], bundle: Record<string, unknown> = {}) => ({
  schema: 'hydra-fleet-update/1', id: '1', mode: 'plan', state: 'planned', updatedAt: '2030-01-01T00:00:00Z', error: '', stoppedAt: '', requireSignedTags: false, disk: { rootFreeMb: 9000, workspaceFreeMb: null },
  helper: 'root', planId: PLAN, totpRequired: false, source: 'bundle', bundle: { name: 'spring', downgrade: false, rolledBack: null, detail: '', ...bundle }, services: rows, ...extra,
});
const status = (body: unknown, busy = false) => ({ maxBytes: 512 * 1024 * 1024, busy, report: body });

type Reply = { status: number; body?: unknown };
function serve(routes: Record<string, Reply[]>) {
  const seen: Array<{ url: string; method: string; body: unknown; type: string }> = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, method: init?.method ?? 'GET', body: init?.body, type: new Headers(init?.headers).get('Content-Type') ?? '' });
    const key = Object.keys(routes).sort((a, b) => b.length - a.length).find((route) => url.includes(route));
    const list = key ? routes[key] : [{ status: 404 }];
    const reply = list.length > 1 ? (list.shift() as Reply) : list[0];
    return { ok: reply.status < 300, status: reply.status, headers: new Headers(), json: async () => reply.body ?? {} } as unknown as Response;
  }));
  return seen;
}
const find = (id: string) => screen.findByTestId(id);
const choose = async () => fireEvent.change(await find('bundle-file'), { target: { files: [new File(['the bundle'], 'hydra-bundle-spring.tar')] } });

beforeEach(() => { try { window.localStorage.clear(); } catch { /* storage may be blocked */ } resetStudioPrefs(); setStudioPrefs({ selfUpdateApply: true }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('update from a file', () => {
  it('says so when the server does not accept files', async () => {
    serve({ '/api/admin/update-bundle': [{ status: 404 }] });
    render(<BundleUpdatePanel />);
    expect((await find('bundle-unavailable')).textContent).toBe(en.bundle.off);
    expect(screen.queryByTestId('bundle-file')).toBeNull();
  });

  it('sends the file as it is and shows versions and changes without installing anything', async () => {
    const seen = serve({ '/api/admin/update-bundle/upload': [{ status: 200, body: status(report()) }], '/api/admin/update-bundle': [{ status: 200, body: status(null) }] });
    render(<BundleUpdatePanel />);
    await choose();
    fireEvent.click(await find('bundle-upload'));
    expect((await find('bundle-row')).textContent).toContain('0.2.6');
    expect(screen.getByTestId('bundle-row').textContent).toContain('v0.2.7');
    expect(screen.getByTestId('bundle-row').textContent).toContain('Keeps the data longer');
    const sent = seen.find((call) => call.url.includes('/upload'));
    expect(sent?.method).toBe('POST');
    expect(sent?.type).toBe('application/octet-stream');
    expect(sent?.body).toBeInstanceOf(Blob);
    expect(seen.some((call) => call.url.includes('/install'))).toBe(false);
    expect(screen.getByTestId('bundle-install')).toBeTruthy();
    expect(screen.queryByTestId('bundle-downgrade')).toBeNull();
  });

  it('says why the device refused a file', async () => {
    serve({ '/api/admin/update-bundle/upload': [{ status: 422, body: { error: 'x', code: 'bundle_signature_invalid', report: report({ error: 'bundle_signature_invalid', planId: '' }, []) } }], '/api/admin/update-bundle': [{ status: 200, body: status(null) }] });
    render(<BundleUpdatePanel />);
    await choose();
    fireEvent.click(await find('bundle-upload'));
    expect((await find('bundle-message')).textContent).toContain(en.bundle.refused_bundle_signature_invalid);
    expect(screen.queryByTestId('bundle-install')).toBeNull();
  });

  it('does not send a file over the limit', async () => {
    const seen = serve({ '/api/admin/update-bundle': [{ status: 200, body: { ...status(null), maxBytes: 3 } }] });
    render(<BundleUpdatePanel />);
    await choose();
    expect(await find('bundle-too-large')).toBeTruthy();
    expect((screen.getByTestId('bundle-upload') as HTMLButtonElement).disabled).toBe(true);
    expect(seen.some((call) => call.url.includes('/upload'))).toBe(false);
  });

  it('installs only after the confirmation', async () => {
    const done = report({ mode: 'run', state: 'done' }, [row('datalake', { state: 'done' })]);
    const seen = serve({ '/api/admin/update-bundle/install': [{ status: 200, body: status(report({ mode: 'run', state: 'running' }), true) }], '/api/admin/update-bundle': [{ status: 200, body: status(report()) }, { status: 200, body: status(done) }] });
    render(<BundleUpdatePanel pollMs={5} />);
    fireEvent.click(await find('bundle-install'));
    expect(seen.some((call) => call.url.includes('/install'))).toBe(false);
    expect(screen.queryByTestId('bundle-password')).toBeNull();
    fireEvent.click(await find('bundle-confirm-yes'));
    expect(await find('bundle-done')).toBeTruthy();
    const sent = seen.find((call) => call.url.includes('/install'));
    expect(JSON.parse(String(sent?.body))).toEqual({ confirm: true, planId: PLAN });
  });

  it('warns about an older version and asks for the password again', async () => {
    const older = report({}, [row('datalake', { installed: '0.2.9', downgrade: true, reason: 'downgrade' })], { downgrade: true });
    const seen = serve({ '/api/admin/update-bundle/install': [{ status: 403, body: { code: 'PASSWORD_WRONG' } }], '/api/admin/update-bundle': [{ status: 200, body: status(older) }] });
    render(<BundleUpdatePanel />);
    expect((await find('bundle-downgrade')).textContent).toBe(en.bundle.downgrade_warning);
    fireEvent.click(screen.getByTestId('bundle-install'));
    const yes = (await find('bundle-confirm-yes')) as HTMLButtonElement;
    expect(yes.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('bundle-password'), { target: { value: 'wrong pony' } });
    await waitFor(() => expect(yes.disabled).toBe(false));
    fireEvent.click(yes);
    expect((await find('bundle-message')).textContent).toBe(en.bundle.refused_password_wrong);
    expect(JSON.parse(String(seen.find((call) => call.url.includes('/install'))?.body)).password).toBe('wrong pony');
  });

  it('says that the device went back by itself, also when the panel is opened later', async () => {
    const failed = report({ mode: 'run', state: 'failed', error: 'not_healthy_after', stoppedAt: 'datalake' }, [row('datalake', { state: 'rolled_back', error: 'rolled_back_with_bundle' })], { rolledBack: true, detail: 'not healthy after the installation: hydra-umc-server.service' });
    serve({ '/api/admin/update-bundle': [{ status: 200, body: status(failed) }] });
    render(<BundleUpdatePanel />);
    const alert = await find('bundle-failed');
    expect(alert.textContent).toContain(en.bundle.rolled_back.replace('{{name}}', 'datalake'));
    expect(alert.textContent).toContain('hydra-umc-server.service');
    expect(screen.getByTestId('bundle-row').textContent).toContain(en.fleet.err_rolled_back_with_bundle);
  });

  it('holds the install button while applying is not allowed in this Studio', async () => {
    setStudioPrefs({ selfUpdateApply: false });
    serve({ '/api/admin/update-bundle': [{ status: 200, body: status(report()) }] });
    render(<BundleUpdatePanel />);
    expect(((await find('bundle-install')) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('bundle-check-only')).toBeTruthy();
  });
});

describe('update from a file, the answers', () => {
  it('reads a status and has a sentence for every refusal', () => {
    expect(parseBundleStatus(status(report())).report?.bundle?.name).toBe('spring');
    expect(parseBundleStatus({}).report).toBeNull();
    expect(bundleRefusalKey('bundle_unsigned')).toBe('bundle.refused_bundle_unsigned');
    expect(bundleRefusalKey('something new')).toBe('bundle.refused_refused');
  });

  it('a run that is starting is not read as finished', async () => {
    serve({ '/api/admin/update-bundle': [{ status: 200, body: status(report(), true) }] });
    const read = await followBundle();
    expect(read.kind === 'status' && read.status.report?.state).toBe('running');
  });

  it('tells the refusals of the server apart', async () => {
    serve({ '/api/admin/update-bundle/upload': [{ status: 413 }], '/api/admin/update-bundle/install': [{ status: 403, body: { code: 'REAUTH_REQUIRED' } }] });
    expect(await uploadBundle(new Blob(['x']))).toMatchObject({ ok: false, reason: 'bundle_too_large' });
    expect(await installBundle({ planId: PLAN })).toMatchObject({ ok: false, reason: 'reauth' });
  });
});
