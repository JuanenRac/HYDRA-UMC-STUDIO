// =============================================================================
// HYDRA-UMC STUDIO - src/lib/manifestFlash.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The switch of the server that lets a firmware flash be vouched for by a signed update manifest (the `updateManifest` block of GET/PUT /api/admin/server-config).
// It is OFF by default. Turning it on carries `confirm: true` (the server answers 400 without it) and the answer says `manifest_flash_on` among its warnings; turning
// it off needs nothing. When the environment of the SERVER fixes it (source `env`) it is locked and any change is answered 409. The list of trusted keys is only
// reported as configured or not (it is never shown or changed from here). An answer without the block is a SERVER that predates it.
import { asObject } from './panelApi';
import { ServerHttpError, serverClient, settle } from './serverClient';
import { guardReasonOf } from './updateGuard';

export type ManifestFlashSource = 'env' | 'config' | 'default';

export interface ManifestFlashState {
  enabled: boolean;
  source: ManifestFlashSource;
  /** True when the SERVER has a list of trusted keys configured (without it a flash with a manifest is refused). */
  keysConfigured: boolean;
  /** True when the environment of the SERVER fixes the switch: it cannot be changed from here. */
  locked: boolean;
}

const isSource = (value: unknown): value is ManifestFlashSource => value === 'env' || value === 'config' || value === 'default';

/** The `updateManifest` block of the answer of GET /api/admin/server-config; null when it does not have the shape. */
export function parseManifestFlash(data: unknown): ManifestFlashState | null {
  const block = asObject(asObject(data).updateManifest);
  const flag = asObject(block.flashEnabled);
  if (typeof flag.value !== 'boolean' || !isSource(flag.source)) return null;
  return { enabled: flag.value, source: flag.source, keysConfigured: asObject(block.trustedKeysFile).configured === true, locked: flag.source === 'env' };
}

/** Only turning it on needs the confirmation of the person (and the server asks for `confirm: true`). */
export const manifestFlashNeedsConfirmation = (wanted: boolean, current: ManifestFlashState): boolean => wanted && !current.enabled;

/** The body of the PUT: `confirm: true` exactly when turning it on. */
export const manifestFlashBody = (wanted: boolean): { updateManifest: { flashEnabled: boolean; confirm?: true } } =>
  ({ updateManifest: { flashEnabled: wanted, ...(wanted ? { confirm: true as const } : {}) } });

export type ManifestFlashRead = { ok: true; state: ManifestFlashState } | { ok: false; reason: 'unsupported' | 'forbidden' | 'network' };
export type ManifestFlashSave = { ok: true; warnings: string[] } | { ok: false; reason: 'forbidden' | 'locked' | 'refused' | 'network' | NonNullable<ReturnType<typeof guardReasonOf>> };

export async function readManifestFlash(): Promise<ManifestFlashRead> {
  try {
    const { status, data } = await settle(() => serverClient.getAdminServerConfig());
    if (status === 401 || status === 403) return { ok: false, reason: 'forbidden' };
    if (status !== 200) return { ok: false, reason: 'unsupported' };
    const state = parseManifestFlash(data);
    return state ? { ok: true, state } : { ok: false, reason: 'unsupported' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export async function saveManifestFlash(wanted: boolean): Promise<ManifestFlashSave> {
  try {
    const body = manifestFlashBody(wanted) as unknown as NonNullable<Parameters<typeof serverClient.putAdminServerConfig>[0]>['body'];
    const answer = asObject(await serverClient.putAdminServerConfig({ body }));
    const warnings = Array.isArray(answer.warnings) ? answer.warnings.filter((item): item is string => typeof item === 'string') : [];
    return { ok: true, warnings };
  } catch (error) {
    if (!(error instanceof ServerHttpError)) return { ok: false, reason: 'network' };
    const guard = error.status === 403 ? guardReasonOf(error.body) : null;
    if (guard) return { ok: false, reason: guard };
    if (error.status === 401 || error.status === 403) return { ok: false, reason: 'forbidden' };
    if (error.status === 409) return { ok: false, reason: 'locked' };
    return { ok: false, reason: 'refused' };
  }
}
