// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/manifestFlash.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The switch of the flash with a signed update manifest (`updateManifest.flashEnabled` of /api/admin/server-config), in Configuration, Updates, against a simulated
// server: how the answer is read, the state and its source, a switch fixed by the environment of the server, the confirmation (with the proof of a recent sign-in)
// that turning it on asks and turning it off does not, the exact body of each change, the way each refusal is told, and that the eight catalogs carry the same texts.
// Evidence: simulator; no firmware is flashed here.
// =============================================================================
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../src/i18n';
import { ManifestFlashSwitch } from '../src/components/config/ManifestFlashSwitch';
import { TOKEN_KEY } from '../src/lib/session';
import { resetStudioPrefs } from '../src/lib/studioPrefs';
import { manifestFlashBody, manifestFlashNeedsConfirmation, parseManifestFlash, readManifestFlash, saveManifestFlash } from '../src/lib/manifestFlash';

type Source = 'env' | 'config' | 'default';
const config = (value = false, source: Source = 'default', keys = true, extra: Record<string, unknown> = {}) => ({
  success: true,
  updateManifest: { flashEnabled: { value, source }, trustedKeysFile: { configured: keys } },
  updateCheck: { enabled: { value: false, source: 'default' } },
  maintenance: { enabled: { value: true }, requireReauth: { value: true }, requireTotp: { value: false }, reauthSeconds: { value: 300 } },
  ...extra,
});

type Reply = { status: number; body?: unknown } | 'network';
/** A server whose configuration is read with GET and changed with PUT, each with the next reply of its list (the last repeats); the login too. */
function serve(routes: { get?: Reply[]; put?: Reply[]; login?: Reply[] }) {
  const seen: Array<{ url: string; method: string; body: string }> = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    seen.push({ url, method, body: typeof init?.body === 'string' ? init.body : '' });
    const list = url.includes('/api/login') ? routes.login : url.includes('/api/admin/server-config') ? (method === 'PUT' ? routes.put : routes.get) : undefined;
    const reply: Reply = list ? (list.length > 1 ? (list.shift() as Reply) : list[0]) : { status: 404 };
    if (reply === 'network') throw new TypeError('Failed to fetch');
    return { ok: reply.status < 300, status: reply.status, json: async () => reply.body ?? {} } as unknown as Response;
  }));
  return seen;
}
const settle = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const token = (username: string) => `h.${btoa(JSON.stringify({ username }))}.s`;
const puts = (seen: Array<{ method: string; body: string }>) => seen.filter((call) => call.method === 'PUT').map((call) => JSON.parse(call.body) as unknown);

