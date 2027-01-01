// =============================================================================
// HYDRA-UMC STUDIO - Universal Robots classic (pre-e-Series) shared
// kinematics engine: urClassicKinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// UR3/UR5/UR10 classic all share the exact same real DH-parameter-based
// URDF structure (ros-industrial/universal_robot, BSD-3-Clause - see
// public/models/ur{3,5,10}classic/ATTRIBUTION.txt) - only the numeric
// chain differs per model, same "one engine, parameterized" reasoning
// urKinematicsShared.ts already uses for the e-Series. UNLIKE the
// e-Series, though, this classic generation's own joints do NOT all
// rotate about local Z (shoulder_pan/wrist_2 do, but shoulder_lift/
// elbow/wrist_1/wrist_3 rotate about Y instead) - so this is a
// "quaternion family" engine (arbitrary per-joint axis, position +
// quaternion) like Faze4Kinematics.ts/m710icKinematics.ts, just shared
// across 3 models instead of hand-duplicated, since the structure really
// is identical here (same reasoning urKinematicsShared.ts's own header
// gives for the e-Series).
// =============================================================================

import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics, FREE_LIMITS, type ChainKinematics } from './chainIk';

const DEG = Math.PI / 180;

export interface UrClassicJointStep {
  pos: [number, number, number];
  rpy: [number, number, number];
  axis: [number, number, number];
}

export type UrClassicChain = [UrClassicJointStep, UrClassicJointStep, UrClassicJointStep, UrClassicJointStep, UrClassicJointStep, UrClassicJointStep];

function jointMatrix(pos: [number, number, number], rpy: [number, number, number], axis: [number, number, number], angleDeg: number): Matrix4 {
  const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
  const reorient = new Quaternion().setFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  const axisVec = new Vector3(axis[0], axis[1], axis[2]).normalize();
  const spin = new Quaternion().setFromAxisAngle(axisVec, angleDeg * DEG);
  const q = reorient.multiply(spin);
  return t.multiply(new Matrix4().makeRotationFromQuaternion(q));
}

function computeRootQuat(chain: UrClassicChain): Quaternion {
  const j1 = chain[0];
  const e = new Euler(j1.rpy[0], j1.rpy[1], j1.rpy[2], 'ZYX');
  const axisWorld = new Vector3(...j1.axis).applyEuler(e).normalize();
  return new Quaternion().setFromUnitVectors(axisWorld, new Vector3(0, 1, 0));
}

function fkPosition(chain: UrClassicChain, rootM: Matrix4, j1: number, j2: number, j3: number): Vector3 {
  let m = rootM.clone();
  const joints = [j1, j2, j3, 0, 0, 0];
  for (let i = 0; i < 6; i++) {
    const c = chain[i];
    m = m.multiply(jointMatrix(c.pos, c.rpy, c.axis, joints[i]));
  }
  const out = new Vector3();
  out.setFromMatrixPosition(m);
  return out;
}

export type UrClassicKinematics = ChainKinematics;

export function createUrClassicKinematics(chain: UrClassicChain): UrClassicKinematics {
  const rootM = new Matrix4().makeRotationFromQuaternion(computeRootQuat(chain));
  const zOffsetMm = fkPosition(chain, rootM, 0, 0, 0).y * 1000;
  return createChainKinematics((j1, j2, j3) => fkPosition(chain, rootM, j1, j2, j3), zOffsetMm, FREE_LIMITS);
}
