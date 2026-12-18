// =============================================================================
// HYDRA-UMC STUDIO - src/lib/maintenance.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Versions and maintenance of the programs installed on the machine, through the routes of the SERVER under /api/admin/maintenance: what each program has in use,
// the earlier release it keeps and what happened last (status), installing a package that is already in the packages folder of the server, going back to the
// earlier release, and cleaning up the old releases (prune). The server answers 404 while the routes are off, asks for a recent sign-in before it changes anything
// and wants `confirm: true`; this module reads the answers defensively and never assumes more than the contract of the route says.
import { asObject, asText } from './panelApi';
import { ServerHttpError, serverClient } from './serverClient';
import { guardReasonOf } from './updateGuard';

export const KEEP_MIN = 2;
export const KEEP_MAX = 50;
export const KEEP_DEFAULT = 5;
const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const PACKAGE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const HISTORY_SHOWN = 5;

/** A name of a program as the deploy tool keeps it (the same rule the server applies). */
export const validComponent = (value: unknown): value is string => typeof value === 'string' && NAME_PATTERN.test(value) && !value.includes('..');
/** The plain name of a package file in the packages folder of the server (no folder, no `..`). */
export const validPackage = (value: unknown): value is string => typeof value === 'string' && PACKAGE_PATTERN.test(value) && !value.includes('..');
/** The number of releases to keep, as a whole number from 2 to 50; the default for anything else. */
export const clampKeep = (value: unknown): number => {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(number) ? Math.min(KEEP_MAX, Math.max(KEEP_MIN, number)) : KEEP_DEFAULT;
};

export interface MaintenanceRelease { release: string | null; version: string | null; sha256: string | null; installedAt: string | null }
export interface MaintenanceEvent { event: string; version: string | null; at: string | null; reason: string | null }
export interface MaintenanceComponent { name: string; current: MaintenanceRelease | null; previous: MaintenanceRelease | null; history: MaintenanceEvent[] }

function parseRelease(value: unknown): MaintenanceRelease | null {
  const body = asObject(value);
  const release = { release: asText(body.release), version: asText(body.version), sha256: asText(body.sha256), installedAt: asText(body.installedAt) };
  return release.release === null && release.version === null ? null : release;
}

/** The programs out of the answer of GET /api/admin/maintenance/status (`result` is what the deploy tool printed: one entry per program). Entries that are not valid are left out. */
export function parseMaintenanceStatus(data: unknown): MaintenanceComponent[] {
  const result = asObject(asObject(data).result);
  return Object.entries(result)
    .filter(([name, state]) => validComponent(name) && state !== null && typeof state === 'object' && !Array.isArray(state))
    .map(([name, state]): MaintenanceComponent => {
      const body = asObject(state);
      const history = Array.isArray(body.history)
        ? body.history.map((entry) => asObject(entry)).filter((entry) => typeof entry.event === 'string')
          .map((entry): MaintenanceEvent => ({ event: String(entry.event), version: asText(entry.version), at: asText(entry.at), reason: asText(entry.reason) })).slice(-HISTORY_SHOWN)
        : [];
      return { name, current: parseRelease(body.current), previous: parseRelease(body.previous), history };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The last thing that happened to a program (null when it has no history). */
export const lastEvent = (component: MaintenanceComponent): MaintenanceEvent | null => component.history[component.history.length - 1] ?? null;

/** The translation key (part after `maint.event_`) of an event; anything the tool may add later reads as the general one. */
export const eventKey = (event: string): 'install' | 'rollback' | 'install_failed' | 'other' => {
  switch (event) {
    case 'install': return 'install';
    case 'rollback': return 'rollback';
    case 'install-failed': return 'install_failed';
    default: return 'other';
  }
};

export type MaintenanceRequest =
  | { action: 'install'; package: string; allowDowngrade: boolean }
  | { action: 'rollback'; component: string }
  | { action: 'prune'; component: string; keep: number };

export type MaintenanceReason =
  | 'disabled' | 'forbidden' | 'busy' | 'refused' | 'failed' | 'timed_out' | 'network' | 'invalid' | 'reauth' | 'second_factor' | 'second_factor_missing';
export type MaintenanceResult =
  | { ok: true; action: MaintenanceRequest['action']; result: unknown }
  | { ok: false; status: number; reason: MaintenanceReason; message: string };

/** The refusal of a route: `{ error }` for the ones before the tool ran, the outcome (`message`, `timedOut`) when the tool ran and failed. */
function refusalText(body: unknown): string {
  const data = asObject(body);
  return (asText(data.error) ?? asText(data.message) ?? '').slice(0, 500);
}

/** Runs one change on the server. The confirmation travels with it: Studio asks the person before it calls this. */
export async function runMaintenance(request: MaintenanceRequest): Promise<MaintenanceResult> {
  if ((request.action === 'install' && !validPackage(request.package)) || (request.action !== 'install' && !validComponent(request.component))) {
    return { ok: false, status: 0, reason: 'invalid', message: '' };
  }
  try {
    let answer: unknown;
    switch (request.action) {
      case 'install':
        answer = await serverClient.postAdminMaintenanceInstall({ body: { package: request.package, ...(request.allowDowngrade ? { allowDowngrade: true } : {}), confirm: true } });
        break;
      case 'rollback':
        answer = await serverClient.postAdminMaintenanceRollback({ body: { component: request.component, confirm: true } });
        break;
      default:
        answer = await serverClient.postAdminMaintenancePrune({ body: { component: request.component, keep: clampKeep(request.keep), confirm: true } });
    }
    return { ok: true, action: request.action, result: asObject(answer).result ?? null };
  } catch (error) {
    if (!(error instanceof ServerHttpError)) return { ok: false, status: 0, reason: 'network', message: '' };
    const { status } = error;
    const message = refusalText(error.body);
    // the routes answer 404 "Not found" while they are off; a 404 with another sentence is a package that is not there
    if (status === 404) return { ok: false, status, reason: message === '' || message === 'Not found' ? 'disabled' : 'refused', message: message === 'Not found' ? '' : message };
    const guard = status === 403 ? guardReasonOf(error.body) : null;
    if (guard) return { ok: false, status, reason: guard, message };
    if (status === 401 || status === 403) return { ok: false, status, reason: 'forbidden', message };
    if (status === 409) return { ok: false, status, reason: 'busy', message };
    if (status === 502) return { ok: false, status, reason: asObject(error.body).timedOut === true ? 'timed_out' : 'failed', message };
    return { ok: false, status, reason: 'refused', message };
  }
}
