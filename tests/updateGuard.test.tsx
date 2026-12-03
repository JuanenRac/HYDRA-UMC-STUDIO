// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/updateGuard.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// What updating the device asks of the person: the switches of the server (look, apply, ask for the password, ask for a one-time code, how long a sign-in counts), the
// proof of a recent sign-in in the confirmation of the two panels (the password with an eye and the code, a sign-in made before the update starts, a wrong password that
// starts nothing, a 403 of the server that shows the fields), and the line that says release tags must be signed. Evidence: simulator; not run on a real device.
// =============================================================================
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../src/i18n';
import { FleetUpdatePanel } from '../src/components/config/FleetUpdatePanel';
import { SelfUpdatePanel } from '../src/components/config/SelfUpdatePanel';
import { UpdateSwitchesCard } from '../src/components/config/UpdateSwitchesCard';
import { resetStudioPrefs, setStudioPrefs } from '../src/lib/studioPrefs';
import { TOKEN_KEY } from '../src/lib/session';
import { changeBody, guardReasonOf, needsConfirmation, parseSwitches, proofNeeds, proofReady, reauthenticate, type UpdateSwitches } from '../src/lib/updateGuard';

const config = (patch: { look?: boolean; apply?: boolean; reauth?: boolean; totp?: boolean; seconds?: number } = {}) => ({
  success: true, updateCheck: { enabled: { value: patch.look ?? false, source: 'default' } },
  maintenance: { enabled: { value: patch.apply ?? false, source: 'default' }, requireReauth: { value: patch.reauth ?? true }, requireTotp: { value: patch.totp ?? true }, reauthSeconds: { value: patch.seconds ?? 300 } },
});
const strict: UpdateSwitches = { look: true, apply: true, requireReauth: true, requireTotp: true, reauthSeconds: 300 };

type Reply = { status: number; body?: unknown } | 'network';
function serve(routes: Record<string, Reply[]>) {
  const seen: Array<{ url: string; method: string; body: string }> = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : '' });
    const key = Object.keys(routes).sort((a, b) => b.length - a.length).find((route) => url.includes(route));
    const list = key ? routes[key] : [{ status: 404 } as Reply];
    const reply = list.length > 1 ? (list.shift() as Reply) : list[0];
    if (reply === 'network') throw new TypeError('Failed to fetch');
    return { ok: reply.status < 300, status: reply.status, json: async () => reply.body ?? {} } as unknown as Response;
  }));
  return seen;
}
const settle = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };

