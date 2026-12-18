// =============================================================================
// HYDRA-UMC STUDIO - src/lib/motionRequest.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The client side of the motion request of version 2.0 (POST /api/robot/{id}/motion). OFF by default (the preference `motionV2`): a move goes out in this form only when
// the person turned it on here AND the server announces it (GET /api/motion/capability, motion_v2). Anything else is the version 1 command of always. Only the moves the
// request carries exactly are translated (the joint sliders, a plain jog, a jog of amount zero that only carries the joints, and the reset of the arm); a jog that moves an
// axis and carries the joints solved by this screen, and the moves of the XY table, keep using version 1, and STOP never goes through here. The server clips the request to the presets of the machine; nothing is clipped here.
import { useSyncExternalStore } from 'react';
import { asObject } from './panelApi';
import { currentServerOrigin } from './listenOnlyGuard';
import { serverClient, settle } from './serverClient';
import { getStudioPrefs, type StudioPrefs } from './studioPrefs';

export type MotionAnnounce = 'unknown' | 'yes' | 'no';

const announced = new Map<string, MotionAnnounce>();
const listeners = new Set<() => void>();
const keyOf = (): string => currentServerOrigin() ?? '';

/** What the server of this window last answered about version 2.0 requests. */
export const motionAnnounced = (): MotionAnnounce => announced.get(keyOf()) ?? 'unknown';

export function setMotionAnnounced(value: MotionAnnounce): void {
  announced.set(keyOf(), value);
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useMotionAnnounced(): MotionAnnounce {
  return useSyncExternalStore(subscribe, motionAnnounced, motionAnnounced);
}

/** Asks the server. A server that does not have the route, or cannot be reached, counts as not announcing it. */
export async function refreshMotionCapability(): Promise<MotionAnnounce> {
  let value: MotionAnnounce = 'no';
  try {
    const { status, data } = await settle(() => serverClient.getMotionCapability());
    if (status === 200 && asObject(data).motion_v2 === true) value = 'yes';
  } catch {
    value = 'no';
  }
  setMotionAnnounced(value);
  return value;
}

export interface MotionRequestBody {
  schema_version: '2.0';
  motion_type: 'joint' | 'jog' | 'home';
  target: Record<string, unknown>;
  preset: StudioPrefs['motionPreset'];
}

const JOINTS = ['j1', 'j2', 'j3', 'j4', 'j5', 'j6'] as const;
const AXES = new Set(['x', 'y', 'z', 'a', 'b', 'c']);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const only = (object: Record<string, unknown>, allowed: readonly string[]): boolean => Object.keys(object).every((key) => object[key] === undefined || allowed.includes(key));

/** The version 2.0 request that says exactly what a version 1 command says; null when it cannot say it. */
export function motionRequestFor(command: string, params: Record<string, unknown> | undefined, preset: StudioPrefs['motionPreset']): MotionRequestBody | null {
  const given = params ?? {};
  const request = (motion_type: MotionRequestBody['motion_type'], target: Record<string, unknown>): MotionRequestBody => ({ schema_version: '2.0', motion_type, target, preset });
  const jointMove = (value: unknown): MotionRequestBody | null => {
    const joints = asObject(value);
    if (!only(joints, JOINTS) || !JOINTS.every((name) => finite(joints[name]))) return null;
    return request('joint', { joints: Object.fromEntries(JOINTS.map((name) => [name, joints[name]])) });
  };
  if (command === 'joints') return only(given, ['joints']) ? jointMove(given.joints) : null;
  if (command === 'jog') {
    // A jog of amount zero with all the joints only moves the joints: the server does the same with a joint move.
    if (given.joints !== undefined) {
      const still = given.amount === 0 && given.absolute !== true && (given.target === undefined || given.target === 'robot');
      return still && only(given, ['axis', 'amount', 'absolute', 'target', 'joints']) ? jointMove(given.joints) : null;
    }
    const { axis, amount, absolute, target } = given;
    if (!only(given, ['axis', 'amount', 'absolute', 'target']) || (target !== undefined && target !== 'robot')) return null;
    if (typeof axis !== 'string' || !AXES.has(axis) || !finite(amount)) return null;
    return request('jog', { axis, amount, ...(absolute === true ? { absolute: true } : {}) });
  }
  // The joints this screen sends with a reset are only its optimistic picture: the server takes the home pose of the model itself.
  if (command === 'reset' && only(given, ['target', 'joints']) && given.target === 'robot') return request('home', {});
  return null;
}

/** The request to send for a command, or null to send the version 1 command. */
export function activeMotionRequest(command: string, params?: Record<string, unknown>): MotionRequestBody | null {
  const prefs = getStudioPrefs();
  if (!prefs.motionV2 || motionAnnounced() !== 'yes') return null;
  return motionRequestFor(command, params, prefs.motionPreset);
}
