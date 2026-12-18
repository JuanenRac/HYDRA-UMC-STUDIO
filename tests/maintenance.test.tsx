// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/maintenance.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The section "Versions and maintenance of the installed programs" of Configuration, Updates, against a simulated server: what it reads from
// /api/admin/maintenance/status, that it only looks until the switch of the updates section is on, the confirmation that names what each action does, the exact
// body each route receives (always with `confirm: true`), the way each refusal of the server is told, and that the eight catalogs carry the same texts.
// Evidence: simulator; the installer of the device is not run here.
// =============================================================================
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../src/i18n';
import { MaintenancePanel } from '../src/components/config/MaintenancePanel';
import { resetStudioPrefs, setStudioPrefs } from '../src/lib/studioPrefs';
import { clampKeep, eventKey, lastEvent, parseMaintenanceStatus, runMaintenance, validComponent, validPackage } from '../src/lib/maintenance';

const release = (version: string, name = `${version}-1`) => ({ release: name, version, sha256: 'ab'.repeat(32), installedAt: '2030-01-01T00:00:00Z' });
const tool = (patch: Record<string, unknown> = {}) => ({
  ok: true, action: 'status', exitCode: 0, timedOut: false, message: '',
  result: {
    server: { current: release('0.9.0'), previous: release('0.8.1'), history: [{ event: 'install', version: '0.8.1', at: '2029-12-01T00:00:00Z' }, { event: 'install', version: '0.9.0', at: '2030-01-01T00:00:00Z' }], pending: null },
    'os-agent': { current: release('0.9.0'), previous: null, history: [] },
  },
  ...patch,
});

type Reply = { status: number; body?: unknown } | 'network';
/** A server that answers each route with the next reply of its list (the last one repeats). */
function serve(routes: Record<string, Reply[]>) {
  const seen: Array<{ url: string; method: string; body: string }> = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : '' });
    const key = Object.keys(routes).find((route) => url.includes(route));
    const list = key ? routes[key] : [{ status: 404 } as Reply];
    const reply = list.length > 1 ? (list.shift() as Reply) : list[0];
    if (reply === 'network') throw new TypeError('Failed to fetch');
    return { ok: reply.status < 300, status: reply.status, json: async () => reply.body ?? {} } as unknown as Response;
  }));
  return seen;
}

