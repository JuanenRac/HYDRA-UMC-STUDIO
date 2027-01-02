// =============================================================================
// HYDRA-UMC STUDIO - Moving an arm whose kinematics are unchecked: lib/modelConfirm.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The operator allows it once per robot and model in this window; nothing is stored, so a reload asks again.
import { kinematicsChecked } from './robotModels';

const allowed = new Set<string>();
const keyOf = (robotId: number, model: string): string => `${robotId}|${model}`;

/** The commands that move the arm itself. A STOP, a table move and a tool or valve switch are not among them. */
const ARM_COMMANDS: ReadonlySet<string> = new Set(['jog', 'joints', 'reset', 'play']);

export function allowUncheckedModel(robotId: number, model: string): void {
  allowed.add(keyOf(robotId, model));
}

export function resetAllowedModels(): void {
  allowed.clear();
}

/** The robots of this command whose arm may not be moved until the operator allows it. */
export function robotsToConfirm<T extends { id: number; model?: string }>(command: string, params: Record<string, unknown> | undefined, robots: readonly T[]): T[] {
  if (!ARM_COMMANDS.has(command) || params?.target === 'xytable') return [];
  return robots.filter((r) => !!r.model && !kinematicsChecked(r.model) && !allowed.has(keyOf(r.id, r.model)));
}
