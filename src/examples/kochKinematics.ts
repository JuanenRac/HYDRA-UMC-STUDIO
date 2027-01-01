// =============================================================================
// HYDRA-UMC STUDIO - Koch v1.1-specific kinematics: kochKinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Chain offsets copied verbatim from mujoco_menagerie's own
// low_cost_robot_arm/low_cost_robot_arm.xml MJCF (Apache-2.0 - see
// public/models/koch/ATTRIBUTION.txt). Covers BOTH "Koch v1.1" and
// "Low-Cost Robot Arm" - the same real open-hardware design.
//
// Only 5 real arm joints (not 6 - the source MJCF's own 6th joint is
// the gripper jaw, not a wrist orientation axis), same situation as
// SO-ARM100 (see soArm100Kinematics.ts's own header for the general
// approach this mirrors).
// =============================================================================

import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics, FREE_LIMITS } from './chainIk';
import { KOCH_CHAIN, KOCH_ROOT_QUAT } from '../components/3d/chains/KochChain';

const DEG = Math.PI / 180;

function jointMatrix(pos: [number, number, number], rpy: [number, number, number], axis: [number, number, number], angleDeg: number): Matrix4 {
  const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
  const reorient = new Quaternion().setFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  const axisVec = new Vector3(axis[0], axis[1], axis[2]).normalize();
  const spin = new Quaternion().setFromAxisAngle(axisVec, angleDeg * DEG);
  const q = reorient.multiply(spin);
  return t.multiply(new Matrix4().makeRotationFromQuaternion(q));
}

const ROOT_M = new Matrix4().makeRotationFromQuaternion(KOCH_ROOT_QUAT);

function fkPosition(j1: number, j2: number, j3: number): Vector3 {
  let m = ROOT_M.clone();
  // Only 5 real joints - j4 (wrist_pitch)/j5 (wrist_roll) held at 0 for
  // the position-only solve, same reasoning as soArm100Kinematics.ts.
  const joints = [j1, j2, j3, 0, 0];
  for (let i = 0; i < 5; i++) {
    const c = KOCH_CHAIN[i];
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

export const KOCH_HOME_POSE: KinematicsPoint = { j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0 };

const engine = createChainKinematics(fkPosition, Z_OFFSET_MM, FREE_LIMITS, KOCH_HOME_POSE);

export const kochJointsToCartesian = engine.jointsToCartesian;
export const kochCartesianToJoints = engine.cartesianToJoints;
