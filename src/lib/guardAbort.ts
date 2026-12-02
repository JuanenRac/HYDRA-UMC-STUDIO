// =============================================================================
// HYDRA-UMC STUDIO - src/lib/guardAbort.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Why the trajectory guard of the server last refused or stopped the playback of a robot, read only. The server answers
// `GET /api/robot/:id/guard-abort` with `{ robotId, abort }`, where `abort` is null or `{ code, index, detail, at }`; the route exists only while the guard is
// on (off as shipped), so a 404 means "no guard", not an error. Nothing here changes anything on the server.
import { apiUrl } from './apiBase';
import { authFetch } from './session';

export const GUARD_ABORT_CODES = ['not-finite', 'joint-out-of-range', 'position-out-of-range', 'start-too-far', 'step-too-large', 'point-unusable'] as const;
export type GuardAbortCode = (typeof GUARD_ABORT_CODES)[number];

export interface GuardAbort {
  /** The stable cause the guard gave. */
  code: GuardAbortCode;
  /** The point of the path that failed (0 is the first). */
  index: number;
  /** The text of the server; technical, shown only as a tooltip. */
  detail: string;
  /** When it happened (a date-time). */
  at: string;
}

export type GuardAbortReading =
  | { state: 'off' }
  | { state: 'none' }
  | { state: 'abort'; abort: GuardAbort }
  | { state: 'error' };

const object = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** The reading in an answer of the route; `error` when the answer is not what the contract declares (an unknown cause included, so a new cause is never shown wrongly). */
export function parseGuardAbort(data: unknown): GuardAbortReading {
  const body = object(data);
  if (!('abort' in body)) return { state: 'error' };
  if (body.abort === null) return { state: 'none' };
  const a = object(body.abort);
  const code = GUARD_ABORT_CODES.find((known) => known === a.code);
  if (!code || typeof a.index !== 'number' || !Number.isInteger(a.index) || a.index < 0 || typeof a.at !== 'string') return { state: 'error' };
  return { state: 'abort', abort: { code, index: a.index, detail: typeof a.detail === 'string' ? a.detail.slice(0, 300) : '', at: a.at } };
}

/** Ask the server why the guard last stopped the robot. 404 is `off` (the guard is off, or the server does not have the route). */
export async function readGuardAbort(robotId: number, send: (url: string, init?: RequestInit) => Promise<Response> = (url, init) => authFetch(url, init)): Promise<GuardAbortReading> {
  try {
    const res = await send(apiUrl(`/api/robot/${encodeURIComponent(String(robotId))}/guard-abort`), { method: 'GET' });
    if (res.status === 404) return { state: 'off' };
    if (!res.ok) return { state: 'error' };
    return parseGuardAbort(await Promise.resolve().then(() => res.json()).catch(() => null));
  } catch {
    return { state: 'error' };
  }
}