beforeEach(() => { try { window.localStorage.clear(); window.localStorage.setItem(TOKEN_KEY, token('root')); } catch { /* storage may be blocked */ } resetStudioPrefs(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the switch of the flash with a signed update manifest: reading and body', () => {
  it('reads the state, its source and whether the trusted keys are configured', () => {
    expect(parseManifestFlash(config(true, 'config', true))).toEqual({ enabled: true, source: 'config', keysConfigured: true, locked: false });
    expect(parseManifestFlash(config(false, 'default', false))).toEqual({ enabled: false, source: 'default', keysConfigured: false, locked: false });
    expect(parseManifestFlash(config(true, 'env'))).toMatchObject({ enabled: true, source: 'env', locked: true });
  });

  it('survives answers that do not carry the block (an older server) or carry it wrongly', () => {
    for (const junk of [null, undefined, 'x', 3, [], {}, { updateManifest: null }, { updateManifest: {} }, { updateManifest: { flashEnabled: { value: 'yes', source: 'config' } } }, { updateManifest: { flashEnabled: { value: true, source: 'other' } } }]) {
      expect(parseManifestFlash(junk)).toBeNull();
    }
    expect(parseManifestFlash({ updateManifest: { flashEnabled: { value: true, source: 'config' } } })?.keysConfigured).toBe(false);
  });

  it('asks for the confirmation only when turning it on, and the body carries confirm exactly then', () => {
    const off = parseManifestFlash(config(false)) as NonNullable<ReturnType<typeof parseManifestFlash>>;
    const on = parseManifestFlash(config(true, 'config')) as NonNullable<ReturnType<typeof parseManifestFlash>>;
    expect(manifestFlashNeedsConfirmation(true, off)).toBe(true);
    expect(manifestFlashNeedsConfirmation(true, on)).toBe(false);
    expect(manifestFlashNeedsConfirmation(false, on)).toBe(false);
    expect(manifestFlashNeedsConfirmation(false, off)).toBe(false);
    expect(manifestFlashBody(true)).toEqual({ updateManifest: { flashEnabled: true, confirm: true } });
    expect(manifestFlashBody(false)).toEqual({ updateManifest: { flashEnabled: false } });
  });
});

describe('the calls to the server', () => {
  it('reads the block and tells what it could not read', async () => {
    serve({ get: [{ status: 200, body: config(true, 'config') }] });
    expect(await readManifestFlash()).toMatchObject({ ok: true, state: { enabled: true } });
    vi.unstubAllGlobals();
    serve({ get: [{ status: 200, body: { success: true } }] });
    expect(await readManifestFlash()).toEqual({ ok: false, reason: 'unsupported' });
    vi.unstubAllGlobals();
    serve({ get: [{ status: 404 }] });
    expect(await readManifestFlash()).toEqual({ ok: false, reason: 'unsupported' });
    vi.unstubAllGlobals();
    serve({ get: [{ status: 403 }] });
    expect(await readManifestFlash()).toEqual({ ok: false, reason: 'forbidden' });
    vi.unstubAllGlobals();
    serve({ get: ['network'] });
    expect(await readManifestFlash()).toEqual({ ok: false, reason: 'network' });
  });

  it('sends the exact body, returns the warnings of the server and tells each refusal apart', async () => {
    const seen = serve({ put: [{ status: 200, body: { success: true, warnings: ['manifest_flash_on', 3] } }, { status: 200, body: { success: true } }] });
    expect(await saveManifestFlash(true)).toEqual({ ok: true, warnings: ['manifest_flash_on'] });
    expect(await saveManifestFlash(false)).toEqual({ ok: true, warnings: [] });
    expect(puts(seen)).toEqual([{ updateManifest: { flashEnabled: true, confirm: true } }, { updateManifest: { flashEnabled: false } }]);
    for (const [reply, reason] of [[{ status: 403 }, 'forbidden'], [{ status: 401 }, 'forbidden'], [{ status: 409 }, 'locked'], [{ status: 400 }, 'refused'], ['network', 'network']] as Array<[Reply, string]>) {
      vi.unstubAllGlobals();
      serve({ put: [reply] });
      expect(await saveManifestFlash(true), reason).toEqual({ ok: false, reason });
    }
    for (const [code, reason] of [['REAUTH_REQUIRED', 'reauth'], ['SECOND_FACTOR_REQUIRED', 'second_factor'], ['SECOND_FACTOR_NOT_SET_UP', 'second_factor_missing']]) {
      vi.unstubAllGlobals();
      serve({ put: [{ status: 403, body: { code } }] });
      expect(await saveManifestFlash(true), code).toEqual({ ok: false, reason });
    }
  });
});

describe('ManifestFlashSwitch', () => {
  it('shows nothing on a server that does not carry the block', async () => {
    serve({ get: [{ status: 200, body: { success: true } }] });
    render(<ManifestFlashSwitch />);
    await settle();
    expect(screen.queryByTestId('mflash-card')).toBeNull();
  });

  it('shows the state off by default, with its source', async () => {
    serve({ get: [{ status: 200, body: config(false, 'default') }] });
    render(<ManifestFlashSwitch />);
    await settle();
    expect((screen.getByTestId('mflash-toggle') as HTMLInputElement).checked).toBe(false);
    expect(screen.getByTestId('mflash-status').textContent).toContain('Now: off.');
    expect(screen.getByTestId('mflash-status').textContent).toContain('default');
    expect(screen.queryByTestId('mflash-locked')).toBeNull();
  });

  it('is locked when the environment of the server fixes it', async () => {
    const seen = serve({ get: [{ status: 200, body: config(true, 'env') }] });
    render(<ManifestFlashSwitch />);
    await settle();
    const toggle = screen.getByTestId('mflash-toggle') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(toggle.disabled).toBe(true);
    expect(screen.getByTestId('mflash-locked')).toBeTruthy();
    expect(screen.getByTestId('mflash-status').textContent).toContain('environment of the server');
    expect(puts(seen)).toEqual([]);
  });

  it('warns that a flash with a manifest is still refused while the server has no trusted keys', async () => {
    serve({ get: [{ status: 200, body: config(true, 'config', false) }] });
    render(<ManifestFlashSwitch />);
    await settle();
    expect(screen.getByTestId('mflash-nokeys')).toBeTruthy();
  });

  it('turning it on asks first, signs in again, sends confirm and reads the state again', async () => {
    const seen = serve({
      get: [{ status: 200, body: config(false) }, { status: 200, body: config(false) }, { status: 200, body: config(true, 'config') }],
      put: [{ status: 200, body: { success: true, warnings: ['manifest_flash_on'] } }], login: [{ status: 200, body: { success: true } }],
    });
    render(<ManifestFlashSwitch />);
    await settle();
    fireEvent.click(screen.getByTestId('mflash-toggle'));
    expect(screen.getByTestId('mflash-confirm')).toBeTruthy();
    expect(puts(seen)).toEqual([]);
    const yes = screen.getByTestId('mflash-confirm-yes') as HTMLButtonElement;
    expect(yes.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('mflash-proof-password'), { target: { value: 'secret-pass' } });
    expect(yes.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('mflash-proof-code'), { target: { value: '123456' } });
    expect(yes.disabled).toBe(false);
    fireEvent.click(yes);
    await settle();
    const order = seen.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.url.replace(/^.*\/api/, '/api')}`);
    expect(order).toEqual(['POST /api/login', 'PUT /api/admin/server-config']);
    expect(JSON.parse(seen.find((call) => call.url.includes('/api/login'))?.body ?? '{}')).toEqual({ username: 'root', password: 'secret-pass', totp: '123456' });
    expect(puts(seen)).toEqual([{ updateManifest: { flashEnabled: true, confirm: true } }]);
    expect(screen.queryByTestId('mflash-confirm')).toBeNull();
    expect(screen.getByTestId('mflash-saved').textContent).toContain('is on');
    expect((screen.getByTestId('mflash-toggle') as HTMLInputElement).checked).toBe(true);
  });

  it('sends nothing when the password is wrong or the question is cancelled', async () => {
    const seen = serve({ get: [{ status: 200, body: config(false) }], put: [{ status: 200, body: { success: true } }], login: [{ status: 401 }] });
    render(<ManifestFlashSwitch />);
    await settle();
    fireEvent.click(screen.getByTestId('mflash-toggle'));
    fireEvent.change(screen.getByTestId('mflash-proof-password'), { target: { value: 'wrong' } });
    fireEvent.change(screen.getByTestId('mflash-proof-code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('mflash-confirm-yes'));
    await settle();
    expect(screen.getByTestId('mflash-message').textContent).toMatch(/not right/i);
    expect(screen.getByTestId('mflash-confirm')).toBeTruthy();
    fireEvent.click(screen.getByTestId('mflash-confirm-no'));
    expect(screen.queryByTestId('mflash-confirm')).toBeNull();
    expect(puts(seen)).toEqual([]);
  });

  it('turning it off asks nothing and sends no confirmation', async () => {
    const seen = serve({ get: [{ status: 200, body: config(true, 'config') }, { status: 200, body: config(true, 'config') }, { status: 200, body: config(false, 'config') }], put: [{ status: 200, body: { success: true } }] });
    render(<ManifestFlashSwitch />);
    await settle();
    fireEvent.click(screen.getByTestId('mflash-toggle'));
    await settle();
    expect(screen.queryByTestId('mflash-confirm')).toBeNull();
    expect(puts(seen)).toEqual([{ updateManifest: { flashEnabled: false } }]);
    expect(screen.getByTestId('mflash-saved').textContent).toContain('is off');
  });

  it('says why a change did not happen and looks at the state again', async () => {
    for (const [reply, text] of [[{ status: 409 }, 'fixes this switch'], [{ status: 403 }, 'administrator'], [{ status: 400 }, 'refused'], ['network', 'could not be reached']] as Array<[Reply, string]>) {
      serve({ get: [{ status: 200, body: config(true, 'config') }], put: [reply] });
      const view = render(<ManifestFlashSwitch />);
      await settle();
      fireEvent.click(screen.getByTestId('mflash-toggle'));
      await settle();
      expect(screen.getByTestId('mflash-message').textContent, text).toContain(text);
      view.unmount();
      vi.unstubAllGlobals();
    }
  });
});

describe('the eight languages', () => {
  const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
  const block = (language: string) => (JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as { mflash: Record<string, string> }).mflash;
  const placeholders = (text: string) => [...text.matchAll(/\{\{\s*([^}\s,]+)[^}]*\}\}/g)].map((match) => match[1]).sort().join(',');

  it('every language has the same keys as English, none empty and none left in English', () => {
    const base = block('en');
    expect(Object.keys(base).length).toBeGreaterThan(15);
    for (const language of LANGUAGES.filter((code) => code !== 'en')) {
      const other = block(language);
      expect(Object.keys(other).sort(), language).toEqual(Object.keys(base).sort());
      for (const [key, text] of Object.entries(base)) {
        expect(other[key].trim(), `${language}.${key}`).not.toBe('');
        expect(placeholders(other[key]), `${language}.${key}`).toBe(placeholders(text));
        if (text.length > 30) expect(other[key], `${language}.${key} is still English`).not.toBe(text);
      }
    }
  });

  it('every key the switch can ask for exists: each source, each refusal and each result', () => {
    const base = block('en');
    for (const source of ['env', 'config', 'default']) expect(base[`source_${source}`], source).toBeTruthy();
    for (const reason of ['forbidden', 'locked', 'refused', 'network']) expect(base[`error_${reason}`], reason).toBeTruthy();
    for (const result of ['on', 'off']) expect(base[`saved_${result}`], result).toBeTruthy();
    for (const state of ['on', 'off']) expect(base[`status_${state}`], state).toBeTruthy();
  });

  it('the Portuguese is the European one', () => {
    const text = Object.values(block('pt')).join(' ');
    for (const brazilian of ['arquivo', 'tela', 'celular', 'baixar', 'usuário', 'você']) expect(text.toLowerCase(), brazilian).not.toContain(brazilian);
  });
});
