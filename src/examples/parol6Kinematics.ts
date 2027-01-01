// =============================================================================
// HYDRA-UMC STUDIO - Parol6-specific kinematics: parol6Kinematics.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// The shared cartesianToJoints/convertToCartesian in this folder's own
// utils.ts assume a simple planar 2-link arm (160mm/200mm) with the
// jN-in-Z/jN-in-Y rotation convention every OTHER *Arm.tsx shares. Parol6Arm.tsx
// deliberately does not use that convention - it's driven by the real PAROL6
// URDF's own per-joint transform chain instead (see that file's own header
// comment), so recorded/played trajectories computed by the shared formula
// don't correspond to sensible motion for it. This file provides the same
// {x,y,z,a,b,c} <-> {j1..j6} contract, computed against Parol6's REAL
// kinematics instead, so example trajectories and jog-to-Cartesian display
// behave sensibly for this robot too.
//
// The 6-step transform chain below (position, rpy, axis sign) is copied
// from the same PAROL6.urdf as Parol6Arm.tsx's own header comment - kept in
// sync BY HAND with that file (the same 3-way duplication trade-off already
// accepted for the shared 2-link formula) -
// deliberately not refactored into one shared data table this session,
// since Parol6Arm.tsx's own JSX is confirmed visually correct and touching
// its structure to extract a shared table would risk regressing that for a
// non-visual convenience.
//
// Only J1/J2/J3 (position) get a real numeric solve here - J4/J5/J6 (wrist
// orientation) are a simple pass-through of the requested a/b/c, matching
// how little the existing example generators in this folder actually vary
// orientation (every one of them holds a=b=0 and only ever varies c).
// =============================================================================

import { Matrix4, Euler, Vector3 } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics } from './chainIk';

const DEG = Math.PI / 180;

interface JointStep {
  pos: [number, number, number];
  rpy: [number, number, number];
  axisSign: 1 | -1;
}

// Identical to the 6 joint groups in Parol6Arm.tsx, in meters/radians as authored in the URDF.
const PAROL6_CHAIN: JointStep[] = [
  { pos: [0, 0, 0], rpy: [0, 0, 0], axisSign: 1 },                                             // J1
  { pos: [0.0234207210610375, 0, 0.1105], rpy: [-1.5707963267949, 0, 0], axisSign: 1 },        // J2
  { pos: [0, -0.18, 0], rpy: [3.1416, 0, -1.5708], axisSign: -1 },                              // J3
  { pos: [0.0435, 0, 0], rpy: [1.5707963267949, 0, 3.14159265358979], axisSign: -1 },           // J4
  { pos: [0, 0, -0.17635], rpy: [-1.5708, 0, 0], axisSign: -1 },                                // J5
  { pos: [0, 0, 0], rpy: [1.5708, 0, 0], axisSign: -1 },                                        // J6
];

// Real limits from PAROL6.urdf's own <limit lower upper> (radians, converted here to degrees),
// except j1: the owner's own real unit has been recalibrated to a wider
// physical range than the stock URDF declares (-97.4/+97.4) - it now
// really travels to +187.4 on the real hardware, confirmed by the owner.
export const PAROL6_JOINT_LIMITS_DEG: Record<'j1' | 'j2' | 'j3' | 'j4' | 'j5' | 'j6', [number, number]> = {
  j1: [-97.40, 187.40],
  j2: [-56.15, 57.30],
  j3: [-114.59, 74.48],
  j4: [-114.59, 114.59],
  j5: [-120.32, 120.32],
  j6: [-177.62, 177.62],
};

// Root: ROS is Z-up, three.js is Y-up - same single fix-up rotation as Parol6Arm.tsx's own root group.
const ROOT = new Matrix4().makeRotationX(-Math.PI / 2);

function fkPosition(jointsDeg: number[]): Vector3 {
  let m = ROOT;
  for (let i = 0; i < 6; i++) {
    const { pos, rpy, axisSign } = PAROL6_CHAIN[i];
    const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
    // ROS rpy = Rz(yaw)*Ry(pitch)*Rx(roll) = three.js 'ZYX' order, not 'XYZ' - see
    // Parol6Arm.tsx's rosEuler() header comment for the full explanation.
    const r = new Matrix4().makeRotationFromEuler(new Euler(rpy[0], rpy[1], rpy[2], 'ZYX'));
    const jr = new Matrix4().makeRotationZ(axisSign * jointsDeg[i] * DEG);
    m = m.clone().multiply(t).multiply(r).multiply(jr);
  }
  const out = new Vector3();
  out.setFromMatrixPosition(m);
  return out;
}

// z=0 in the app's own shared Cartesian convention maps to this many mm above Parol6's own
// neutral (j2=j3=0) pose height, chosen so the app's usual small z values (examples mostly use
// 0-20mm) and default 200mm-ish radius sit comfortably mid-workspace for this robot's real,
// smaller reach - not the shared formula's own unrelated "+195" constant (that one is tuned to
// the generic rig's own base height, not a universal number). Re-derived after the rpy Euler
// order fix (was 247 under the old, wrong 'XYZ' order - the neutral pose itself moved since
// J3/J4's origin transforms changed); the neutral pose's own horizontal reach (~200mm) happens
// to already match the app's default example radius closely, which is why it was picked again.
const Z_OFFSET_MM = 334;

// Sensible, reachable default pose used when a Parol6 robot is reset/homed - analogous to the
// generic j1:0,j2:-45,j3:45 reset pose (see RobotDetail.tsx), but within Parol6's real limits.
export const PAROL6_HOME_POSE: KinematicsPoint = { j1: 0, j2: -25, j3: 20, j4: 0, j5: 0, j6: 0 };

const engine = createChainKinematics((j1, j2, j3) => fkPosition([j1, j2, j3, 0, 0, 0]), Z_OFFSET_MM, PAROL6_JOINT_LIMITS_DEG, PAROL6_HOME_POSE);

export const parol6JointsToCartesian = engine.jointsToCartesian;
export const parol6CartesianToJoints = engine.cartesianToJoints;
