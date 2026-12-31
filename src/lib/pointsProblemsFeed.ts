// =============================================================================
// HYDRA-UMC STUDIO - the points files the server could not use: pointsProblemsFeed.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// GET /api/settings carries `pointsProblems` only while the file of some robot is damaged or cannot be read. A
// read without the field means every file is fine again (or an older server that does not report it).
// =============================================================================

export interface PointsProblem {
  controllerId: string;
  robotId: number;
  kind: 'damaged' | 'unreadable';
}

const NONE: PointsProblem[] = [];
let current: PointsProblem[] = NONE;
const listeners = new Set<() => void>();

function isProblem(value: unknown): value is PointsProblem {
  const p = value as Partial<PointsProblem> | null;
  return !!p && typeof p.controllerId === 'string' && typeof p.robotId === 'number' && (p.kind === 'damaged' || p.kind === 'unreadable');
}

/** Takes what one read of the settings says. */
export function publishPointsProblems(settings: unknown): void {
  const list = (settings as { pointsProblems?: unknown } | null | undefined)?.pointsProblems;
  const next = Array.isArray(list) ? list.filter(isProblem) : NONE;
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  listeners.forEach((listener) => listener());
}

export function pointsProblemsSnapshot(): PointsProblem[] {
  return current;
}

export function subscribePointsProblems(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
