// =============================================================================
// HYDRA-UMC STUDIO - the motion request of version 2.0, as an administrator sets it: motionSettings.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The `motion` section of the safety file of the server: the master switch (off as shipped), the highest preset the machine allows (slow until the owner raises
// it), the default preset, the motion types it takes and the ceiling of the speed of the tool of each preset (the hard ceiling is 250 mm/s). This file turns the
// form of the administration screen into the `motion` part of PUT /api/admin/safety-limits, and says whether a save lowers the protection (turning it on,
// raising the highest preset, adding a type or raising a ceiling). Evidence: simulator: nothing here has moved a real robot, and the numbers are not measured.
// The server checks everything again; a value it does not understand refuses the whole section.
// =============================================================================
import { MOTION_PRESETS, MOTION_TCP_HARD_MM_S, MOTION_TYPES, type MotionPresetName, type MotionSettings, type MotionTypeName } from './safetyLimits';

/** The form as typed: the ceilings are text, so a half-typed number is not lost. */
export interface MotionForm {
  enabled: boolean;
  maxPreset: MotionPresetName;
  defaultPreset: MotionPresetName;
  allowedTypes: MotionTypeName[];
  tcpSpeedMmS: Record<MotionPresetName, string>;
}

export function motionFormFromSettings(settings: MotionSettings): MotionForm {
  return {
    enabled: settings.enabled,
    maxPreset: settings.maxPreset,
    defaultPreset: settings.defaultPreset,
    allowedTypes: [...settings.allowedTypes],
    tcpSpeedMmS: { slow: String(settings.tcpSpeedMmS.slow), medium: String(settings.tcpSpeedMmS.medium), fast: String(settings.tcpSpeedMmS.fast) },
  };
}

export type MotionProblem = 'number' | 'range' | 'order' | 'default_above_max';
export interface MotionResult { ok: boolean; patch?: Record<string, unknown>; problem?: MotionProblem; field?: string }

const rank = (name: MotionPresetName): number => MOTION_PRESETS.indexOf(name);

/** The `motion` part of the body of PUT /api/admin/safety-limits. A ceiling is a number above 0 and at most 250; a faster preset never has a lower ceiling than a slower one. */
export function buildMotionPatch(form: MotionForm): MotionResult {
  const fail = (problem: MotionProblem, field: string): MotionResult => ({ ok: false, problem, field });
  const tcp = {} as Record<MotionPresetName, number>;
  for (const name of MOTION_PRESETS) {
    const text = form.tcpSpeedMmS[name].trim();
    const value = Number(text);
    if (text === '' || !Number.isFinite(value)) return fail('number', name);
    if (value <= 0 || value > MOTION_TCP_HARD_MM_S) return fail('range', name);
    tcp[name] = value;
  }
  if (tcp.slow > tcp.medium || tcp.medium > tcp.fast) return fail('order', 'tcp');
  if (rank(form.defaultPreset) > rank(form.maxPreset)) return fail('default_above_max', 'defaultPreset');
  return {
    ok: true,
    patch: {
      enabled: form.enabled,
      maxPreset: form.maxPreset,
      defaultPreset: form.defaultPreset,
      allowedTypes: MOTION_TYPES.filter((type) => form.allowedTypes.includes(type)),
      presets: {
        slow: { tcp_speed_limit_mm_s: tcp.slow },
        medium: { tcp_speed_limit_mm_s: tcp.medium },
        fast: { tcp_speed_limit_mm_s: tcp.fast },
      },
    },
  };
}

/** Whether saving `after` instead of `before` lowers the protection: turning the feature on, a higher maximum preset, one more type, or a higher ceiling. */
export function motionLowersProtection(before: MotionForm, after: MotionForm): boolean {
  if (!before.enabled && after.enabled) return true;
  if (rank(after.maxPreset) > rank(before.maxPreset)) return true;
  if (after.allowedTypes.some((type) => !before.allowedTypes.includes(type))) return true;
  return MOTION_PRESETS.some((name) => Number(after.tcpSpeedMmS[name]) > Number(before.tcpSpeedMmS[name]));
}