const token = (username: string) => `h.${btoa(JSON.stringify({ username }))}.s`;
beforeEach(() => { try { window.localStorage.clear(); window.localStorage.setItem(TOKEN_KEY, token('root')); } catch { /* storage may be blocked */ } resetStudioPrefs(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the switches of the server', () => {
  it('reads them from the configuration with the strict defaults when a value is missing', () => {
    expect(parseSwitches(config({ look: true, apply: true, reauth: false, totp: true, seconds: 120 }))).toEqual({ look: true, apply: true, requireReauth: false, requireTotp: true, reauthSeconds: 120 });
    expect(parseSwitches({ updateCheck: {}, maintenance: {} })).toEqual({ look: false, apply: false, requireReauth: true, requireTotp: true, reauthSeconds: 300 });
    expect(parseSwitches({ maintenance: { reauthSeconds: { value: 9999 } }, updateCheck: {} })?.reauthSeconds).toBe(3600);
    expect(parseSwitches({ maintenance: { reauthSeconds: { value: 3 } }, updateCheck: {} })?.reauthSeconds).toBe(30);
    expect(parseSwitches({})).toBeNull();
    expect(parseSwitches(null)).toBeNull();
  });

  it('builds the body of each change and asks the confirmation only where the server does', () => {
    expect(changeBody({ kind: 'look', value: true }, false)).toEqual({ updateCheck: { enabled: true } });
    expect(changeBody({ kind: 'apply', value: true }, true)).toEqual({ maintenance: { enabled: true, confirm: true } });
    expect(changeBody({ kind: 'requireTotp', value: false }, true)).toEqual({ maintenance: { requireTotp: false, confirm: true } });
    expect(changeBody({ kind: 'reauthSeconds', value: 90 }, false)).toEqual({ maintenance: { reauthSeconds: 90 } });
    const off = { ...strict, apply: false };
    expect(needsConfirmation({ kind: 'apply', value: true }, off)).toBe(true);
    expect(needsConfirmation({ kind: 'apply', value: false }, strict)).toBe(false);
    expect(needsConfirmation({ kind: 'requireReauth', value: false }, strict)).toBe(true);
    expect(needsConfirmation({ kind: 'requireTotp', value: true }, { ...strict, requireTotp: false })).toBe(false);
    expect(needsConfirmation({ kind: 'look', value: true }, off)).toBe(false);
  });

  it('asks for what the switches ask and for what the server said was missing', () => {
    expect(proofNeeds(null)).toEqual({ password: false, code: false });
    expect(proofNeeds(strict)).toEqual({ password: true, code: true });
    expect(proofNeeds({ ...strict, requireTotp: false })).toEqual({ password: true, code: false });
    expect(proofNeeds({ ...strict, requireReauth: false, requireTotp: false })).toEqual({ password: false, code: false });
    expect(proofNeeds(null, { password: true })).toEqual({ password: true, code: false });
    expect(proofReady({ password: true, code: true }, { password: 'x', code: '12345' })).toBe(false);
    expect(proofReady({ password: true, code: true }, { password: 'x', code: '123456' })).toBe(true);
    expect(proofReady({ password: false, code: false }, { password: '', code: '' })).toBe(true);
  });

  it('turns the code of a 403 into the part of the key that says what is missing', () => {
    expect(guardReasonOf({ code: 'REAUTH_REQUIRED' })).toBe('reauth');
    expect(guardReasonOf({ code: 'SECOND_FACTOR_REQUIRED' })).toBe('second_factor');
    expect(guardReasonOf({ code: 'SECOND_FACTOR_NOT_SET_UP' })).toBe('second_factor_missing');
    expect(guardReasonOf({ code: 'OTHER' })).toBeNull();
    expect(guardReasonOf(null)).toBeNull();
  });

  it('signs in again with the account of the session and tells the ways it can fail', async () => {
    const seen = serve({ '/api/login': [{ status: 200, body: { success: true, token: 't' } }] });
    expect(await reauthenticate({ password: 'pw', code: '123456' }, { password: true, code: true })).toEqual({ ok: true });
    expect(JSON.parse(seen[0].body)).toEqual({ username: 'root', password: 'pw', totp: '123456' });
    expect(seen[0].url).toContain('/api/login');
    vi.unstubAllGlobals();
    for (const [reply, reason] of [[{ status: 401 }, 'invalid'], [{ status: 429 }, 'locked'], [{ status: 500 }, 'refused'], ['network', 'network']] as const) {
      serve({ '/api/login': [reply] });
      expect(await reauthenticate({ password: 'pw', code: '' }, { password: true, code: false })).toEqual({ ok: false, reason });
      vi.unstubAllGlobals();
    }
    expect(await reauthenticate({ password: 'pw', code: '' }, { password: true, code: false }, null)).toEqual({ ok: false, reason: 'no_account' });
  });
});

describe('the card of switches', () => {
  it('shows the switches and saves one with the body the server expects', async () => {
    const seen = serve({ '/api/admin/server-config': [{ status: 200, body: config() }, { status: 200, body: config({ look: true }) }] });
    render(<UpdateSwitchesCard />);
    await settle();
    expect((screen.getByTestId('updsw-look') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByTestId('updsw-apply') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByTestId('updsw-reauth') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('updsw-totp') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByTestId('updsw-look'));
    await settle();
    const put = seen.find((call) => call.method === 'PUT');
    expect(JSON.parse(put?.body ?? '{}')).toEqual({ updateCheck: { enabled: true } });
    expect((screen.getByTestId('updsw-look') as HTMLInputElement).checked).toBe(true);
  });

  it('asks a confirmation before allowing applying and before turning the proof down, and sends nothing until it is given', async () => {
    const seen = serve({ '/api/admin/server-config': [{ status: 200, body: config() }] });
    render(<UpdateSwitchesCard />);
    await settle();
    fireEvent.click(screen.getByTestId('updsw-apply'));
    expect(screen.getByTestId('updsw-confirm')).toBeTruthy();
    expect(seen.some((call) => call.method === 'PUT')).toBe(false);
    fireEvent.click(screen.getByTestId('updsw-confirm-no'));
    expect(screen.queryByTestId('updsw-confirm')).toBeNull();
    fireEvent.click(screen.getByTestId('updsw-totp'));
    fireEvent.click(screen.getByTestId('updsw-confirm-yes'));
    await settle();
    expect(JSON.parse(seen.find((call) => call.method === 'PUT')?.body ?? '{}')).toEqual({ maintenance: { requireTotp: false, confirm: true } });
  });

  it('saves the seconds only inside the limits and says when the server refuses', async () => {
    const seen = serve({ '/api/admin/server-config': [{ status: 200, body: config() }] });
    render(<UpdateSwitchesCard />);
    await settle();
    const input = screen.getByTestId('updsw-seconds') as HTMLInputElement;
    const save = screen.getByTestId('updsw-seconds-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '10' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '90' } });
    expect(save.disabled).toBe(false);
    vi.unstubAllGlobals();
    serve({ '/api/admin/server-config': [{ status: 409 }] });
    fireEvent.click(save);
    await settle();
    expect(screen.getByTestId('updsw-message').textContent).toContain('environment');
    expect(seen.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('shows nothing when the server does not carry the switches', async () => {
    serve({ '/api/admin/server-config': [{ status: 200, body: { success: true } }] });
    render(<UpdateSwitchesCard />);
    await settle();
    expect(screen.queryByTestId('updsw-card')).toBeNull();
  });
});

const selfStatus = () => ({
  checkedAt: '2030-01-01T00:00:00.000Z', owner: 'JuanenRac', rateLimited: false, applyEnabled: true, job: null,
  items: [{ id: 'server', repo: 'HYDRA-UMC-SERVER', installed: '0.8.1.0', previous: null, latest: '0.9.0', state: 'behind', signedPackage: true }],
});
const job = { id: 'j1', action: 'apply', component: 'server', state: 'checking', fromVersion: '0.8.1.0', targetVersion: '0.9.0', startedAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z', error: null, detail: '', log: [], by: 'root' };

describe('the proof in the confirmation of an update', () => {
  it('asks the password and the code, signs in before it starts and then starts', async () => {
    setStudioPrefs({ selfUpdateApply: true });
    const seen = serve({
      '/api/admin/server-config': [{ status: 200, body: config({ apply: true }) }], '/api/login': [{ status: 200, body: { success: true } }],
      '/api/admin/self-update/apply': [{ status: 200, body: job }], '/api/admin/self-update/jobs/j1': [{ status: 200, body: { ...job, state: 'done' } }], '/api/admin/self-update': [{ status: 200, body: selfStatus() }],
    });
    render(<SelfUpdatePanel />);
    await settle();
    fireEvent.click(screen.getByTestId('selfupdate-apply-server'));
    const yes = screen.getByTestId('selfupdate-confirm-yes') as HTMLButtonElement;
    expect(yes.disabled).toBe(true);
    // the password has an eye
    const password = screen.getByTestId('selfupdate-proof-password') as HTMLInputElement;
    expect(password.type).toBe('password');
    fireEvent.click(screen.getAllByRole('button', { name: /show password/i })[0]);
    expect(password.type).toBe('text');
    fireEvent.change(password, { target: { value: 'secret-pass' } });
    fireEvent.change(screen.getByTestId('selfupdate-proof-code'), { target: { value: '123456' } });
    expect(yes.disabled).toBe(false);
    fireEvent.click(yes);
    await settle();
    const posts = seen.filter((call) => call.method === 'POST').map((call) => call.url.replace(/^.*\/api/, '/api'));
    expect(posts.slice(0, 2)).toEqual(['/api/login', '/api/admin/self-update/apply']);
    expect(JSON.parse(seen.find((call) => call.url.includes('/api/login'))?.body ?? '{}')).toEqual({ username: 'root', password: 'secret-pass', totp: '123456' });
    expect(screen.getByTestId('selfupdate-job')).toBeTruthy();
  });

  it('starts nothing when the password is wrong and keeps the dialog open', async () => {
    setStudioPrefs({ selfUpdateApply: true });
    const seen = serve({
      '/api/admin/server-config': [{ status: 200, body: config({ apply: true }) }], '/api/login': [{ status: 401 }],
      '/api/admin/self-update/apply': [{ status: 200, body: job }], '/api/admin/self-update': [{ status: 200, body: selfStatus() }],
    });
    render(<SelfUpdatePanel />);
    await settle();
    fireEvent.click(screen.getByTestId('selfupdate-apply-server'));
    fireEvent.change(screen.getByTestId('selfupdate-proof-password'), { target: { value: 'wrong' } });
    fireEvent.change(screen.getByTestId('selfupdate-proof-code'), { target: { value: '000000' } });
    fireEvent.click(screen.getByTestId('selfupdate-confirm-yes'));
    await settle();
    expect(seen.some((call) => call.url.includes('/self-update/apply'))).toBe(false);
    expect(screen.getByTestId('selfupdate-message').textContent).toMatch(/not right/i);
    expect(screen.getByTestId('selfupdate-confirm')).toBeTruthy();
  });

  it('shows the fields after a 403 of the server on a server that did not tell its switches', async () => {
    setStudioPrefs({ selfUpdateApply: true });
    serve({
      '/api/admin/self-update/apply': [{ status: 403, body: { error: 'Sign in again', code: 'REAUTH_REQUIRED' } }], '/api/admin/self-update': [{ status: 200, body: selfStatus() }],
    });
    render(<SelfUpdatePanel />);
    await settle();
    fireEvent.click(screen.getByTestId('selfupdate-apply-server'));
    expect(screen.queryByTestId('selfupdate-proof')).toBeNull();
    fireEvent.click(screen.getByTestId('selfupdate-confirm-yes'));
    await settle();
    expect(screen.getByTestId('selfupdate-message').textContent).toMatch(/password/i);
    expect(screen.getByTestId('selfupdate-proof-password')).toBeTruthy();
    expect(screen.getByTestId('selfupdate-confirm')).toBeTruthy();
  });

  it('tells an account without the second factor to turn it on and does not ask again', async () => {
    setStudioPrefs({ selfUpdateApply: true });
    serve({
      '/api/admin/self-update/apply': [{ status: 403, body: { error: 'x', code: 'SECOND_FACTOR_NOT_SET_UP' } }], '/api/admin/self-update': [{ status: 200, body: selfStatus() }],
    });
    render(<SelfUpdatePanel />);
    await settle();
    fireEvent.click(screen.getByTestId('selfupdate-apply-server'));
    fireEvent.click(screen.getByTestId('selfupdate-confirm-yes'));
    await settle();
    expect(screen.getByTestId('selfupdate-message').textContent).toMatch(/second factor/i);
    expect(screen.queryByTestId('selfupdate-confirm')).toBeNull();
  });
});

describe('the panel of the programs installed on the device', () => {
  const row = (name: string, patch: Record<string, unknown> = {}) => ({
    name, kind: 'svc', repo: `HYDRA-UMC-${name.toUpperCase()}`, installed: '0.1.0', latest: 'v0.2.0', action: 'update', reason: '', state: 'waiting', step: '', substep: '', substeps: 0, detail: '', error: '', order: 0,
    elapsedS: 0, freeMb: null, needMb: null, unitRestored: null, log: [], ...patch,
  });
  const fleetReport = (signed: boolean, rows: unknown[] = [row('datalake')]) => ({
    schema: 'hydra-fleet-update/1', id: '1', mode: 'plan', state: 'planned', updatedAt: '2030-01-01T00:00:00Z', error: '', stoppedAt: '', requireSignedTags: signed, disk: { rootFreeMb: 9000, workspaceFreeMb: 9000 }, services: rows,
  });

  it('says that only signed release tags are installed, or that they are not required', async () => {
    setStudioPrefs({ selfUpdateApply: true });
    serve({ '/api/admin/fleet-update': [{ status: 200, body: { applyEnabled: true, busy: false, report: fleetReport(true) } }] });
    render(<FleetUpdatePanel />);
    await settle();
    expect(screen.getByTestId('fleet-signed').textContent).toMatch(/valid signature/i);
    cleanup();
    vi.unstubAllGlobals();
    serve({ '/api/admin/fleet-update': [{ status: 200, body: { applyEnabled: true, busy: false, report: fleetReport(false) } }] });
    render(<FleetUpdatePanel />);
    await settle();
    expect(screen.getByTestId('fleet-signed').textContent).toMatch(/not required/i);
  });

  it('shows the reason when a program is stopped by an unsigned tag', async () => {
    serve({ '/api/admin/fleet-update': [{ status: 200, body: { applyEnabled: true, busy: false, report: { ...fleetReport(true, [row('datalake', { state: 'failed', error: 'tag_unsigned' })]), state: 'failed', mode: 'run', stoppedAt: 'datalake' } } }] });
    render(<FleetUpdatePanel />);
    await settle();
    expect(screen.getByTestId('fleet-progress-datalake').textContent).toMatch(/signed tags are required/i);
  });

  it('signs in again before it starts the update of the programs', async () => {
    setStudioPrefs({ selfUpdateApply: true });
    const seen = serve({
      '/api/admin/server-config': [{ status: 200, body: config({ apply: true, totp: false }) }], '/api/login': [{ status: 200, body: { success: true } }],
      '/api/admin/fleet-update/apply': [{ status: 200, body: { applyEnabled: true, busy: true, report: { ...fleetReport(true), state: 'running', mode: 'run' } } }],
      '/api/admin/fleet-update': [{ status: 200, body: { applyEnabled: true, busy: false, report: fleetReport(true) } }],
    });
    render(<FleetUpdatePanel />);
    await settle();
    fireEvent.click(screen.getByTestId('fleet-update-all'));
    expect(screen.queryByTestId('fleet-proof-code')).toBeNull();
    const yes = screen.getByTestId('fleet-confirm-yes') as HTMLButtonElement;
    expect(yes.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('fleet-proof-password'), { target: { value: 'secret-pass' } });
    expect(yes.disabled).toBe(false);
    fireEvent.click(yes);
    await settle();
    const posts = seen.filter((call) => call.method === 'POST').map((call) => call.url.replace(/^.*\/api/, '/api'));
    expect(posts.slice(0, 2)).toEqual(['/api/login', '/api/admin/fleet-update/apply']);
    expect(JSON.parse(seen.find((call) => call.url.includes('/api/login'))?.body ?? '{}')).toEqual({ username: 'root', password: 'secret-pass' });
  });
});
