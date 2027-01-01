// =============================================================================
// HYDRA-UMC STUDIO - Unitree Z1-specific kinematics: z1Kinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Chain offsets copied verbatim from mujoco_menagerie's own
// unitree_z1/z1.xml MJCF (BSD-3-Clause - see public/models/z1/
// ATTRIBUTION.txt). Every joint's own rpy is (0,0,0) (pure translation)
// but the axis varies per joint (not always Z) - joint2/3/4 rotate about
// Y, joint5 about Z, joint6 about X - so this uses the same
// "quaternion family" approach as M-710iC (see that file's own header).
// =============================================================================

import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics, FREE_LIMITS } from './chainIk';
import { Z1_CHAIN, Z1_ROOT_QUAT } from '../components/3d/chains/Z1Chain';

const DEG = Math.PI / 180;

function jointMatrix(pos: [number, number, number], rpy: [number, number, number], axis: [number, number, number], angleDeg: number): Matrix4 {
  const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
  const reorient = new Quaternion().setFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  const axisVec = new Vector3(axis[0], axis[1], axis[2]).normalize();
  const spin = new Quaternion().setFromAxisAngle(axisVec, angleDeg * DEG);
  const q = reorient.multiply(spin);
  return t.multiply(new Matrix4().makeRotationFromQuaternion(q));
}

const ROOT_M = new Matrix4().makeRotationFromQuaternion(Z1_ROOT_QUAT);

function fkPosition(j1: number, j2: number, j3: number): Vector3 {
  let m = ROOT_M.clone();
  const joints = [j1, j2, j3, 0, 0, 0];
  for (let i = 0; i < 6; i++) {
    const c = Z1_CHAIN[i];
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

// From the source MJCF's own <keyframe> "home" qpos.
export const Z1_HOME_POSE: KinematicsPoint = { j1: 0, j2: 44.98, j3: -14.96, j4: -29.97, j5: 0, j6: 0 };

const engine = createChainKinematics(fkPosition, Z_OFFSET_MM, FREE_LIMITS, Z1_HOME_POSE);

export const z1JointsToCartesian = engine.jointsToCartesian;
export const z1CartesianToJoints = engine.cartesianToJoints;
