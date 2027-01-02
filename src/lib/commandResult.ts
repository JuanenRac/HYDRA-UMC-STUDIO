// =============================================================================
// HYDRA-UMC STUDIO - what a robot command answered: commandResult.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// POST /api/robot/:id/command is not fire-and-forget: a failure that only rolled the optimistic change back would make a
// STOP that never reached the server look exactly like one that did. Every answer is turned into a typed
// result, and a failure into a code the interface can say out loud in the user's language.
// =============================================================================

import { revisionOf } from './revisions';

/** Why a command did not reach the robot, as a code the interface has a translated sentence for. */
export type CommandFailureCode =
  | 'session_expired' // 401: the access token ran out (a refresh is tried first)
  | 'session_renewed' // 401 on a movement: the session was renewed and the movement was not sent again
  | 'forbidden'       // 403: this account may not do that
  | 'not_found'       // 404: the server knows no such robot
  | 'claimed'         // 409: another operator holds the robot (a server that gives no reason)
  | 'claim_other_account'     // 409 other-account: another account holds the robot
  | 'claim_other_controller'  // 409 other-controller: this account holds it from another window or device
  | 'claim_controller_required' // 409 or 400 controller-id-required: the reservation names a controller and this request sent none
  | 'jog_not_armed'  // 403 jog-not-armed: the jog has to be armed first
  | 'global_stop_latched' // 423 global-stop-latched: a global stop is latched; an administrator releases it from the top bar
  | 'robot_disabled' // 423 robot-disabled: the robot is in safe mode; only STOP, disable and enable work on it
  | 'server_read_only' // 423 server-read-only: the whole server is in read-only mode; only STOP and the safe-mode disable go through
  | 'enable_not_allowed' // 403 enable-not-allowed: the server option that lets a client enable a robot is off
  | 'admin_required' // 403 admin-required: only an administrator may enable a robot
  | 'home_rejected'   // 400 home-pose-mismatch / 422 home-out-of-limits: the server refused to send the robot home and it did not move
  | 'stale_sequence'   // 409 stale-sequence: a newer numbered motion command already reached the robot (this one arrived out of order)
  | 'revision_changed' // 412 revision-mismatch: the robot changed since this window read it
  | 'rejected'        // any other 4xx: the server refused the command
  | 'server'          // 5xx
  | 'network';        // no answer at all

export interface CommandResult {
  ok: boolean;
  /** HTTP status; 0 when there was no answer. */
  status: number;
  code: CommandFailureCode | null;
  /** The server's own explanation, when it gave one (kept verbatim; it is shown next to the translated sentence). */
  detail: string | null;
  /** The stable `code` the server put next to its explanation (for example "other-controller"), when there was one. */
  serverCode: string | null;
  /** Non-blocking remarks the server attached to an accepted command (a speed outside its range, for example). */
  warnings: string[];
  /** The `field` each structured remark named ("jog" for a jog the server did not apply), present only when there is one. */
  warningFields?: string[];
  /** The revision of the robot after the answer (the server puts it in every answer of a command, a reservation or a release). */
  revision?: string | null;
}

/** The failure code for a status, refined by the stable `code` of the answer when the server gave one. */
export function failureCodeFor(status: number, serverCode: string | null): CommandFailureCode {
  if (serverCode === 'other-account') return 'claim_other_account';
  if (serverCode === 'other-controller') return 'claim_other_controller';
  if (serverCode === 'controller-id-required') return 'claim_controller_required';
  if (serverCode === 'jog-not-armed') return 'jog_not_armed';
  if (serverCode === 'server-read-only') return 'server_read_only';
  if (serverCode === 'global-stop-latched') return 'global_stop_latched';
  if (serverCode === 'robot-disabled' || status === 423) return 'robot_disabled';
  if (serverCode === 'enable-not-allowed') return 'enable_not_allowed';
  if (serverCode === 'admin-required') return 'admin_required';
  if (serverCode === 'stale-sequence') return 'stale_sequence';
  if (serverCode === 'home-pose-mismatch' || serverCode === 'home-out-of-limits') return 'home_rejected';
  if (serverCode === 'revision-mismatch' || status === 412) return 'revision_changed';
  return failureCodeForStatus(status);
}

export function failureCodeForStatus(status: number): CommandFailureCode {
  if (status === 0) return 'network';
  if (status === 401) return 'session_expired';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'claimed';
  if (status >= 500) return 'server';
  return 'rejected';
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 300) : null;
}

/** Reads the answer of a command: the status, and the `error` / `warnings` of a JSON body when there is one. */
export function interpretCommandResponse(status: number, ok: boolean, body: unknown): CommandResult {
  const object = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  // The server's warnings are strings or objects with a `message` ({robotId, field, requested, message}).
  const warnings = Array.isArray(object.warnings)
    ? object.warnings
      .map((w) => textOf(w && typeof w === 'object' ? (w as Record<string, unknown>).message : w))
      .filter((w): w is string => w !== null)
    : [];
  const fields = Array.isArray(object.warnings)
    ? object.warnings
      .map((w) => (w && typeof w === 'object' && typeof (w as Record<string, unknown>).field === 'string' ? ((w as Record<string, unknown>).field as string) : null))
      .filter((f): f is string => f !== null)
    : [];
  const revision = revisionOf(object);
  if (ok) return { ok: true, status, code: null, detail: null, serverCode: null, warnings, ...(revision !== null ? { revision } : {}), ...(fields.length > 0 ? { warningFields: fields } : {}) };
  const serverCode = textOf(object.code);
  return { ok: false, status, code: failureCodeFor(status, serverCode), detail: textOf(object.error), serverCode, warnings, ...(revision !== null ? { revision } : {}) };
}

export function networkFailure(detail?: string): CommandResult {
  return { ok: false, status: 0, code: 'network', detail: detail ? detail.slice(0, 300) : null, serverCode: null, warnings: [] };
}

/** A problem the interface keeps on screen until it is dismissed (or retried). */
export interface CommandIssue {
  id: number;
  /** Which sentence to show: a failure code, or one of the client-side codes. */
  code: CommandFailureCode | 'jog_jump' | 'jog_unreachable' | 'estop_failed' | 'warnings' | 'power_failed' | 'import_invalid' | 'load_failed' | 'work_save_failed' | 'work_exists' | 'sim_blocked' | 'play_already' | 'listen_only' | 'jog_limit' | 'temperature_limit' | 'jog_server_limit' | 'settings_admin_only' | 'model_unchecked';
  command: string;
  /** Robots the issue is about. */
  robotIds: number[];
  detail: string | null;
}

/** For a bulk command (the global stop): which robots failed, and the most telling code among them. */
export function summarizeBulk(results: { robotId: number; result: CommandResult }[]): { failed: number[]; code: CommandFailureCode | null; detail: string | null } {
  const failed = results.filter((r) => !r.result.ok);
  if (failed.length === 0) return { failed: [], code: null, detail: null };
  const order: CommandFailureCode[] = ['network', 'session_expired', 'session_renewed', 'forbidden', 'global_stop_latched', 'server_read_only', 'enable_not_allowed', 'admin_required', 'robot_disabled', 'jog_not_armed', 'revision_changed', 'stale_sequence', 'home_rejected', 'server', 'claim_other_account', 'claim_other_controller', 'claim_controller_required', 'claimed', 'not_found', 'rejected'];
  const present = new Set(failed.map((r) => r.result.code));
  const code = order.find((c) => present.has(c)) ?? 'rejected';
  const detail = failed.find((r) => r.result.code === code)?.result.detail ?? null;
  return { failed: failed.map((r) => r.robotId), code, detail };
}
