// =============================================================================
// HYDRA-UMC STUDIO - AR3-specific kinematics: ar3Kinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Same reasoning as parol6Kinematics.ts/faze4Kinematics.ts: AR3Arm.tsx is
// driven by the real URDF joint chain, not the shared jN-in-Z/jN-in-Y
// convention. Reuses AR3_CHAIN/AR3_ROOT_QUAT directly from AR3Arm.tsx
// (single source of truth, same as faze4Kinematics.ts does with
// Faze4Arm.tsx). AR3's own URDF declares every joint "continuous" (no
// <limit> tag) - no real joint limits to enforce, so no *_JOINT_LIMITS_DEG
// export here either.
//
// Position IK: same generic 3-parameter (j1,j2,j3) Newton-Raphson solver as
// faze4Kinematics.ts, evaluated through the FULL 6-joint chain (j4/j5/j6
// held at 0) - AR3's joint axes are all cardinal, so this converges
// essentially exactly (verified: 0/704 failures, ~1 micrometer worst-case
// error across a full sampled grid before being written here).
// =============================================================================

import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics, FREE_LIMITS } from './chainIk';
import { AR3_CHAIN, AR3_ROOT_QUAT } from '../components/3d/chains/AR3Chain';

const DEG = Math.PI / 180;

// ROS rpy = Rz(yaw)*Ry(pitch)*Rx(roll) = three.js 'ZYX' order, not 'XYZ' - see
// AR3Arm.tsx's jointQuaternion() header comment for the full explanation.
function jointMatrix(pos: [number, number, number], rpy: [number, number, number], axis: [number, number, number], angleDeg: number): Matrix4 {
  const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
  const reorient = new Quaternion().setFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  const axisVec = new Vector3(axis[0], axis[1], axis[2]).normalize();
  const spin = new Quaternion().setFromAxisAngle(axisVec, angleDeg * DEG);
  const q = reorient.multiply(spin);
  return t.multiply(new Matrix4().makeRotationFromQuaternion(q));
}

const ROOT_M = new Matrix4().makeRotationFromQuaternion(AR3_ROOT_QUAT);

function fkPosition(j1: number, j2: number, j3: number): Vector3 {
  let m = ROOT_M.clone();
  const joints = [j1, j2, j3, 0, 0, 0];
  for (let i = 0; i < 6; i++) {
    const c = AR3_CHAIN[i];
    m = m.multiply(jointMatrix(c.pos, c.rpy, c.axis, joints[i]));
  }
  const out = new Vector3();
  out.setFromMatrixPosition(m);
  return out;
}

// app z=0 maps to this many mm above AR3's own base - calibrated against a pose well inside
// AR3's own workspace (j2=-60,j3=60 gives height=541mm in AR3's own frame). Re-derived a
// second time after the rpy Euler order fix (was 567 after the root-orientation fix alone;
// J2/J4/J5's own rpy are all 2-axis, so this pose's real height/radius changed again once
// those joints' transforms were fixed).
const Z_OFFSET_MM = 541;

export const AR3_HOME_POSE: KinematicsPoint = { j1: 0, j2: -60, j3: 60, j4: 0, j5: 0, j6: 0 };

const engine = createChainKinematics(fkPosition, Z_OFFSET_MM, FREE_LIMITS, AR3_HOME_POSE);

export const ar3JointsToCartesian = engine.jointsToCartesian;
export const ar3CartesianToJoints = engine.cartesianToJoints;
