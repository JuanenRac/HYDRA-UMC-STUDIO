// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/operatorPin.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The order that makes the display forget its operator PIN, in Configuration, Updates, against a simulated server: how the switch (`operatorPin` of
// /api/admin/server-config) and the state of the order (/api/admin/operator-pin) are read, the confirmation that turning the switch on asks, the reset (a recent
// sign-in with the password and a one-time code, then the exact body of the order), the way each refusal is told, and that the eight catalogs carry the same texts.
// Evidence: simulator; no display is reset here.
// =============================================================================
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../src/i18n';
import { OperatorPinCard } from '../src/components/config/OperatorPinCard';
import { TOKEN_KEY } from '../src/lib/session';
import { resetStudioPrefs } from '../src/lib/studioPrefs';
import {
  operatorPinCodeReady, operatorPinNeedsConfirmation, operatorPinResetBody, operatorPinSwitchBody, parseOperatorPinOrder, parseOperatorPinSwitch,
  readOperatorPinOrder, readOperatorPinSwitch, resetOperatorPin, saveOperatorPinSwitch,
} from '../src/lib/operatorPin';

type Source = 'env' | 'config' | 'default';
const config = (value = false, source: Source = 'default', key = true) => ({
  success: true,
  operatorPin: { enabled: { value, source }, keyFile: { configured: key } },
  updateCheck: { enabled: { value: false, source: 'default' } },
  maintenance: { enabled: { value: true }, requireReauth: { value: true }, requireTotp: { value: true }, reauthSeconds: { value: 300 } },
});
const order = (extra: Record<string, unknown> = {}) => ({ enabled: true, keyConfigured: true, pending: null, last: null, ...extra });

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | 'network';
interface Routes { get?: Reply[]; put?: Reply[]; status?: Reply[]; reset?: Reply[]; login?: Reply[] }
/** A server whose configuration, order state, order and login each answer with the next reply of their list (the last repeats). */
function serve(routes: Routes) {
  const seen: Array<{ url: string; method: string; body: string }> = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    seen.push({ url, method, body: typeof init?.body === 'string' ? init.body : '' });
    let list: Reply[] | undefined;
    if (url.includes('/api/login')) list = routes.login;
    else if (url.includes('/api/admin/operator-pin/reset')) list = routes.reset;
    else if (url.includes('/api/admin/operator-pin')) list = routes.status;
    else if (url.includes('/api/admin/server-config')) list = method === 'PUT' ? routes.put : routes.get;
    const reply: Reply = list ? (list.length > 1 ? (list.shift() as Reply) : list[0]) : { status: 404 };
    if (reply === 'network') throw new TypeError('Failed to fetch');
    const headers = reply.headers ?? {};
    return { ok: reply.status < 300, status: reply.status, json: async () => reply.body ?? {}, headers: { get: (name: string) => headers[name] ?? null } } as unknown as Response;
  }));
  return seen;
}
const settle = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const token = (username: string) => `h.${btoa(JSON.stringify({ username }))}.s`;
const puts = (seen: Array<{ method: string; body: string }>) => seen.filter((call) => call.method === 'PUT').map((call) => JSON.parse(call.body) as unknown);
const posts = (seen: Array<{ url: string; method: string; body: string }>, part: string) => seen.filter((call) => call.method === 'POST' && call.url.includes(part)).map((call) => JSON.parse(call.body) as unknown);

