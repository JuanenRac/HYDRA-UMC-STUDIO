// =============================================================================
// HYDRA-UMC STUDIO - src/lib/updateGuard.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// What updating the device from Configuration asks of the person and which switches decide it. The server asks for a RECENT sign-in of the same account (the
// password and, with the second factor on, a one-time code) before it applies, takes up or goes back; the proof is a sign-in through POST /api/login that this
// module makes with its own request (no token, so the session of the app is never touched and a wrong password cannot sign the person out). The switches (look
// for releases, allow applying, ask for the password, ask for the code, how long the sign-in counts) are read from and saved to the configuration of the server.
// Everything is off or strict by default on the server; a server that does not answer the configuration leaves the panels as they were (the server's own 403 then says
// what is missing).
import { asObject } from './panelApi';
import { ServerHttpError, makeTokenClient, serverClient, settle } from './serverClient';
import { readToken } from './session';
import { usernameFromToken } from './settingsScope';

export interface UpdateSwitches { look: boolean; apply: boolean; requireReauth: boolean; requireTotp: boolean; reauthSeconds: number }

export const REAUTH_MIN_SECONDS = 30;
export const REAUTH_MAX_SECONDS = 3600;

const flag = (value: unknown, fallback: boolean): boolean => {
  const cell = asObject(value).value;
  return typeof cell === 'boolean' ? cell : fallback;
};

/** The switches out of the answer of GET /api/admin/server-config; null when the answer does not carry them (an older server). */
export function parseSwitches(data: unknown): UpdateSwitches | null {
  const body = asObject(data);
  if (!('updateCheck' in body) || !('maintenance' in body)) return null;
  const maintenance = asObject(body.maintenance);
  const seconds = asObject(maintenance.reauthSeconds).value;
  return {
    look: flag(asObject(body.updateCheck).enabled, false),
    apply: flag(maintenance.enabled, false),
    requireReauth: flag(maintenance.requireReauth, true),
    requireTotp: flag(maintenance.requireTotp, true),
    reauthSeconds: typeof seconds === 'number' && Number.isFinite(seconds) ? Math.min(REAUTH_MAX_SECONDS, Math.max(REAUTH_MIN_SECONDS, Math.floor(seconds))) : 300,
  };
}

export async function readSwitches(): Promise<UpdateSwitches | null> {
  try {
    const { status, data } = await settle(() => serverClient.getAdminServerConfig());
    return status === 200 ? parseSwitches(data) : null;
  } catch {
    return null;
  }
}

export type SwitchChange =
  | { kind: 'look'; value: boolean }
  | { kind: 'apply'; value: boolean }
  | { kind: 'requireReauth'; value: boolean }
  | { kind: 'requireTotp'; value: boolean }
  | { kind: 'reauthSeconds'; value: number };

/** Turning on the installing routes and turning down the proof of a sign-in are the changes the server only takes with `confirm: true`. */
export const needsConfirmation = (change: SwitchChange, current: UpdateSwitches | null): boolean =>
  (change.kind === 'apply' && change.value && current?.apply !== true) ||
  ((change.kind === 'requireReauth' || change.kind === 'requireTotp') && !change.value && current?.[change.kind] !== false);

/** The body of the PUT for one change (`confirmed` adds the confirmation the server asks for in the two risky cases). */
export function changeBody(change: SwitchChange, confirmed: boolean): { updateCheck?: Record<string, unknown>; maintenance?: Record<string, unknown> } {
  const confirm = confirmed ? { confirm: true } : {};
  switch (change.kind) {
    case 'look': return { updateCheck: { enabled: change.value } };
    case 'apply': return { maintenance: { enabled: change.value, ...confirm } };
    case 'requireReauth': return { maintenance: { requireReauth: change.value, ...confirm } };
    case 'requireTotp': return { maintenance: { requireTotp: change.value, ...confirm } };
    default: return { maintenance: { reauthSeconds: change.value } };
  }
}

export type SaveSwitchResult = { ok: true; switches: UpdateSwitches | null } | { ok: false; reason: 'forbidden' | 'locked' | 'refused' | 'network' };

export async function saveSwitch(change: SwitchChange, confirmed: boolean): Promise<SaveSwitchResult> {
  try {
    const answer = await serverClient.putAdminServerConfig({ body: changeBody(change, confirmed) });
    return { ok: true, switches: parseSwitches(answer) };
  } catch (error) {
    if (!(error instanceof ServerHttpError)) return { ok: false, reason: 'network' };
    if (error.status === 401 || error.status === 403) return { ok: false, reason: 'forbidden' };
    if (error.status === 409) return { ok: false, reason: 'locked' };
    return { ok: false, reason: 'refused' };
  }
}

/** What the person is asked for in the confirmation, given the switches (null: unknown, nothing is asked until the server says so) and whether the server already refused for lack of it. */
export interface ProofNeeds { password: boolean; code: boolean }
export const proofNeeds = (switches: UpdateSwitches | null, revealed: Partial<ProofNeeds> = {}): ProofNeeds => ({
  password: switches?.requireReauth === true || switches?.requireTotp === true || revealed.password === true,
  code: switches?.requireTotp === true || revealed.code === true,
});
export interface Proof { password: string; code: string }
export const emptyProof: Proof = { password: '', code: '' };
/** The proof is ready to send when each field that is asked for is filled (the code is the six digits of the authenticator or a recovery code). */
export const proofReady = (needs: ProofNeeds, proof: Proof): boolean => (!needs.password || proof.password.length > 0) && (!needs.code || proof.code.trim().length >= 6);

export type ReauthResult = { ok: true } | { ok: false; reason: 'invalid' | 'locked' | 'refused' | 'network' | 'no_account' };

/** Signs in again with the password (and the code) so the server records a recent sign-in. The answer of the sign-in is thrown away: it is a proof, not a new session. */
export async function reauthenticate(proof: Proof, needs: ProofNeeds, username: string | null = usernameFromToken(readToken()), client = makeTokenClient(null)): Promise<ReauthResult> {
  if (!username) return { ok: false, reason: 'no_account' };
  try {
    await client.postLogin({ body: { username, password: proof.password, ...(needs.code && proof.code.trim() ? { totp: proof.code.trim() } : {}) } });
    return { ok: true };
  } catch (error) {
    if (!(error instanceof ServerHttpError)) return { ok: false, reason: 'network' };
    if (error.status === 401) return { ok: false, reason: 'invalid' };
    if (error.status === 429) return { ok: false, reason: 'locked' };
    return { ok: false, reason: 'refused' };
  }
}

/** What a 403 of apply says is missing (the `code` of its body), as the part of the translation key after `guard.start_`; null for any other refusal. */
export function guardReasonOf(body: unknown): 'reauth' | 'second_factor' | 'second_factor_missing' | null {
  switch (asObject(body).code) {
    case 'REAUTH_REQUIRED': return 'reauth';
    case 'SECOND_FACTOR_REQUIRED': return 'second_factor';
    case 'SECOND_FACTOR_NOT_SET_UP': return 'second_factor_missing';
    default: return null;
  }
}
