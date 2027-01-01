// =============================================================================
// HYDRA-UMC STUDIO - SO-ARM100-specific kinematics: soArm100Kinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Chain offsets copied verbatim from TheRobotStudio's own official
// Simulation/SO100/so100.urdf (github.com/TheRobotStudio/SO-ARM100,
// Apache-2.0 - see public/models/so100/ATTRIBUTION.txt).
//
// IMPORTANT: this robot only has 5 real arm joints (shoulder_pan,
// shoulder_lift, elbow_flex, wrist_flex, wrist_roll) - its 6th URDF
// joint is the gripper jaw, not a wrist orientation axis, so j6 is left
// unused here (see ATTRIBUTION.txt for why it isn't repurposed). Each
// joint's own axis is arbitrary (not always Z), so this uses the same
// quaternion-based approach as Faze4Arm.tsx/EdoArm.tsx, just with 5
// links in the chain instead of 6.
// =============================================================================

import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics, FREE_LIMITS } from './chainIk';
import { SOARM100_CHAIN, SOARM100_ROOT_QUAT } from '../components/3d/chains/SoArm100Chain';

const DEG = Math.PI / 180;

function jointMatrix(pos: [number, number, number], rpy: [number, number, number], axis: [number, number, number], angleDeg: number): Matrix4 {
  const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
  const reorient = new Quaternion().setFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  const axisVec = new Vector3(axis[0], axis[1], axis[2]).normalize();
  const spin = new Quaternion().setFromAxisAngle(axisVec, angleDeg * DEG);
  const q = reorient.multiply(spin);
  return t.multiply(new Matrix4().makeRotationFromQuaternion(q));
}

const ROOT_M = new Matrix4().makeRotationFromQuaternion(SOARM100_ROOT_QUAT);

function fkPosition(j1: number, j2: number, j3: number): Vector3 {
  let m = ROOT_M.clone();
  // Only 5 real joints - j4 (wrist_flex)/j5 (wrist_roll) held at 0 for the
  // position-only solve below, same reasoning as every other quat-family
  // robot's own fkPosition (position only depends on j1/j2/j3 here too).
  const joints = [j1, j2, j3, 0, 0];
  for (let i = 0; i < 5; i++) {
    const c = SOARM100_CHAIN[i];
    m = m.multiply(jointMatrix(c.pos, c.rpy, c.axis, joints[i]));
  }
  const out = new Vector3();
  out.setFromMatrixPosition(m);
  return out;
}

const Z_OFFSET_MM = (() => {
  const p = fkPosition(0, 0, 0);
  return p.y * 1000;
})();

export const SOARM100_HOME_POSE: KinematicsPoint = { j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0 };

const engine = createChainKinematics(fkPosition, Z_OFFSET_MM, FREE_LIMITS, SOARM100_HOME_POSE);

export const soArm100JointsToCartesian = engine.jointsToCartesian;
export const soArm100CartesianToJoints = engine.cartesianToJoints;
