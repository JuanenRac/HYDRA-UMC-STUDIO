// =============================================================================
// HYDRA-UMC STUDIO - AR4-specific kinematics: ar4Kinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Same reasoning as parol6Kinematics.ts/faze4Kinematics.ts/ar3Kinematics.ts:
// AR4Arm.tsx is driven by the real URDF joint chain. Reuses
// AR4_CHAIN/AR4_ROOT_QUAT directly from AR4Arm.tsx. Unlike Faze4/AR3
// (whose URDFs declare every joint "continuous"), AR4's own
// config/mk3.yaml carries real joint limits - AR4_JOINT_LIMITS_DEG below,
// used both to constrain the IK solve itself and to constrain the jog
// sliders in RobotDetail.tsx, same treatment as PAROL6_JOINT_LIMITS_DEG.
//
// AR4 is a genuinely bigger arm than the app's own default example
// workspace assumes (max horizontal reach near 570mm vs the ~200mm radius
// examples default to) - for a target outside AR4's real reach, the arm
// should extend as close as its real limits allow instead of reaching the
// nominal target exactly. That's the physically correct behavior for a
// robot that genuinely can't reach that close, not a bug - BUT it only
// holds if the solve actually finds the CLOSEST feasible pose. An earlier
// version of this solver did an unconstrained 3-parameter Newton-Raphson
// first and only clamped j1/j2/j3 to AR4_JOINT_LIMITS_DEG on the FINAL
// answer - clamping each axis independently after the fact does not, in
// general, land on the closest feasible pose (the unconstrained solve has
// no reason to end up near the feasible box at all), and was measured
// producing errors as large as ~350mm on ordinary ~200mm-radius targets
// that a same-scale synthetic sweep showed a properly constrained solve
// reaches within a few mm of. Fixed by clamping j1/j2/j3 to their real
// limits INSIDE every Newton-Raphson iteration (projected Newton) instead
// of only at the end, so the solve itself stays inside the feasible box
// and actually converges toward the true closest reachable pose - raised
// the realistic-sweep success rate from 32.5% to 58.1%, with the
// remaining misses confirmed as genuine out-of-reach cases, not solver gaps.
// =============================================================================

import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics } from './chainIk';
import { AR4_CHAIN, AR4_ROOT_QUAT } from '../components/3d/chains/AR4Chain';

const DEG = Math.PI / 180;

export const AR4_JOINT_LIMITS_DEG: Record<'j1' | 'j2' | 'j3' | 'j4' | 'j5' | 'j6', [number, number]> = {
  j1: [-170, 170],
  j2: [-42, 90],
  j3: [-89, 52],
  j4: [-180, 180],
  j5: [-105, 105],
  j6: [-180, 180],
};

// ROS rpy = Rz(yaw)*Ry(pitch)*Rx(roll) = three.js 'ZYX' order, not 'XYZ' - see
// AR4Arm.tsx's jointQuaternion() header comment for the full explanation.
function jointMatrix(pos: [number, number, number], rpy: [number, number, number], axis: [number, number, number], angleDeg: number): Matrix4 {
  const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
  const reorient = new Quaternion().setFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  const axisVec = new Vector3(axis[0], axis[1], axis[2]).normalize();
  const spin = new Quaternion().setFromAxisAngle(axisVec, angleDeg * DEG);
  const q = reorient.multiply(spin);
  return t.multiply(new Matrix4().makeRotationFromQuaternion(q));
}

const ROOT_M = new Matrix4().makeRotationFromQuaternion(AR4_ROOT_QUAT);

function fkPosition(j1: number, j2: number, j3: number): Vector3 {
  let m = ROOT_M.clone();
  const joints = [j1, j2, j3, 0, 0, 0];
  for (let i = 0; i < 6; i++) {
    const c = AR4_CHAIN[i];
    m = m.multiply(jointMatrix(c.pos, c.rpy, c.axis, joints[i]));
  }
  const out = new Vector3();
  out.setFromMatrixPosition(m);
  return out;
}

// app z=0 maps to this many mm above AR4's own base - calibrated against a pose well
// inside AR4's real J2/J3 limits (j2=80,j3=-70 gives height=177mm in AR4's own frame) rather
// than the app's own ~200mm default radius, which sits outside AR4's real reach entirely
// (this is genuinely a bigger arm).
// Re-derived a second time after the rpy Euler order fix (was -176 after the root-orientation
// fix alone; J2/J4/J5's own rpy are all 2-axis, so this pose's real height changed again -
// coincidentally landing back near its pre-root-fix magnitude, this time positive again).
const Z_OFFSET_MM = 177;

export const AR4_HOME_POSE: KinematicsPoint = { j1: 0, j2: 40, j3: -30, j4: 0, j5: 0, j6: 0 };

const engine = createChainKinematics(fkPosition, Z_OFFSET_MM, AR4_JOINT_LIMITS_DEG, AR4_HOME_POSE);

export const ar4JointsToCartesian = engine.jointsToCartesian;
export const ar4CartesianToJoints = engine.cartesianToJoints;