beforeEach(() => { try { window.localStorage.clear(); } catch { /* storage may be blocked */ } resetStudioPrefs(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('maintenance parsing', () => {
  it('reads each program with the release in use, the earlier one and the history', () => {
    const programs = parseMaintenanceStatus(tool());
    expect(programs.map((program) => program.name)).toEqual(['os-agent', 'server']);
    const server = programs[1];
    expect(server.current?.version).toBe('0.9.0');
    expect(server.previous?.version).toBe('0.8.1');
    expect(lastEvent(server)).toMatchObject({ event: 'install', version: '0.9.0' });
    expect(programs[0].previous).toBeNull();
    expect(lastEvent(programs[0])).toBeNull();
  });

  it('leaves out what is not a program and survives answers that are not what the route says', () => {
    expect(parseMaintenanceStatus(tool({ result: { 'bad name!': {}, '..': {}, list: [], text: 'x', empty: null, ok: { current: null, previous: null } } })).map((program) => program.name)).toEqual(['ok']);
    for (const junk of [null, undefined, 'x', 3, [], {}, { result: null }, { result: 'x' }, { result: [] }]) expect(parseMaintenanceStatus(junk)).toEqual([]);
    expect(parseMaintenanceStatus({ result: { a: { current: { version: '1' }, history: 'nope' } } })[0].history).toEqual([]);
    expect(parseMaintenanceStatus({ result: { a: { history: [{ event: 3 }, { event: 'rollback', version: '1', at: 'x', reason: 'health' }] } } })[0].history).toEqual([{ event: 'rollback', version: '1', at: 'x', reason: 'health' }]);
  });

  it('keeps only the last five events', () => {
    const history = Array.from({ length: 9 }, (_, index) => ({ event: 'install', version: `1.${index}` }));
    expect(parseMaintenanceStatus({ result: { a: { history } } })[0].history.map((event) => event.version)).toEqual(['1.4', '1.5', '1.6', '1.7', '1.8']);
  });

  it('judges names and the number to keep like the server does', () => {
    for (const name of ['server', 'os-agent', 'a.b_c-1']) expect(validComponent(name)).toBe(true);
    for (const name of ['', '-x', '.x', 'a/b', 'a..b', 'a b', 3, null]) expect(validComponent(name)).toBe(false);
    for (const name of ['p-1.2.3.tar.gz', 'x']) expect(validPackage(name)).toBe(true);
    for (const name of ['../x', 'a/b', 'a\\b', '.hidden', 'a..b', '', 'x'.repeat(129)]) expect(validPackage(name)).toBe(false);
    expect([clampKeep(1), clampKeep(2), clampKeep(7), clampKeep('9'), clampKeep(51), clampKeep('x'), clampKeep(2.5), clampKeep('')]).toEqual([2, 2, 7, 9, 50, 5, 5, 2]);
    expect(eventKey('install')).toBe('install');
    expect(eventKey('install-failed')).toBe('install_failed');
    expect(eventKey('rollback')).toBe('rollback');
    expect(eventKey('whatever')).toBe('other');
  });
});

describe('runMaintenance', () => {
  it('sends each action with its confirmation and nothing else', async () => {
    const seen = serve({
      '/api/admin/maintenance/install': [{ status: 200, body: tool({ action: 'install', result: { server: {} } }) }],
      '/api/admin/maintenance/rollback': [{ status: 200, body: tool({ action: 'rollback' }) }],
      '/api/admin/maintenance/prune': [{ status: 200, body: tool({ action: 'prune', result: ['0.7.0-1'] }) }],
    });
    expect(await runMaintenance({ action: 'install', package: 'p-1.tar.gz', allowDowngrade: false })).toMatchObject({ ok: true, action: 'install' });
    expect(await runMaintenance({ action: 'install', package: 'p-0.tar.gz', allowDowngrade: true })).toMatchObject({ ok: true });
    expect(await runMaintenance({ action: 'rollback', component: 'server' })).toMatchObject({ ok: true });
    expect(await runMaintenance({ action: 'prune', component: 'server', keep: 7 })).toMatchObject({ ok: true, result: ['0.7.0-1'] });
    expect(await runMaintenance({ action: 'prune', component: 'server', keep: 400 })).toMatchObject({ ok: true });
    expect(seen.map((call) => call.method)).toEqual(['POST', 'POST', 'POST', 'POST', 'POST']);
    expect(JSON.parse(seen[0].body)).toEqual({ package: 'p-1.tar.gz', confirm: true });
    expect(JSON.parse(seen[1].body)).toEqual({ package: 'p-0.tar.gz', allowDowngrade: true, confirm: true });
    expect(JSON.parse(seen[2].body)).toEqual({ component: 'server', confirm: true });
    expect(JSON.parse(seen[3].body)).toEqual({ component: 'server', keep: 7, confirm: true });
    expect(JSON.parse(seen[4].body).keep).toBe(50);
  });

  it('does not send a name the server would refuse', async () => {
    const seen = serve({ '/api/admin/maintenance': [{ status: 200, body: tool() }] });
    expect(await runMaintenance({ action: 'install', package: '../etc/passwd', allowDowngrade: false })).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await runMaintenance({ action: 'rollback', component: 'a/b' })).toMatchObject({ ok: false, reason: 'invalid' });
    expect(seen).toHaveLength(0);
  });

  it('tells each refusal apart', async () => {
    const cases: Array<[Reply, string]> = [
      [{ status: 404, body: { error: 'Not found' } }, 'disabled'], [{ status: 404 }, 'disabled'], [{ status: 404, body: { error: 'There is no such package' } }, 'refused'],
      [{ status: 401 }, 'forbidden'], [{ status: 403 }, 'forbidden'], [{ status: 403, body: { code: 'REAUTH_REQUIRED' } }, 'reauth'],
      [{ status: 403, body: { code: 'SECOND_FACTOR_REQUIRED' } }, 'second_factor'], [{ status: 403, body: { code: 'SECOND_FACTOR_NOT_SET_UP' } }, 'second_factor_missing'],
      [{ status: 409 }, 'busy'], [{ status: 400, body: { error: 'install needs confirm: true' } }, 'refused'], [{ status: 429 }, 'refused'], [{ status: 500 }, 'refused'],
      [{ status: 502, body: tool({ ok: false, exitCode: 1, message: 'refused: 0.8 is not newer' }) }, 'failed'], [{ status: 502, body: tool({ ok: false, timedOut: true }) }, 'timed_out'],
      ['network', 'network'],
    ];
    for (const [reply, reason] of cases) {
      serve({ '/api/admin/maintenance/rollback': [reply] });
      expect(await runMaintenance({ action: 'rollback', component: 'server' }), JSON.stringify(reply)).toMatchObject({ ok: false, reason });
    }
    serve({ '/api/admin/maintenance/rollback': [{ status: 502, body: tool({ ok: false, message: 'refused: nothing earlier' }) }] });
    expect(await runMaintenance({ action: 'rollback', component: 'server' })).toMatchObject({ message: 'refused: nothing earlier' });
    serve({ '/api/admin/maintenance/install': [{ status: 404, body: { error: 'There is no such package' } }] });
    expect(await runMaintenance({ action: 'install', package: 'x.tgz', allowDowngrade: false })).toMatchObject({ reason: 'refused', message: 'There is no such package' });
  });
});

describe('MaintenancePanel', () => {
  const rows = () => screen.getAllByTestId('maint-row');
  const settle = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  const status = { '/api/admin/maintenance/status': [{ status: 200, body: tool() }] as Reply[] };

  it('lists the programs with what is in use and the earlier release, and only looks by default', async () => {
    serve(status);
    render(<MaintenancePanel />);
    expect(await screen.findAllByTestId('maint-row')).toHaveLength(2);
    expect(screen.getByTestId('maint-current-server').textContent).toBe('0.9.0');
    expect(screen.getByTestId('maint-previous-server').textContent).toBe('0.8.1');
    expect(screen.getByTestId('maint-previous-os-agent').textContent).toBe('-');
    expect(screen.getByTestId('maint-last-server').textContent).toContain('Installed 0.9.0');
    expect(rows()[1].textContent).toContain('server');
    expect(screen.getByTestId('maint-mode').textContent).toContain('Look only');
    for (const id of ['maint-rollback-server', 'maint-prune-server', 'maint-install']) expect((screen.getByTestId(id) as HTMLButtonElement).disabled).toBe(true);
  });

  it('says plainly when the routes are off on the server, or the session is refused, and shows nothing to do', async () => {
    serve({ '/api/admin/maintenance/status': [{ status: 404, body: { error: 'Not found' } }] });
    render(<MaintenancePanel />);
    expect((await screen.findByTestId('maint-error')).textContent).toContain('off on this server');
    expect(screen.queryByTestId('maint-install')).toBeNull();
    cleanup();
    serve({ '/api/admin/maintenance/status': [{ status: 403 }] });
    render(<MaintenancePanel />);
    expect((await screen.findByTestId('maint-error')).textContent).toBeTruthy();
    cleanup();
    serve({ '/api/admin/maintenance/status': [{ status: 200, body: tool({ result: {} }) }] });
    render(<MaintenancePanel />);
    expect((await screen.findByTestId('maint-empty')).textContent).toContain('no installed programs');
  });

  it('turns the actions on with the switch; a program without an earlier release cannot go back and a bad package name cannot be installed', async () => {
    setStudioPrefs({ selfUpdateApply: true });
    serve(status);
    render(<MaintenancePanel />);
    await screen.findAllByTestId('maint-row');
    expect(screen.getByTestId('maint-mode').textContent).toContain('Changing is allowed');
    expect((screen.getByTestId('maint-rollback-server') as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByTestId('maint-rollback-os-agent') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('maint-prune-os-agent') as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByTestId('maint-install') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId('maint-package'), { target: { value: '../x.tgz' } });
    expect(screen.getByTestId('maint-package-invalid')).toBeTruthy();
    expect((screen.getByTestId('maint-install') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId('maint-package'), { target: { value: 'server-0.9.1.tar.gz' } });
    expect(screen.queryByTestId('maint-package-invalid')).toBeNull();
    expect((screen.getByTestId('maint-install') as HTMLButtonElement).disabled).toBe(false);
  });

  it('asks first, naming what it does, and sends nothing when it is cancelled', async () => {
    setStudioPrefs({ selfUpdateApply: true });
    const seen = serve(status);
    render(<MaintenancePanel />);
    await screen.findAllByTestId('maint-row');
    fireEvent.click(screen.getByTestId('maint-rollback-server'));
    expect(screen.getByTestId('maint-confirm').textContent).toContain('earlier release of server');
    fireEvent.click(screen.getByTestId('maint-confirm-no'));
    expect(screen.queryByTestId('maint-confirm')).toBeNull();
    fireEvent.change(screen.getByTestId('maint-keep'), { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('maint-prune-server'));
    expect(screen.getByTestId('maint-confirm').textContent).toContain('keep the 3 newest');
    fireEvent.click(screen.getByTestId('maint-confirm-no'));
    fireEvent.change(screen.getByTestId('maint-package'), { target: { value: 'server-0.8.0.tar.gz' } });
    fireEvent.click(screen.getByTestId('maint-downgrade'));
    fireEvent.click(screen.getByTestId('maint-install'));
    expect(screen.getByTestId('maint-confirm').textContent).toContain('older than the release in use');
    fireEvent.click(screen.getByTestId('maint-confirm-no'));
    expect(seen.some((call) => call.method === 'POST')).toBe(false);
  });

  it('runs a rollback after the confirmation, then reads the programs again', async () => {
    vi.useFakeTimers();
    setStudioPrefs({ selfUpdateApply: true });
    const seen = serve({
      '/api/admin/maintenance/rollback': [{ status: 200, body: tool({ action: 'rollback', result: {} }) }],
      '/api/admin/maintenance/status': [
        { status: 200, body: tool() },
        { status: 200, body: tool({ result: { server: { current: release('0.8.1'), previous: release('0.9.0'), history: [{ event: 'rollback', version: '0.8.1', at: 'x' }] }, 'os-agent': { current: release('0.9.0') } } }) },
      ],
    });
    render(<MaintenancePanel />);
    await settle();
    fireEvent.click(screen.getByTestId('maint-rollback-server'));
    fireEvent.click(screen.getByTestId('maint-confirm-yes'));
    await settle();
    const post = seen.find((call) => call.method === 'POST');
    expect(post?.url).toContain('/api/admin/maintenance/rollback');
    expect(JSON.parse(post?.body ?? '{}')).toEqual({ component: 'server', confirm: true });
    expect(screen.getByTestId('maint-done').textContent).toContain('server is back on its earlier release');
    expect(screen.getByTestId('maint-current-server').textContent).toBe('0.8.1');
    expect(screen.getByTestId('maint-last-server').textContent).toContain('Went back to 0.8.1');
    expect(seen.filter((call) => call.url.includes('/status'))).toHaveLength(2);
  });

  it('installs a package of the packages folder and cleans up old releases with the number chosen', async () => {
    vi.useFakeTimers();
    setStudioPrefs({ selfUpdateApply: true });
    const seen = serve({
      '/api/admin/maintenance/install': [{ status: 200, body: tool({ action: 'install', result: {} }) }],
      '/api/admin/maintenance/prune': [{ status: 200, body: tool({ action: 'prune', result: [] }) }],
      '/api/admin/maintenance/status': [{ status: 200, body: tool() }],
    });
    render(<MaintenancePanel />);
    await settle();
    fireEvent.change(screen.getByTestId('maint-package'), { target: { value: ' server-0.9.1.tar.gz ' } });
    fireEvent.click(screen.getByTestId('maint-install'));
    fireEvent.click(screen.getByTestId('maint-confirm-yes'));
    await settle();
    expect(JSON.parse(seen.find((call) => call.url.includes('/install'))?.body ?? '{}')).toEqual({ package: 'server-0.9.1.tar.gz', confirm: true });
    expect(screen.getByTestId('maint-done').textContent).toContain('server-0.9.1.tar.gz was installed');
    fireEvent.change(screen.getByTestId('maint-keep'), { target: { value: '4' } });
    fireEvent.click(screen.getByTestId('maint-prune-server'));
    fireEvent.click(screen.getByTestId('maint-confirm-yes'));
    await settle();
    expect(JSON.parse(seen.find((call) => call.url.includes('/prune'))?.body ?? '{}')).toEqual({ component: 'server', keep: 4, confirm: true });
    expect(screen.getByTestId('maint-done').textContent).toContain('old releases of server were cleaned up');
  });

  it('says why a run did not happen: failed installer, another run, routes off, package missing, lost connection', async () => {
    vi.useFakeTimers();
    setStudioPrefs({ selfUpdateApply: true });
    const attempt = async (reply: Reply) => {
      cleanup();
      serve({ '/api/admin/maintenance/rollback': [reply], '/api/admin/maintenance/status': [{ status: 200, body: tool() }] });
      render(<MaintenancePanel />);
      await settle();
      fireEvent.click(screen.getByTestId('maint-rollback-server'));
      fireEvent.click(screen.getByTestId('maint-confirm-yes'));
      await settle();
      expect(screen.queryByTestId('maint-done')).toBeNull();
      return screen.getByTestId('maint-message').textContent ?? '';
    };
    expect(await attempt({ status: 502, body: tool({ ok: false, exitCode: 3, message: 'server went back but did not pass the health check' }) })).toContain('health check');
    expect(await attempt({ status: 409 })).toContain('Another maintenance run');
    expect(await attempt({ status: 404, body: { error: 'Not found' } })).toContain('routes are off');
    expect(await attempt({ status: 403 })).toContain('administrator');
    expect(await attempt('network')).toContain('could not be reached');
  });

  it('asks for the password again when the server asks for a recent sign-in, and keeps the question open', async () => {
    vi.useFakeTimers();
    setStudioPrefs({ selfUpdateApply: true });
    serve({
      '/api/admin/maintenance/rollback': [{ status: 403, body: { code: 'REAUTH_REQUIRED' } }],
      '/api/admin/maintenance/status': [{ status: 200, body: tool() }],
    });
    render(<MaintenancePanel />);
    await settle();
    fireEvent.click(screen.getByTestId('maint-rollback-server'));
    fireEvent.click(screen.getByTestId('maint-confirm-yes'));
    await settle();
    expect(screen.getByTestId('maint-message').textContent).toContain('recent sign-in');
    expect(screen.getByTestId('maint-confirm')).toBeTruthy();
    expect(screen.getByTestId('maint-proof-password')).toBeTruthy();
  });
});

describe('the eight languages', () => {
  const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
  const maint = (language: string) => (JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as { maint: Record<string, string> }).maint;
  const placeholders = (text: string) => [...text.matchAll(/\{\{\s*([^}\s,]+)[^}]*\}\}/g)].map((match) => match[1]).sort().join(',');

  it('every language has the same keys as English, with the same placeholders, none empty and none left in English', () => {
    const base = maint('en');
    expect(Object.keys(base).length).toBeGreaterThan(40);
    for (const language of LANGUAGES.filter((code) => code !== 'en')) {
      const other = maint(language);
      expect(Object.keys(other).sort(), language).toEqual(Object.keys(base).sort());
      for (const [key, text] of Object.entries(base)) {
        expect(other[key].trim(), `${language}.${key}`).not.toBe('');
        expect(placeholders(other[key]), `${language}.${key}`).toBe(placeholders(text));
        if (text.length > 30) expect(other[key], `${language}.${key} is still English`).not.toBe(text);
      }
    }
  });

  it('every key the panel can ask for exists: each reason of a refusal, each event and each action done', () => {
    const base = maint('en');
    for (const reason of ['disabled', 'forbidden', 'busy', 'refused', 'failed', 'timed_out', 'network', 'invalid']) expect(base[`start_${reason}`], reason).toBeTruthy();
    for (const event of ['install', 'rollback', 'install_failed', 'other']) expect(base[`event_${event}`], event).toBeTruthy();
    for (const action of ['install', 'rollback', 'prune']) expect(base[`done_${action}`], action).toBeTruthy();
  });

  it('the Portuguese is the European one', () => {
    const text = Object.values(maint('pt')).join(' ');
    for (const brazilian of ['arquivo', 'tela', 'celular', 'baixar', 'usuário', 'você']) expect(text.toLowerCase(), brazilian).not.toContain(brazilian);
    expect(text).toContain('ficheiro');
  });
});
