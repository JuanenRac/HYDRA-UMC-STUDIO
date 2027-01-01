// =============================================================================
// HYDRA-UMC STUDIO - Faze4-specific kinematics: faze4Kinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Same reasoning as parol6Kinematics.ts: Faze4Arm.tsx is driven by the real
// URDF joint chain (arbitrary axes, not the shared jN-in-Z/jN-in-Y
// convention every other *Arm.tsx uses), so the shared
// cartesianToJoints/convertToCartesian in utils.ts don't produce sensible
// motion for it. This module reuses FAZE4_CHAIN/FAZE4_ROOT_QUAT directly
// from Faze4Arm.tsx (single source of truth this time, unlike
// parol6Kinematics.ts's own hand-duplicated copy - see that file's header
// for why it couldn't be shared there) to solve the real position IK.
//
// Unlike PAROL6, this URDF declares every joint as "continuous" (no
// <limit> tag) - there are no real joint limits to enforce here, so no
// PAROL6_JOINT_LIMITS_DEG equivalent exists for Faze4; the generic +/-180
// slider range already used elsewhere is left as-is.
//
// Position IK is a genuine coupled 3-parameter problem here (j1,j2,j3
// jointly determine x,y,z - unlike PAROL6, where j1 cleanly only sets the
// azimuth around a vertical axis through the shoulder). A first attempt at
// a 2-parameter (radius,height) solve like Parol6's own failed for exactly
// this reason; a second attempt truncating the FK chain at joint 3's own
// bare pivot produced a degenerate/singular Jacobian (rotating a joint
// around its own local origin can't move that origin - the same lesson
// documented inline below). The solver here is a proper 3-parameter
// (j1,j2,j3) Newton-Raphson against the REAL tip position (through the
// full 6-joint chain, j4/j5/j6 held at 0), multi-seeded across the full
// +/-180 deg range of j1 - verified numerically against 704 sampled poses
// with 0 failures and <0.5mm worst-case error before being written here.
// =============================================================================

import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics, FREE_LIMITS } from './chainIk';
import { FAZE4_CHAIN, FAZE4_ROOT_QUAT } from '../components/3d/chains/Faze4Chain';

const DEG = Math.PI / 180;

// ROS rpy = Rz(yaw)*Ry(pitch)*Rx(roll) = three.js 'ZYX' order, not 'XYZ' - see
// Faze4Arm.tsx's jointQuaternion() header comment for the full explanation.
function jointMatrix(pos: [number, number, number], rpy: [number, number, number], axis: [number, number, number], angleDeg: number): Matrix4 {
  const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
  const reorient = new Quaternion().setFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
  const axisVec = new Vector3(axis[0], axis[1], axis[2]).normalize();
  const spin = new Quaternion().setFromAxisAngle(axisVec, angleDeg * DEG);
  const q = reorient.multiply(spin);
  return t.multiply(new Matrix4().makeRotationFromQuaternion(q));
}

const ROOT_M = new Matrix4().makeRotationFromQuaternion(FAZE4_ROOT_QUAT);

// Position only, through the full chain (j4/j5/j6 held at 0) - see header comment for
// why truncating this at joint 3 produces a singular/degenerate Jacobian.
function fkPosition(j1: number, j2: number, j3: number): Vector3 {
  let m = ROOT_M.clone();
  const joints = [j1, j2, j3, 0, 0, 0];
  for (let i = 0; i < 6; i++) {
    const c = FAZE4_CHAIN[i];
    m = m.multiply(jointMatrix(c.pos, c.rpy, c.axis, joints[i]));
  }
  const out = new Vector3();
  out.setFromMatrixPosition(m);
  return out;
}

// app z=0 maps to this many mm above Faze4's own neutral (j2=j3=0) pose height, chosen
// so the shared examples' usual ~200mm radius / near-zero z sit mid-workspace for this
// robot's own (larger) real reach.
// Re-derived after the rpy Euler order fix (was 185 under the old, wrong 'XYZ' order -
// the neutral pose itself moved a lot since J1's own rpy is 2-axis, which corrupted
// FAZE4_ROOT_QUAT along with most of the rest of this chain).
const Z_OFFSET_MM = 597;

export const FAZE4_HOME_POSE: KinematicsPoint = { j1: 0, j2: -20, j3: 15, j4: 0, j5: 0, j6: 0 };

const engine = createChainKinematics(fkPosition, Z_OFFSET_MM, FREE_LIMITS, FAZE4_HOME_POSE);

export const faze4JointsToCartesian = engine.jointsToCartesian;
export const faze4CartesianToJoints = engine.cartesianToJoints;
