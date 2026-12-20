// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from 'vitest';
import { FALLBACK_LIMITS, FALLBACK_STATE, parseSafetyLimits } from '../src/lib/safetyLimits';
import { buildMotionPatch, motionFormFromSettings, motionLowersProtection } from '../src/lib/motionSettings';
import { changedOnly } from '../src/lib/safetyLimits';

const base = motionFormFromSettings(FALLBACK_LIMITS.motion);

describe('the motion request of version 2.0 as read from the server', () => {
  it('is off as shipped, with the slowest preset and the four types of the first version', () => {
    expect(FALLBACK_STATE.limits.motion).toEqual({
      enabled: false, maxPreset: 'slow', defaultPreset: 'slow', allowedTypes: ['joint', 'jog', 'home', 'stop_ramp'], tcpSpeedMmS: { slow: 50, medium: 150, fast: 250 },
    });
    expect(parseSafetyLimits(null).limits.motion.enabled).toBe(false);
    expect(parseSafetyLimits({ limits: { motion: 'nonsense' } }).limits.motion.enabled).toBe(false);
  });

  it('reads the section of the server and takes anything it does not understand as off or as the default', () => {
    const state = parseSafetyLimits({
      limits: { motion: { enabled: true, maxPreset: 'medium', defaultPreset: 'turbo', allowedTypes: ['jog', 'linear', 'jog'], presets: { slow: { tcp_speed_limit_mm_s: 40 }, fast: { tcp_speed_limit_mm_s: 999 } } } },
    });
    expect(state.limits.motion).toEqual({ enabled: true, maxPreset: 'medium', defaultPreset: 'slow', allowedTypes: ['jog'], tcpSpeedMmS: { slow: 40, medium: 150, fast: 250 } });
    expect(parseSafetyLimits({ limits: { motion: { enabled: 'yes' } } }).limits.motion.enabled).toBe(false);
  });
});

describe('the form of the motion request', () => {
  it('builds the section of the body of PUT /api/admin/safety-limits', () => {
    const built = buildMotionPatch({ ...base, enabled: true, maxPreset: 'medium', tcpSpeedMmS: { slow: '40', medium: '120', fast: '200' } });
    expect(built.ok).toBe(true);
    expect(built.patch).toEqual({
      enabled: true, maxPreset: 'medium', defaultPreset: 'slow', allowedTypes: ['joint', 'jog', 'home', 'stop_ramp'],
      presets: { slow: { tcp_speed_limit_mm_s: 40 }, medium: { tcp_speed_limit_mm_s: 120 }, fast: { tcp_speed_limit_mm_s: 200 } },
    });
  });

  it('refuses a ceiling that is not a number, is zero or negative, or is above the hard ceiling of 250 mm/s', () => {
    for (const bad of ['', 'fast', '0', '-5', '250.5', '1000', 'NaN', 'Infinity']) {
      expect(buildMotionPatch({ ...base, tcpSpeedMmS: { ...base.tcpSpeedMmS, slow: bad } }).ok, bad).toBe(false);
    }
    expect(buildMotionPatch({ ...base, tcpSpeedMmS: { ...base.tcpSpeedMmS, fast: '250' } }).ok).toBe(true);
    expect(buildMotionPatch({ ...base, tcpSpeedMmS: { ...base.tcpSpeedMmS, slow: '0' } })).toMatchObject({ problem: 'range', field: 'slow' });
    expect(buildMotionPatch({ ...base, tcpSpeedMmS: { ...base.tcpSpeedMmS, slow: 'x' } })).toMatchObject({ problem: 'number', field: 'slow' });
  });

  it('refuses a faster preset with a lower ceiling and a default above the highest preset allowed', () => {
    expect(buildMotionPatch({ ...base, tcpSpeedMmS: { slow: '200', medium: '150', fast: '250' } })).toMatchObject({ ok: false, problem: 'order' });
    expect(buildMotionPatch({ ...base, defaultPreset: 'fast' })).toMatchObject({ ok: false, problem: 'default_above_max' });
    expect(buildMotionPatch({ ...base, defaultPreset: 'medium', maxPreset: 'medium' }).ok).toBe(true);
  });

  it('sends only what changed', () => {
    const before = buildMotionPatch(base).patch ?? {};
    const after = buildMotionPatch({ ...base, tcpSpeedMmS: { ...base.tcpSpeedMmS, slow: '40' } }).patch ?? {};
    expect(changedOnly(before, after)).toEqual({ presets: { slow: { tcp_speed_limit_mm_s: 40 } } });
    expect(changedOnly(before, before)).toEqual({});
  });

  it('asks for confirmation when a save lowers the protection and not when it raises it', () => {
    expect(motionLowersProtection(base, { ...base, enabled: true })).toBe(true);
    expect(motionLowersProtection(base, { ...base, maxPreset: 'medium' })).toBe(true);
    expect(motionLowersProtection({ ...base, allowedTypes: ['jog'] }, { ...base, allowedTypes: ['jog', 'home'] })).toBe(true);
    expect(motionLowersProtection(base, { ...base, tcpSpeedMmS: { ...base.tcpSpeedMmS, slow: '60' } })).toBe(true);
    const on = { ...base, enabled: true, maxPreset: 'medium' as const };
    expect(motionLowersProtection(on, { ...on, enabled: false })).toBe(false);
    expect(motionLowersProtection(on, { ...on, maxPreset: 'slow' })).toBe(false);
    expect(motionLowersProtection(on, { ...on, allowedTypes: ['jog'] })).toBe(false);
    expect(motionLowersProtection(on, { ...on, tcpSpeedMmS: { ...on.tcpSpeedMmS, slow: '30' } })).toBe(false);
  });
});
