// =============================================================================
// HYDRA-UMC STUDIO - jog safety: jogSafety.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// The inverse kinematics of each model (chainIk.ts) starts from the present posture and takes the solution that moves
// the joints least. As a second defence, pure so it can be tested without a robot, there is a ceiling on how far any
// joint may move in one jog step: a step that would move more is not sent. So is a step whose solution does not put
// the tool where it was asked.
// =============================================================================

/** How far the tool of a solved jog step may stay from the point asked for, in millimetres. */
export const JOG_REACH_TOLERANCE_MM = 1;

export type JointName = 'j1' | 'j2' | 'j3' | 'j4' | 'j5' | 'j6';
export const JOINT_NAMES: readonly JointName[] = ['j1', 'j2', 'j3', 'j4', 'j5', 'j6'];

/** The largest change of any one joint a single jog step may ask for, in degrees. */
export const MAX_JOG_JOINT_DELTA_DEG = 20;

export interface JogJump {
  joint: JointName;
  deltaDeg: number;
}

/** The joint that would move most from `from` to `to`, and by how much (absolute degrees). */
export function largestJointChange(
  from: Partial<Record<JointName, number>>,
  to: Partial<Record<JointName, number>>,
): JogJump {
  let worst: JogJump = { joint: 'j1', deltaDeg: 0 };
  for (const joint of JOINT_NAMES) {
    const delta = Math.abs((to[joint] ?? 0) - (from[joint] ?? 0));
    if (delta > worst.deltaDeg) worst = { joint, deltaDeg: delta };
  }
  return worst;
}

/** null when the step is acceptable; the offending joint and size when it moves any joint more than `maxDeg`. */
export function excessiveJogStep(
  from: Partial<Record<JointName, number>>,
  to: Partial<Record<JointName, number>>,
  maxDeg: number = MAX_JOG_JOINT_DELTA_DEG,
): JogJump | null {
  const worst = largestJointChange(from, to);
  return worst.deltaDeg > maxDeg ? worst : null;
}
