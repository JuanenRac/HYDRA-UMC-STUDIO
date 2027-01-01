// =============================================================================
// HYDRA-UMC STUDIO - lib/sceneOffset.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Where the 3D scene places the drawn arm of each model relative to the origin of its kinematics, in scene metres (x, up, depth). The formulas
// start at their own origin; the drawing adds the place of the base. tests/drawnArm.test.tsx renders every arm and holds these to it.
// =============================================================================
export const SCENE_OFFSETS: Readonly<Record<string, [number, number, number]>> = {};

export function sceneOffsetFor(model: string | undefined): [number, number, number] {
  return SCENE_OFFSETS[model ?? ''] ?? [0, 0, 0];
}
