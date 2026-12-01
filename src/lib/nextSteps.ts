// =============================================================================
// HYDRA-UMC STUDIO - src/lib/nextSteps.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The "next steps" of the start screen: what is done and what is still to do in this installation, and what asks for attention now. It uses only
// what the server and the fleet already report (the server's own information, the second factor of the account, the cameras, the robots that do not answer
// and the newer release of STUDIO). What cannot be read is `unknown` and is shown with a question mark: it is never counted as done and never as pending.
// A step can be hidden "for later" (comes back after a day) or as "does not apply" (stays hidden) in this browser only; nothing is sent to the server.
import { installSteps } from './installationView';
import type { StepState } from './installationView';
import type { ServerInfo } from './updatesView';

export const NEXT_STEP_IDS = ['server', 'controller', 'robot', 'second_factor', 'camera', 'phone', 'backup'] as const;
export type NextStepId = (typeof NEXT_STEP_IDS)[number];

/** Where each step is done: the key of a screen of the dashboard. */
export const STEP_SCREEN: Record<NextStepId, string> = {
  server: 'adminServer', controller: 'settings', robot: 'robot', second_factor: 'settings', camera: 'cameras', phone: 'settings', backup: 'adminServer',
};

export interface NextStep { id: NextStepId; state: StepState; count?: number; screen: string }

export const ATTENTION_IDS = ['server_down', 'robots_offline', 'studio_update'] as const;
export type AttentionId = (typeof ATTENTION_IDS)[number];
export interface AttentionItem { id: AttentionId; screen: string; count?: number; version?: string }

export interface NextStepsInput {
  /** The information of the server; null when it could not be read. */
  info: ServerInfo | null;
  /** Whether the account has the second factor on; null when it could not be read. */
  secondFactorOn: boolean | null;
  /** The cameras of the fleet that are assigned to a robot; null when the list is not known. */
  cameraCount: number | null;
  /** The robots that are set up and do not answer; null when the list is not known. */
  robotsOffline: number | null;
  /** The newer release of STUDIO that the server reports, if any. */
  studioLatest: string | null;
}

export function evaluateSteps(input: NextStepsInput): NextStep[] {
  const base = installSteps(input.info, input.secondFactorOn);
  const byId = new Map(base.map((step) => [step.id, step] as const));
  const cameraState: StepState = input.cameraCount === null ? 'unknown' : input.cameraCount > 0 ? 'done' : 'todo';
  return NEXT_STEP_IDS.map((id): NextStep => {
    const known = byId.get(id as 'server' | 'controller' | 'robot' | 'second_factor');
    if (known) return { id, state: known.state, ...(known.count !== undefined ? { count: known.count } : {}), screen: STEP_SCREEN[id] };
    if (id === 'camera') return { id, state: cameraState, ...(input.cameraCount !== null ? { count: input.cameraCount } : {}), screen: STEP_SCREEN[id] };
    // the server reports nothing about a paired phone or a copy of the settings yet
    return { id, state: 'unknown', screen: STEP_SCREEN[id] };
  });
}

/** What asks for attention now, most urgent first. */
export function evaluateAttention(input: NextStepsInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (input.info === null) items.push({ id: 'server_down', screen: 'adminServer' });
  if (input.robotsOffline !== null && input.robotsOffline > 0) items.push({ id: 'robots_offline', screen: 'robot', count: input.robotsOffline });
  if (input.studioLatest) items.push({ id: 'studio_update', screen: 'settings', version: input.studioLatest });
  return items;
}

// ---- what the person hid -----------------------------------------------------------------------------------------------------------------

export type Hidden = 'later' | 'na';
export type HiddenMap = Partial<Record<NextStepId, { kind: Hidden; at: number }>>;
export const NEXT_STEPS_KEY = 'hydra_studio_next_steps';
/** A step hidden "for later" comes back after this long. */
export const LATER_MS = 24 * 60 * 60 * 1000;

const isStepId = (value: string): value is NextStepId => (NEXT_STEP_IDS as readonly string[]).includes(value);

/** Reads the stored text; anything damaged is an empty map. */
export function parseHidden(raw: string | null): HiddenMap {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    const out: HiddenMap = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (!isStepId(key) || !value || typeof value !== 'object') continue;
      const { kind, at } = value as { kind?: unknown; at?: unknown };
      if ((kind === 'later' || kind === 'na') && typeof at === 'number' && Number.isFinite(at)) out[key] = { kind, at };
    }
    return out;
  } catch {
    return {};
  }
}

export function hide(map: HiddenMap, id: NextStepId, kind: Hidden, now: number): HiddenMap {
  return { ...map, [id]: { kind, at: now } };
}

export function restore(map: HiddenMap, id: NextStepId): HiddenMap {
  const rest: HiddenMap = { ...map };
  delete rest[id];
  return rest;
}

/** Whether a step is hidden now: "does not apply" always, "later" for a day. */
export function isHidden(map: HiddenMap, id: NextStepId, now: number): boolean {
  const entry = map[id];
  if (!entry) return false;
  return entry.kind === 'na' || now - entry.at < LATER_MS;
}

/** The steps still to do and not hidden: the number on the button. Unknown ones are not counted. */
export function pendingSteps(steps: readonly NextStep[], map: HiddenMap, now: number): NextStep[] {
  return steps.filter((step) => step.state === 'todo' && !isHidden(map, step.id, now));
}

export function readHidden(): HiddenMap {
  try {
    return parseHidden(window.localStorage.getItem(NEXT_STEPS_KEY));
  } catch {
    return {};
  }
}

export function writeHidden(map: HiddenMap): void {
  try {
    window.localStorage.setItem(NEXT_STEPS_KEY, JSON.stringify(map));
  } catch {
    // a blocked storage only means the choice is not remembered
  }
}

/** The number on the button of the header: what is still to do plus what asks for attention. */
export function badgeCount(steps: readonly NextStep[], attention: readonly AttentionItem[], map: HiddenMap, now: number): number {
  return pendingSteps(steps, map, now).length + attention.length;
}
