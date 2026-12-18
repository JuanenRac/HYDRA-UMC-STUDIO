// =============================================================================
// HYDRA-UMC STUDIO - src/lib/operatorPin.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The order that makes the display forget its operator PIN. Two parts: the switch of the server (the `operatorPin` block of GET/PUT /api/admin/server-config, OFF by
// default; turning it on carries `confirm: true` and the answer says `operator_pin_on` among its warnings; when the environment of the server fixes it the source is
// `env` and any change is answered 409) and the order itself (GET /api/admin/operator-pin for the state, POST /api/admin/operator-pin/reset to give the order). The
// reset needs a recent sign-in with the password and a one-time code, `confirm: true` and a six-digit one-time code in the body (a recovery code is not accepted); the
// server signs the order and the display, not the server, decides whether to obey it. An answer without the block is a server that predates it.
import { asObject } from './panelApi';
import { ServerHttpError, serverClient, settle } from './serverClient';
import { apiUrl } from './apiBase';
import { authFetch } from './session';

export type OperatorPinSource = 'env' | 'config' | 'default';
export type OperatorPinResult = 'applied' | 'bad_mac' | 'replay' | 'write_failed' | 'disabled' | 'bad_order';

export interface OperatorPinSwitch {
  enabled: boolean;
  source: OperatorPinSource;
  /** True when the server has the file with the key that signs the order (without it the order is refused). */
  keyConfigured: boolean;
  /** True when the environment of the server fixes the switch: it cannot be changed from here. */
  locked: boolean;
}

export interface OperatorPinOrderState {
  keyConfigured: boolean;
  pending: { counter: number; orderedAt: string } | null;
  last: { counter: number; result: OperatorPinResult; at: string } | null;
}

const RESULTS: readonly string[] = ['applied', 'bad_mac', 'replay', 'write_failed', 'disabled', 'bad_order'];
const isSource = (value: unknown): value is OperatorPinSource => value === 'env' || value === 'config' || value === 'default';

/** The `operatorPin` block of the answer of GET /api/admin/server-config; null when it does not have the shape. */
export function parseOperatorPinSwitch(data: unknown): OperatorPinSwitch | null {
  const block = asObject(asObject(data).operatorPin);
  const flag = asObject(block.enabled);
  if (typeof flag.value !== 'boolean' || !isSource(flag.source)) return null;
  return { enabled: flag.value, source: flag.source, keyConfigured: asObject(block.keyFile).configured === true, locked: flag.source === 'env' };
}

/** Only turning it on needs the confirmation of the person (and the server asks for `confirm: true`). */
export const operatorPinNeedsConfirmation = (wanted: boolean, current: OperatorPinSwitch): boolean => wanted && !current.enabled;

/** The body of the PUT: `confirm: true` exactly when turning it on. */
export const operatorPinSwitchBody = (wanted: boolean): { operatorPin: { enabled: boolean; confirm?: true } } =>
  ({ operatorPin: { enabled: wanted, ...(wanted ? { confirm: true as const } : {}) } });

/** The answer of GET /api/admin/operator-pin; null when it does not have the shape. */
export function parseOperatorPinOrder(data: unknown): OperatorPinOrderState | null {
  const body = asObject(data);
  if (typeof body.enabled !== 'boolean' || typeof body.keyConfigured !== 'boolean') return null;
  const pending = asObject(body.pending);
  const last = asObject(body.last);
  return {
    keyConfigured: body.keyConfigured,
    pending: typeof pending.counter === 'number' && typeof pending.orderedAt === 'string' ? { counter: pending.counter, orderedAt: pending.orderedAt } : null,
    last: typeof last.counter === 'number' && typeof last.at === 'string' && RESULTS.includes(last.result as string)
      ? { counter: last.counter, result: last.result as OperatorPinResult, at: last.at } : null,
  };
}

/** The body of the POST: the confirmation and the six-digit code of the authenticator. */
export const operatorPinResetBody = (code: string): { confirm: true; code: string } => ({ confirm: true, code: code.trim() });

/** The code of the order is six digits exactly (the server accepts no recovery code here). */
export const operatorPinCodeReady = (code: string): boolean => /^[0-9]{6}$/.test(code.trim());

