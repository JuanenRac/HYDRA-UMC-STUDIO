// =============================================================================
// HYDRA-UMC STUDIO - src/lib/updateBundle.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Updating the device from one signed file, with no GitHub: the file is uploaded to the server (/api/admin/update-bundle/upload), the device checks its signature and
// says what would change, and nothing is installed until the second request (/install). The report has the shape of the one of the update from GitHub, with the
// changes of each program and whether it goes back to an older version.
import { asObject } from './panelApi';
import { parseFleetReport, type FleetRead, type FleetReport } from './fleetUpdate';
import { ServerHttpError, serverClient } from './serverClient';
import { guardReasonOf } from './updateGuard';

/** Why the device or the server did nothing, each with its sentence (`bundle.refused_<code>`). */
export const BUNDLE_REFUSALS = [
  'bundle_off', 'bundle_missing', 'bundle_bad_format', 'bundle_too_large', 'bundle_low_disk', 'bundle_unsigned', 'bundle_signature_invalid', 'bundle_content_mismatch',
  'downgrade_not_confirmed', 'nothing_to_install', 'plan_changed', 'plan_old', 'confirmation_needed', 'totp_not_set_up', 'totp_locked', 'totp_required', 'totp_invalid',
  'busy', 'helper_failed', 'password_required', 'password_wrong', 'forbidden', 'network', 'refused',
] as const;
export type BundleRefusal = (typeof BUNDLE_REFUSALS)[number];
export const bundleRefusalKey = (code: string): string => `bundle.refused_${(BUNDLE_REFUSALS as readonly string[]).includes(code) ? code : 'refused'}`;

export interface BundleStatus { maxBytes: number; busy: boolean; report: FleetReport | null }

export function parseBundleStatus(data: unknown): BundleStatus {
  const body = asObject(data);
  return { maxBytes: typeof body.maxBytes === 'number' && body.maxBytes > 0 ? body.maxBytes : 0, busy: body.busy === true, report: parseFleetReport(body.report) };
}

export type BundleLoad = { kind: 'status'; status: BundleStatus } | { kind: 'off' } | { kind: 'forbidden' } | { kind: 'wait' };

/** The last look or installation of an uploaded file. `off`: the server has the upload switched off (or is older); `wait`: it does not answer right now. */
export async function readBundle(): Promise<BundleLoad> {
  try {
    const body = asObject(await serverClient.getAdminUpdateBundle());
    return 'report' in body ? { kind: 'status', status: parseBundleStatus(body) } : { kind: 'wait' };
  } catch (error) {
    if (!(error instanceof ServerHttpError)) return { kind: 'wait' };
    if (error.status === 404) return { kind: 'off' };
    return error.status === 401 || error.status === 403 ? { kind: 'forbidden' } : { kind: 'wait' };
  }
}

/** The same read in the shape the follower of a run takes (src/lib/fleetUpdate.ts `followFleet`). */
export async function followBundle(): Promise<FleetRead> {
  const seen = await readBundle();
  if (seen.kind === 'status') {
    const { busy, report } = seen.status;
    // right after the start the file still says "planned" until the helper of the device writes: while the server is busy with it, that is a run that is starting
    const starting = busy && report?.state === 'planned' && !report.error;
    return { kind: 'status', status: { applyEnabled: true, busy, report: starting ? { ...report, state: 'running' } : report } };
  }
  return seen.kind === 'forbidden' ? { kind: 'stop' } : { kind: 'wait' };
}

export type UploadResult = { ok: true; status: BundleStatus } | { ok: false; reason: string; detail: string };

function refusalOf(error: unknown): { reason: string; detail: string } {
  if (!(error instanceof ServerHttpError)) return { reason: 'network', detail: '' };
  const body = asObject(error.body);
  const detail = String(asObject(asObject(body.report).bundle).detail ?? '').slice(0, 200);
  if (typeof body.code === 'string') return { reason: body.code.toLowerCase(), detail };
  if (error.status === 401 || error.status === 403) return { reason: 'forbidden', detail };
  if (error.status === 409) return { reason: 'busy', detail };
  if (error.status === 413) return { reason: 'bundle_too_large', detail };
  return { reason: 'refused', detail };
}

/** Sends the file. The client of the server takes bytes; a File is a Blob, which the transport hands to the browser without reading it into memory first. */
export async function uploadBundle(file: Blob): Promise<UploadResult> {
  try {
    return { ok: true, status: parseBundleStatus(await serverClient.postAdminUpdateBundleUpload({ body: file as unknown as Uint8Array })) };
  } catch (error) {
    return { ok: false, ...refusalOf(error) };
  }
}

export interface InstallRequest { planId: string; code?: string; password?: string }
export type InstallResult = { ok: true; status: BundleStatus } | { ok: false; reason: string; detail: string };

export async function installBundle(request: InstallRequest): Promise<InstallResult> {
  const body = { confirm: true as const, planId: request.planId, ...(request.code ? { code: request.code } : {}), ...(request.password ? { password: request.password } : {}) };
  try {
    return { ok: true, status: parseBundleStatus(await serverClient.postAdminUpdateBundleInstall({ body })) };
  } catch (error) {
    // the proof of a recent sign-in is told apart: the dialog then shows its fields
    const guard = error instanceof ServerHttpError && error.status === 403 ? guardReasonOf(error.body) : null;
    if (guard) return { ok: false, reason: guard, detail: '' };
    return { ok: false, ...refusalOf(error) };
  }
}

export const megabytes = (bytes: number): number => Math.floor(bytes / (1024 * 1024));
