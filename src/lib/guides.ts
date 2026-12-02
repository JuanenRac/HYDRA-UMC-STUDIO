// =============================================================================
// HYDRA-UMC STUDIO - src/lib/guides.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The step by step guides: for a task of the next steps (add a controller, set up a robot, assign a camera, turn on two-step sign-in) a short list of
// steps, each saying what to do and on which screen. A guide only tells and leads to a screen: nothing here changes the machine. The step the person
// reached is remembered in this browser only; nothing is sent to the server.
import type { NextStepId } from './nextSteps';

export const GUIDE_IDS = ['add_controller', 'set_up_robot', 'assign_camera', 'secure_account'] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

export interface GuideStep { /** The screen of the dashboard where the step is done. */ screen: string }
export interface Guide { id: GuideId; steps: readonly GuideStep[] }

/** The guides, in the order they are offered. The text of step `n` (from 1) is `guides.<id>.step_<n>`, its title `guides.<id>.title`. */
export const GUIDES: Record<GuideId, Guide> = {
  add_controller: { id: 'add_controller', steps: [{ screen: 'settings' }, { screen: 'settings' }, { screen: 'overview' }] },
  set_up_robot: { id: 'set_up_robot', steps: [{ screen: 'robot' }, { screen: 'robot' }, { screen: 'robot' }] },
  assign_camera: { id: 'assign_camera', steps: [{ screen: 'cameras' }, { screen: 'cameras' }, { screen: 'cameras' }] },
  secure_account: { id: 'secure_account', steps: [{ screen: 'settings' }, { screen: 'settings' }, { screen: 'settings' }] },
};

/** The guide that helps with a step of the next steps, if there is one. */
export const GUIDE_OF_STEP: Partial<Record<NextStepId, GuideId>> = {
  controller: 'add_controller', robot: 'set_up_robot', camera: 'assign_camera', second_factor: 'secure_account',
};

export const isGuideId = (value: string): value is GuideId => (GUIDE_IDS as readonly string[]).includes(value);

/** The step (counted from 0) a guide is at; a number outside the guide is brought back inside. */
export function clampStep(guide: Guide, index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), guide.steps.length - 1);
}

export const nextIndex = (guide: Guide, index: number): number => clampStep(guide, index + 1);
export const previousIndex = (guide: Guide, index: number): number => clampStep(guide, index - 1);
export const isLastStep = (guide: Guide, index: number): boolean => clampStep(guide, index) === guide.steps.length - 1;

// ---- where the person was -------------------------------------------------------------------------------------------------------------------

export type GuideProgress = Partial<Record<GuideId, number>>;
export const GUIDES_KEY = 'hydra_studio_guides';

/** Reads the stored text; anything damaged or unknown is left out. */
export function parseProgress(raw: string | null): GuideProgress {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    const out: GuideProgress = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (isGuideId(key) && typeof value === 'number' && Number.isFinite(value)) out[key] = clampStep(GUIDES[key], value);
    }
    return out;
  } catch {
    return {};
  }
}

export const withProgress = (map: GuideProgress, id: GuideId, index: number): GuideProgress => ({ ...map, [id]: clampStep(GUIDES[id], index) });

export function withoutProgress(map: GuideProgress, id: GuideId): GuideProgress {
  const rest: GuideProgress = { ...map };
  delete rest[id];
  return rest;
}

export function readProgress(): GuideProgress {
  try {
    return parseProgress(window.localStorage.getItem(GUIDES_KEY));
  } catch {
    return {};
  }
}

export function writeProgress(map: GuideProgress): void {
  try {
    window.localStorage.setItem(GUIDES_KEY, JSON.stringify(map));
  } catch {
    // a blocked storage only means the place is not remembered
  }
}
