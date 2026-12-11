// =============================================================================
// HYDRA-UMC STUDIO - src/lib/appUpdates.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The Android apps the server hands to the phones and, through them, to the watches (/api/admin/app-updates). An administrator uploads the signed APK; the server
// reads which of the two apps it is and its version, and refuses what no phone could install. Each phone offers the update and installs it only when asked.
import { asObject } from './panelApi';
import { ServerHttpError, serverClient } from './serverClient';
import { guardReasonOf } from './updateGuard';

/** Why the server did not take the file, each with its sentence (`apps.refused_<code>`). */
export const APP_REFUSALS = [
  'app_bad_file', 'app_other_package', 'app_signer_not_allowed', 'app_signer_changed', 'app_not_newer', 'app_too_large', 'app_low_disk', 'app_missing', 'app_failed',
  'busy', 'forbidden', 'network', 'refused',
] as const;
export const appRefusalKey = (code: string): string => `apps.refused_${(APP_REFUSALS as readonly string[]).includes(code) ? code : 'refused'}`;

export interface AppPackage { app: 'phone' | 'watch'; versionName: string; versionCode: number; size: number; sha256: string; source: 'upload' | 'bundle' }
export interface AppsStatus { maxBytes: number; signerPinned: boolean; apps: AppPackage[] }

export function parseAppsStatus(data: unknown): AppsStatus {
  const body = asObject(data);
  const apps = (Array.isArray(body.apps) ? body.apps : []).map(asObject)
    .filter((one) => one.app === 'phone' || one.app === 'watch')
    .map((one): AppPackage => ({
      app: one.app as AppPackage['app'], versionName: String(one.versionName ?? ''), versionCode: Number(one.versionCode) || 0, size: Number(one.size) || 0,
      sha256: String(one.sha256 ?? ''), source: one.source === 'bundle' ? 'bundle' : 'upload',
    }));
  return { maxBytes: typeof body.maxBytes === 'number' && body.maxBytes > 0 ? body.maxBytes : 0, signerPinned: body.signerPinned === true, apps };
}

export type AppsLoad = { kind: 'status'; status: AppsStatus } | { kind: 'off' } | { kind: 'forbidden' } | { kind: 'wait' };

/** What the server holds. `off`: it does not hand out apps (switched off, or an older server). */
export async function readApps(): Promise<AppsLoad> {
  try {
    const body = asObject(await serverClient.getAdminAppUpdates());
    return 'apps' in body ? { kind: 'status', status: parseAppsStatus(body) } : { kind: 'wait' };
  } catch (error) {
    if (!(error instanceof ServerHttpError)) return { kind: 'wait' };
    if (error.status === 404) return { kind: 'off' };
    return error.status === 401 || error.status === 403 ? { kind: 'forbidden' } : { kind: 'wait' };
  }
}

export type AppsResult = { ok: true; status: AppsStatus } | { ok: false; reason: string; guard: ReturnType<typeof guardReasonOf>; detail: string };

function refused(error: unknown): AppsResult {
  const no = (reason: string, detail = ''): AppsResult => ({ ok: false, reason, guard: null, detail });
  if (!(error instanceof ServerHttpError)) return no('network');
  const body = asObject(error.body);
  const guard = error.status === 403 ? guardReasonOf(error.body) : null;
  if (guard) return { ok: false, reason: guard, guard, detail: '' };
  const detail = typeof body.error === 'string' ? body.error.slice(0, 200) : '';
  if (typeof body.code === 'string') return no(body.code.toLowerCase(), detail);
  if (error.status === 401 || error.status === 403) return no('forbidden', detail);
  if (error.status === 409) return no('busy', detail);
  if (error.status === 413) return no('app_too_large', detail);
  return no('refused', detail);
}

/** Sends the APK. The client of the server takes bytes; a File is a Blob, which the browser sends without reading it into memory first. */
export async function uploadApp(file: Blob): Promise<AppsResult> {
  try {
    return { ok: true, status: parseAppsStatus(await serverClient.postAdminAppUpdatesUpload({ body: file as unknown as Uint8Array })) };
  } catch (error) {
    return refused(error);
  }
}

export async function removeApp(app: AppPackage['app']): Promise<AppsResult> {
  try {
    return { ok: true, status: parseAppsStatus(await serverClient.deleteAdminAppUpdatesByApp({ path: { app } })) };
  } catch (error) {
    return refused(error);
  }
}
