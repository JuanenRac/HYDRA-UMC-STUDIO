// =============================================================================
// HYDRA-UMC STUDIO - lib/sceneOffset.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Where the 3D scene places the drawn arm of each model relative to the origin of its kinematics, in scene metres (x, up, depth). The formulas
// start at their own origin; the drawing adds the place of the base. tests/drawnArm.test.tsx renders every arm and holds these to it.
// =============================================================================
export const SCENE_OFFSETS: Readonly<Record<string, [number, number, number]>> = {
  'Parol6 (6-DOF)': [0.0637, 0.334, -0.0035],
  'Faze4 (6-DOF)': [-0.0756, 0.5813, -0.1697],
  'AR3 (6-DOF)': [0, 0.541, 0.0477],
  'AR4 (6-DOF)': [0, 0.177, 0.0477],
  'UR3 (6-DOF)': [0, 0.0666, 0],
  'UR5 (6-DOF)': [0, -0.0055, 0],
  'UR10 (6-DOF)': [0, 0.0116, 0],
  'UR3e (6-DOF)': [0, 0.6086, 0],
  'UR5e (6-DOF)': [0, 0.9797, 0],
  'UR10e (6-DOF)': [0, 1.3649, 0],
  'UR16e (6-DOF)': [0, 1.0191, 0],
  'UR20 (6-DOF)': [0, 1.827, 0],
  'xArm6 (6-DOF)': [0, 0.112, 0],
  'Lite 6 (6-DOF)': [0, 0.1536, 0],
  'e.DO (6-DOF)': [0, 0.9612, 0],
  'Gen3 Lite (6-DOF)': [0, 0.8732, 0],
  'M-710iC (6-DOF)': [0, 1.605, 0],
  'Gen2 (6-DOF)': [0, 0.0728, 0],
  'PiPER (6-DOF)': [0, 0.2132, 0],
  'Z1 (6-DOF)': [0, 0.1605, 0],
  'ViperX 300 (6-DOF)': [0, 0.427, 0],
  'WidowX 250 (6-DOF)': [0, 0.3606, 0],
  'SO-ARM100 (5-DOF)': [0, 0.1363, 0],
  'Koch v1.1 (5-DOF)': [0, 0.1673, 0],
};

export function sceneOffsetFor(model: string | undefined): [number, number, number] {
  return SCENE_OFFSETS[model ?? ''] ?? [0, 0, 0];
}