beforeEach(() => { try { window.localStorage.clear(); window.localStorage.setItem(TOKEN_KEY, token('root')); } catch { /* storage may be blocked */ } resetStudioPrefs(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the order that resets the operator PIN: reading and bodies', () => {
  it('reads the switch, its source and whether the key is configured', () => {
    expect(parseOperatorPinSwitch(config(true, 'config', true))).toEqual({ enabled: true, source: 'config', keyConfigured: true, locked: false });
    expect(parseOperatorPinSwitch(config(false, 'default', false))).toEqual({ enabled: false, source: 'default', keyConfigured: false, locked: false });
    expect(parseOperatorPinSwitch(config(true, 'env'))).toMatchObject({ enabled: true, source: 'env', locked: true });
  });

  it('survives answers that do not carry the block (an older server) or carry it wrongly', () => {
    for (const junk of [null, undefined, 'x', 3, [], {}, { operatorPin: null }, { operatorPin: {} }, { operatorPin: { enabled: { value: 'yes', source: 'config' } } }, { operatorPin: { enabled: { value: true, source: 'other' } } }]) {
      expect(parseOperatorPinSwitch(junk)).toBeNull();
    }
  });

  it('reads the state of the order and drops what does not have the shape', () => {
    expect(parseOperatorPinOrder(order())).toEqual({ keyConfigured: true, pending: null, last: null });
    expect(parseOperatorPinOrder(order({ pending: { counter: 4, orderedAt: 'now' }, last: { counter: 3, result: 'applied', at: 'before' } })))
      .toEqual({ keyConfigured: true, pending: { counter: 4, orderedAt: 'now' }, last: { counter: 3, result: 'applied', at: 'before' } });
    expect(parseOperatorPinOrder(order({ last: { counter: 3, result: 'exploded', at: 'before' }, pending: { counter: 'x' } }))).toEqual({ keyConfigured: true, pending: null, last: null });
    for (const junk of [null, 'x', [], {}, { enabled: true }, { enabled: 'yes', keyConfigured: true }]) expect(parseOperatorPinOrder(junk)).toBeNull();
  });

  it('asks for the confirmation only when turning the switch on, and the body carries confirm exactly then', () => {
    const off = parseOperatorPinSwitch(config(false)) as NonNullable<ReturnType<typeof parseOperatorPinSwitch>>;
    const on = parseOperatorPinSwitch(config(true, 'config')) as NonNullable<ReturnType<typeof parseOperatorPinSwitch>>;
    expect(operatorPinNeedsConfirmation(true, off)).toBe(true);
    expect(operatorPinNeedsConfirmation(true, on)).toBe(false);
    expect(operatorPinNeedsConfirmation(false, on)).toBe(false);
    expect(operatorPinSwitchBody(true)).toEqual({ operatorPin: { enabled: true, confirm: true } });
    expect(operatorPinSwitchBody(false)).toEqual({ operatorPin: { enabled: false } });
  });

  it('the order is six digits exactly and its body is the confirmation and the code', () => {
    for (const code of ['123456', ' 123456 ']) expect(operatorPinCodeReady(code), code).toBe(true);
    for (const code of ['', '12345', '1234567', 'abcdef', '12 456', 'ABCD-EFGH']) expect(operatorPinCodeReady(code), code).toBe(false);
    expect(operatorPinResetBody(' 123456 ')).toEqual({ confirm: true, code: '123456' });
  });
});

describe('the calls to the server', () => {
  it('reads the switch and tells what it could not read', async () => {
    serve({ get: [{ status: 200, body: config(true, 'config') }] });
    expect(await readOperatorPinSwitch()).toMatchObject({ ok: true, state: { enabled: true } });
    for (const [reply, reason] of [[{ status: 200, body: { success: true } }, 'unsupported'], [{ status: 404 }, 'unsupported'], [{ status: 403 }, 'forbidden'], ['network', 'network']] as Array<[Reply, string]>) {
      vi.unstubAllGlobals();
      serve({ get: [reply] });
      expect(await readOperatorPinSwitch(), reason).toEqual({ ok: false, reason });
    }
  });

  it('sends the exact body of the switch, returns the warnings and tells each refusal apart', async () => {
    const seen = serve({ put: [{ status: 200, body: { success: true, warnings: ['operator_pin_on', 3] } }, { status: 200, body: { success: true } }] });
    expect(await saveOperatorPinSwitch(true)).toEqual({ ok: true, warnings: ['operator_pin_on'] });
    expect(await saveOperatorPinSwitch(false)).toEqual({ ok: true, warnings: [] });
    expect(puts(seen)).toEqual([{ operatorPin: { enabled: true, confirm: true } }, { operatorPin: { enabled: false } }]);
    for (const [reply, reason] of [[{ status: 403 }, 'forbidden'], [{ status: 401 }, 'forbidden'], [{ status: 409 }, 'locked'], [{ status: 400 }, 'refused'], ['network', 'network']] as Array<[Reply, string]>) {
      vi.unstubAllGlobals();
      serve({ put: [reply] });
      expect(await saveOperatorPinSwitch(true), reason).toEqual({ ok: false, reason });
    }
  });

  it('reads the state of the order; a 404 means the switch of the server is off', async () => {
    serve({ status: [{ status: 200, body: order({ pending: { counter: 2, orderedAt: 't' } }) }] });
    expect(await readOperatorPinOrder()).toMatchObject({ ok: true, state: { pending: { counter: 2 } } });
    for (const [reply, reason] of [[{ status: 404 }, 'off'], [{ status: 403 }, 'forbidden'], [{ status: 500 }, 'unsupported'], [{ status: 200, body: {} }, 'unsupported'], ['network', 'network']] as Array<[Reply, string]>) {
      vi.unstubAllGlobals();
      serve({ status: [reply] });
      expect(await readOperatorPinOrder(), reason).toEqual({ ok: false, reason });
    }
  });

  it('gives the order with the exact body and tells each refusal apart', async () => {
    const seen = serve({ reset: [{ status: 202, body: { ordered: true, counter: 7, orderedAt: 't' } }] });
    expect(await resetOperatorPin('123456')).toEqual({ ok: true, counter: 7 });
    expect(posts(seen, '/operator-pin/reset')).toEqual([{ confirm: true, code: '123456' }]);
    const cases: Array<[Reply, string]> = [
      [{ status: 403, body: { code: 'REAUTH_REQUIRED' } }, 'reauth'], [{ status: 403, body: { code: 'SECOND_FACTOR_REQUIRED' } }, 'second_factor'],
      [{ status: 403, body: { code: 'SECOND_FACTOR_NOT_SET_UP' } }, 'second_factor_missing'], [{ status: 403, body: { code: 'TOTP_INVALID' } }, 'code_invalid'],
      [{ status: 403, body: {} }, 'forbidden'], [{ status: 401 }, 'forbidden'], [{ status: 404 }, 'off'], [{ status: 409, body: { code: 'ORDER_PENDING' } }, 'busy'],
      [{ status: 409, body: { code: 'KEY_NOT_SET' } }, 'no_key'], [{ status: 400 }, 'refused'], ['network', 'network'],
    ];
    for (const [reply, reason] of cases) {
      vi.unstubAllGlobals();
      serve({ reset: [reply] });
      expect(await resetOperatorPin('123456'), reason).toEqual({ ok: false, reason });
    }
    vi.unstubAllGlobals();
    serve({ reset: [{ status: 429, headers: { 'Retry-After': '30' } }] });
    expect(await resetOperatorPin('123456')).toEqual({ ok: false, reason: 'wait', retryAfter: '30' });
  });
});

describe('OperatorPinCard', () => {
  it('shows nothing on a server that does not carry the block', async () => {
    serve({ get: [{ status: 200, body: { success: true } }] });
    render(<OperatorPinCard />);
    await settle();
    expect(screen.queryByTestId('opin-card')).toBeNull();
  });

  it('shows the switch off by default, with its source, and no order while it is off', async () => {
    const seen = serve({ get: [{ status: 200, body: config(false, 'default') }] });
    render(<OperatorPinCard />);
    await settle();
    expect((screen.getByTestId('opin-toggle') as HTMLInputElement).checked).toBe(false);
    expect(screen.getByTestId('opin-status').textContent).toContain('Now: off.');
    expect(screen.queryByTestId('opin-order')).toBeNull();
    expect(seen.some((call) => call.url.includes('/api/admin/operator-pin'))).toBe(false);
  });

  it('is locked when the environment of the server fixes it', async () => {
    const seen = serve({ get: [{ status: 200, body: config(true, 'env') }], status: [{ status: 200, body: order() }] });
    render(<OperatorPinCard />);
    await settle();
    const toggle = screen.getByTestId('opin-toggle') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(toggle.disabled).toBe(true);
    expect(screen.getByTestId('opin-locked')).toBeTruthy();
    expect(puts(seen)).toEqual([]);
  });

  it('turning the switch on asks first, signs in again, sends confirm and reads the state again', async () => {
    const seen = serve({
      get: [{ status: 200, body: config(false) }, { status: 200, body: config(false) }, { status: 200, body: config(true, 'config') }],
      put: [{ status: 200, body: { success: true, warnings: ['operator_pin_on'] } }], login: [{ status: 200, body: { success: true } }], status: [{ status: 200, body: order() }],
    });
    render(<OperatorPinCard />);
    await settle();
    fireEvent.click(screen.getByTestId('opin-toggle'));
    expect(screen.getByTestId('opin-confirm')).toBeTruthy();
    expect(puts(seen)).toEqual([]);
    const yes = screen.getByTestId('opin-confirm-yes') as HTMLButtonElement;
    expect(yes.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('opin-proof-password'), { target: { value: 'secret-pass' } });
    fireEvent.change(screen.getByTestId('opin-proof-code'), { target: { value: '123456' } });
    fireEvent.click(yes);
    await settle();
    expect(puts(seen)).toEqual([{ operatorPin: { enabled: true, confirm: true } }]);
    expect(screen.queryByTestId('opin-confirm')).toBeNull();
    expect(screen.getByTestId('opin-saved').textContent).toContain('is on');
    expect(screen.getByTestId('opin-order')).toBeTruthy();
  });

  it('turning the switch off asks nothing and sends no confirmation', async () => {
    const seen = serve({
      get: [{ status: 200, body: config(true, 'config') }, { status: 200, body: config(true, 'config') }, { status: 200, body: config(false, 'config') }],
      put: [{ status: 200, body: { success: true } }], status: [{ status: 200, body: order() }],
    });
    render(<OperatorPinCard />);
    await settle();
    fireEvent.click(screen.getByTestId('opin-toggle'));
    await settle();
    expect(screen.queryByTestId('opin-confirm')).toBeNull();
    expect(puts(seen)).toEqual([{ operatorPin: { enabled: false } }]);
    expect(screen.getByTestId('opin-saved').textContent).toContain('is off');
  });

  it('warns that the order cannot be given while the server has no key, and keeps the button off', async () => {
    serve({ get: [{ status: 200, body: config(true, 'config', false) }], status: [{ status: 200, body: order({ keyConfigured: false }) }] });
    render(<OperatorPinCard />);
    await settle();
    expect(screen.getByTestId('opin-nokey')).toBeTruthy();
    expect((screen.getByTestId('opin-reset') as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the order that waits for the display and keeps the button off, and shows the last result otherwise', async () => {
    serve({ get: [{ status: 200, body: config(true, 'config') }], status: [{ status: 200, body: order({ pending: { counter: 5, orderedAt: 'T1' } }) }] });
    const view = render(<OperatorPinCard />);
    await settle();
    expect(screen.getByTestId('opin-pending').textContent).toContain('Order 5 waits');
    expect((screen.getByTestId('opin-reset') as HTMLButtonElement).disabled).toBe(true);
    view.unmount();
    vi.unstubAllGlobals();
    serve({ get: [{ status: 200, body: config(true, 'config') }], status: [{ status: 200, body: order({ last: { counter: 4, result: 'replay', at: 'T0' } }) }] });
    render(<OperatorPinCard />);
    await settle();
    expect(screen.getByTestId('opin-last').textContent).toContain('already obeyed');
    expect((screen.getByTestId('opin-reset') as HTMLButtonElement).disabled).toBe(false);
  });

  it('the reset signs in again with the password and the code, then sends the order, and sends nothing before', async () => {
    const seen = serve({
      get: [{ status: 200, body: config(true, 'config') }], status: [{ status: 200, body: order() }, { status: 200, body: order({ pending: { counter: 1, orderedAt: 'T' } }) }],
      login: [{ status: 200, body: { success: true } }], reset: [{ status: 202, body: { ordered: true, counter: 1, orderedAt: 'T' } }],
    });
    render(<OperatorPinCard />);
    await settle();
    fireEvent.click(screen.getByTestId('opin-reset'));
    expect(screen.getByTestId('opin-reset-confirm')).toBeTruthy();
    expect(posts(seen, '/operator-pin/reset')).toEqual([]);
    const yes = screen.getByTestId('opin-reset-yes') as HTMLButtonElement;
    expect(yes.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('opin-reset-proof-password'), { target: { value: 'secret-pass' } });
    fireEvent.change(screen.getByTestId('opin-reset-proof-code'), { target: { value: '12345' } });
    expect(yes.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('opin-reset-proof-code'), { target: { value: '123456' } });
    expect(yes.disabled).toBe(false);
    fireEvent.click(yes);
    await settle();
    const calls = seen.filter((call) => call.method === 'POST').map((call) => call.url.replace(/^.*\/api/, '/api'));
    expect(calls).toEqual(['/api/login', '/api/admin/operator-pin/reset']);
    expect(posts(seen, '/api/login')).toEqual([{ username: 'root', password: 'secret-pass', totp: '123456' }]);
    expect(posts(seen, '/operator-pin/reset')).toEqual([{ confirm: true, code: '123456' }]);
    expect(screen.queryByTestId('opin-reset-confirm')).toBeNull();
    expect(screen.getByTestId('opin-saved').textContent).toContain('waits for the display');
    expect(screen.getByTestId('opin-pending')).toBeTruthy();
  });

  it('sends no order when the sign-in fails or the question is cancelled', async () => {
    const seen = serve({ get: [{ status: 200, body: config(true, 'config') }], status: [{ status: 200, body: order() }], login: [{ status: 401 }], reset: [{ status: 202, body: { counter: 1 } }] });
    render(<OperatorPinCard />);
    await settle();
    fireEvent.click(screen.getByTestId('opin-reset'));
    fireEvent.change(screen.getByTestId('opin-reset-proof-password'), { target: { value: 'wrong' } });
    fireEvent.change(screen.getByTestId('opin-reset-proof-code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('opin-reset-yes'));
    await settle();
    expect(screen.getByTestId('opin-message').textContent).toMatch(/not right/i);
    expect(screen.getByTestId('opin-reset-confirm')).toBeTruthy();
    fireEvent.click(screen.getByTestId('opin-reset-no'));
    expect(screen.queryByTestId('opin-reset-confirm')).toBeNull();
    expect(posts(seen, '/operator-pin/reset')).toEqual([]);
  });

  it('says why the order was refused', async () => {
    for (const [reply, text] of [
      [{ status: 403, body: { code: 'TOTP_INVALID' } }, 'one-time code is not right'], [{ status: 403, body: { code: 'REAUTH_REQUIRED' } }, 'recent sign-in'],
      [{ status: 429, headers: { 'Retry-After': '30' } }, 'Wait 30 seconds'], [{ status: 409, body: { code: 'KEY_NOT_SET' } }, 'does not hold the key'], ['network', 'could not be reached'],
    ] as Array<[Reply, string]>) {
      serve({ get: [{ status: 200, body: config(true, 'config') }], status: [{ status: 200, body: order() }], login: [{ status: 200, body: {} }], reset: [reply] });
      const view = render(<OperatorPinCard />);
      await settle();
      fireEvent.click(screen.getByTestId('opin-reset'));
      fireEvent.change(screen.getByTestId('opin-reset-proof-password'), { target: { value: 'secret-pass' } });
      fireEvent.change(screen.getByTestId('opin-reset-proof-code'), { target: { value: '123456' } });
      fireEvent.click(screen.getByTestId('opin-reset-yes'));
      await settle();
      expect(screen.getByTestId('opin-message').textContent, text).toContain(text);
      view.unmount();
      vi.unstubAllGlobals();
    }
  });
});

describe('the eight languages', () => {
  const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
  const block = (language: string) => (JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as { opin: Record<string, string> }).opin;
  const placeholders = (text: string) => [...text.matchAll(/\{\{\s*([^}\s,]+)[^}]*\}\}/g)].map((match) => match[1]).sort().join(',');

  it('every language has the same keys as English, none empty and none left in English', () => {
    const base = block('en');
    expect(Object.keys(base).length).toBeGreaterThan(40);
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

  it('every key the card can ask for exists: each source, each refusal, each result and each reason', () => {
    const base = block('en');
    for (const source of ['env', 'config', 'default']) expect(base[`source_${source}`], source).toBeTruthy();
    for (const reason of ['forbidden', 'locked', 'refused', 'network']) expect(base[`error_${reason}`], reason).toBeTruthy();
    for (const result of ['applied', 'bad_mac', 'replay', 'write_failed', 'disabled', 'bad_order']) expect(base[`result_${result}`], result).toBeTruthy();
    for (const reason of ['reauth', 'second_factor', 'second_factor_missing', 'code_invalid', 'wait', 'off', 'busy', 'no_key', 'forbidden', 'refused', 'network']) expect(base[`reset_error_${reason}`], reason).toBeTruthy();
    for (const result of ['on', 'off', 'sent']) expect(base[`saved_${result}`], result).toBeTruthy();
  });

  it('the Portuguese is the European one', () => {
    const text = Object.values(block('pt')).join(' ');
    for (const brazilian of ['arquivo', 'tela', 'celular', 'baixar', 'usuário', 'você', 'senha']) expect(text.toLowerCase(), brazilian).not.toContain(brazilian);
  });
});
