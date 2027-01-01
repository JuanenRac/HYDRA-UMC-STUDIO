// =============================================================================
// HYDRA-UMC STUDIO - shared Universal Robots kinematics engine: urKinematicsShared.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Every UR e-Series model (UR3e, UR5e, UR10e, UR16e, UR20, ...) shares the
// EXACT same kinematic structure - 6 revolute joints, every one of them
// rotating about its own local Z axis once its own <origin rpy> has been
// applied, per Universal Robots' own official
// github.com/UniversalRobots/Universal_Robots_ROS2_Description ur_macro.xacro
// (every <joint> there has `<axis xyz="0 0 1" />`, no exceptions - unlike
// Parol6's chain, which mixes +1/-1 axis signs per joint). Only the 6 link
// offsets (from that model's own default_kinematics.yaml) actually differ
// between models - same shape data, different numbers.
//
// This mirrors parol6Kinematics.ts's own approach (real per-joint transform
// chain, Newton-Raphson 2-parameter (j2,j3) solve for position, j4/j5/j6
// pass-through for orientation) but PARAMETERIZED by that chain instead of
// hard-coded, since here the structure genuinely is identical across models
// - unlike Parol6/Faze4/AR3/AR4, which are each a structurally different
// robot and don't share this kind of engine.
// =============================================================================

import { Matrix4, Euler, Vector3 } from 'three';
import type { KinematicsPoint } from './utils';
import { createChainKinematics, type ChainKinematics } from './chainIk';

const DEG = Math.PI / 180;

export interface UrJointStep {
  /** <origin xyz="..."/> from that joint's own default_kinematics.yaml entry, meters. */
  pos: [number, number, number];
  /** <origin rpy="..."/>, radians, ROS 'ZYX' intrinsic composition (see rosEuler below). */
  rpy: [number, number, number];
}

/** shoulder_pan, shoulder_lift, elbow, wrist_1, wrist_2, wrist_3 origins, in that order. */
export type UrChain = [UrJointStep, UrJointStep, UrJointStep, UrJointStep, UrJointStep, UrJointStep];

export type UrJointLimitsDeg = Record<'j1' | 'j2' | 'j3' | 'j4' | 'j5' | 'j6', [number, number]>;

// ROS URDF <origin rpy="r p y"/> composes as R = Rz(yaw)*Ry(pitch)*Rx(roll) -
// three.js's intrinsic 'ZYX' Euler order, not the default 'XYZ' - same fix
// already applied in Parol6Arm.tsx/parol6Kinematics.ts, needed here for the
// same reason (this chain's shoulder/wrist_2 joints have 2-axis rpy).
function rosEuler(rpy: [number, number, number]): Euler {
  return new Euler(rpy[0], rpy[1], rpy[2], 'ZYX');
}

// ROS is Z-up, three.js is Y-up - same single root fix-up rotation every
// other *Kinematics.ts in this folder applies.
const ROOT = new Matrix4().makeRotationX(-Math.PI / 2);

function fkPosition(chain: UrChain, jointsDeg: number[]): Vector3 {
  let m = ROOT;
  for (let i = 0; i < 6; i++) {
    const { pos, rpy } = chain[i];
    const t = new Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
    const r = new Matrix4().makeRotationFromEuler(rosEuler(rpy));
    const jr = new Matrix4().makeRotationZ(jointsDeg[i] * DEG); // every UR joint's own axis is local Z
    m = m.clone().multiply(t).multiply(r).multiply(jr);
  }
  const out = new Vector3();
  out.setFromMatrixPosition(m);
  return out;
}

// z=0 in the app's own shared Cartesian convention is mapped to sit just
// above this model's own home-pose height, same reasoning as Parol6's own
// Z_OFFSET_MM (see that file's comment) - computed here from the actual
// home pose FK rather than hand-tuned per model, since there's no live
// render available per-model to iterate against visually the way Parol6's
// constant was originally tuned.
function computeZOffsetMm(chain: UrChain, homePose: KinematicsPoint): number {
  const p = fkPosition(chain, [homePose.j1 || 0, homePose.j2 || 0, homePose.j3 || 0, 0, 0, 0]);
  return p.y * 1000;
}

export type UrKinematics = ChainKinematics;

/** Builds a real FK/IK pair for one UR model from its own chain/limits/home pose. */
export function createUrKinematics(chain: UrChain, limits: UrJointLimitsDeg, homePose: KinematicsPoint): UrKinematics {
  return createChainKinematics((j1, j2, j3) => fkPosition(chain, [j1, j2, j3, 0, 0, 0]), computeZOffsetMm(chain, homePose), limits, homePose);
}
