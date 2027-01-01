// =============================================================================
// HYDRA-UMC STUDIO - WidowX 250-specific kinematics: wx250sKinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Same structure as vx300sKinematics.ts (see that file's own header) -
// WidowX 250 is Trossen's smaller sibling to ViperX 300, sharing the
// exact same rig design, just different link lengths. Chain copied
// verbatim from Interbotix's own urdf/wx250s.urdf.xacro (BSD-3-Clause -
// see public/models/wx250s/ATTRIBUTION.txt).
// =============================================================================

import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics, FREE_LIMITS } from './chainIk';
import { WX250S_CHAIN, WX250S_ROOT_QUAT } from '../components/3d/chains/Wx250sChain';

const DEG = Math.PI / 180;

function jointMatrix(pos: [number, number, number], rpy: [number, number, number], axis: [number, number, number], angleDeg: number): Matrix4 {
  const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
  const reorient = new Quaternion().setFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  const axisVec = new Vector3(axis[0], axis[1], axis[2]).normalize();
  const spin = new Quaternion().setFromAxisAngle(axisVec, angleDeg * DEG);
  const q = reorient.multiply(spin);
  return t.multiply(new Matrix4().makeRotationFromQuaternion(q));
}

const ROOT_M = new Matrix4().makeRotationFromQuaternion(WX250S_ROOT_QUAT);

function fkPosition(j1: number, j2: number, j3: number): Vector3 {
  let m = ROOT_M.clone();
  const joints = [j1, j2, j3, 0, 0, 0];
  for (let i = 0; i < 6; i++) {
    const c = WX250S_CHAIN[i];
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

export const WX250S_HOME_POSE: KinematicsPoint = { j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0 };

const engine = createChainKinematics(fkPosition, Z_OFFSET_MM, FREE_LIMITS, WX250S_HOME_POSE);

export const wx250sJointsToCartesian = engine.jointsToCartesian;
export const wx250sCartesianToJoints = engine.cartesianToJoints;