export type OperatorPinSwitchRead = { ok: true; state: OperatorPinSwitch } | { ok: false; reason: 'unsupported' | 'forbidden' | 'network' };
export type OperatorPinSwitchSave = { ok: true; warnings: string[] } | { ok: false; reason: 'forbidden' | 'locked' | 'refused' | 'network' };
export type OperatorPinOrderRead = { ok: true; state: OperatorPinOrderState } | { ok: false; reason: 'off' | 'unsupported' | 'forbidden' | 'network' };
export type OperatorPinReset =
  | { ok: true; counter: number }
  | { ok: false; reason: 'reauth' | 'second_factor' | 'second_factor_missing' | 'code_invalid' | 'wait' | 'off' | 'busy' | 'no_key' | 'forbidden' | 'refused' | 'network'; retryAfter?: string };

export async function readOperatorPinSwitch(): Promise<OperatorPinSwitchRead> {
  try {
    const { status, data } = await settle(() => serverClient.getAdminServerConfig());
    if (status === 401 || status === 403) return { ok: false, reason: 'forbidden' };
    if (status !== 200) return { ok: false, reason: 'unsupported' };
    const state = parseOperatorPinSwitch(data);
    return state ? { ok: true, state } : { ok: false, reason: 'unsupported' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export async function saveOperatorPinSwitch(wanted: boolean): Promise<OperatorPinSwitchSave> {
  try {
    const body = operatorPinSwitchBody(wanted) as unknown as NonNullable<Parameters<typeof serverClient.putAdminServerConfig>[0]>['body'];
    const answer = asObject(await serverClient.putAdminServerConfig({ body }));
    const warnings = Array.isArray(answer.warnings) ? answer.warnings.filter((item): item is string => typeof item === 'string') : [];
    return { ok: true, warnings };
  } catch (error) {
    if (!(error instanceof ServerHttpError)) return { ok: false, reason: 'network' };
    if (error.status === 401 || error.status === 403) return { ok: false, reason: 'forbidden' };
    if (error.status === 409) return { ok: false, reason: 'locked' };
    return { ok: false, reason: 'refused' };
  }
}

async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; data: unknown; retryAfter: string | null }> {
  const init: RequestInit = { method };
  if (body !== undefined) { init.headers = { 'Content-Type': 'application/json' }; init.body = JSON.stringify(body); }
  const res = await authFetch(apiUrl(path), init);
  const data = await Promise.resolve().then(() => res.json()).catch(() => null);
  return { status: res.status, data, retryAfter: res.headers?.get('Retry-After') ?? null };
}

/** The state of the order (404 means the switch of the server is off). */
export async function readOperatorPinOrder(): Promise<OperatorPinOrderRead> {
  try {
    const { status, data } = await call('GET', '/api/admin/operator-pin');
    if (status === 401 || status === 403) return { ok: false, reason: 'forbidden' };
    if (status === 404) return { ok: false, reason: 'off' };
    if (status !== 200) return { ok: false, reason: 'unsupported' };
    const state = parseOperatorPinOrder(data);
    return state ? { ok: true, state } : { ok: false, reason: 'unsupported' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Gives the order. The recent sign-in is made before (src/lib/updateGuard.ts); a 403 says what is still missing by its `code`. */
export async function resetOperatorPin(code: string): Promise<OperatorPinReset> {
  try {
    const { status, data, retryAfter } = await call('POST', '/api/admin/operator-pin/reset', operatorPinResetBody(code));
    if (status === 202) {
      const counter = asObject(data).counter;
      return { ok: true, counter: typeof counter === 'number' ? counter : 0 };
    }
    if (status === 429) return { ok: false, reason: 'wait', ...(retryAfter ? { retryAfter } : {}) };
    if (status === 404) return { ok: false, reason: 'off' };
    if (status === 409) return { ok: false, reason: asObject(data).code === 'KEY_NOT_SET' ? 'no_key' : 'busy' };
    if (status === 403) {
      switch (asObject(data).code) {
        case 'REAUTH_REQUIRED': return { ok: false, reason: 'reauth' };
        case 'SECOND_FACTOR_REQUIRED': return { ok: false, reason: 'second_factor' };
        case 'SECOND_FACTOR_NOT_SET_UP': return { ok: false, reason: 'second_factor_missing' };
        case 'TOTP_INVALID': return { ok: false, reason: 'code_invalid' };
        default: return { ok: false, reason: 'forbidden' };
      }
    }
    if (status === 401) return { ok: false, reason: 'forbidden' };
    return { ok: false, reason: 'refused' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
