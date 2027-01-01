// =============================================================================
// HYDRA-UMC STUDIO - tests/jogSafety.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================
import { describe, expect, it } from 'vitest';
import {
  MAX_JOG_JOINT_DELTA_DEG,
  excessiveJogStep,
  largestJointChange,
} from '../src/examples/jogSafety';
import { jointLimitsFor, jointsToCartesianForModel, resolveTargetJoints } from '../src/examples/robotKinematicsDispatch';
import type { RobotModel } from '../src/store';

// The reproduction of the reported fault: a 1 mm jog next to the +-180 seam.
const CASES: { model: RobotModel; j1: number }[] = [
  { model: 'Parol6 (6-DOF)', j1: 185 },
  { model: 'UR5e (6-DOF)', j1: 200 },
  { model: 'UR5e (6-DOF)', j1: -190 },
  { model: 'UR10e (6-DOF)', j1: 181 },
];

describe('a 1 mm jog next to the +-180 seam', () => {
  for (const { model, j1 } of CASES) {
    it(`${model} at j1=${j1} moves the base by a few degrees at most`, () => {
      const joints = { j1, j2: -30, j3: 40, j4: 0, j5: 0, j6: 0 };
      const cart = jointsToCartesianForModel(model, joints);
      const solved = resolveTargetJoints(model, cart.x, cart.y + 1, cart.z, cart.a, cart.b, cart.c, joints, joints);
      expect(Math.abs(solved.j1 - j1)).toBeLessThan(5);
      const [min, max] = jointLimitsFor(model, 'j1');
      expect(solved.j1).toBeGreaterThanOrEqual(min - 1e-9);
      expect(solved.j1).toBeLessThanOrEqual(max + 1e-9);
      expect(excessiveJogStep(joints, solved)).toBe(null);
    });
  }

});

describe('largestJointChange / excessiveJogStep', () => {
  it('names the joint that moves most', () => {
    const jump = largestJointChange({ j1: 0, j2: 0, j3: 0 }, { j1: 3, j2: -12, j3: 5 });
    expect(jump).toEqual({ joint: 'j2', deltaDeg: 12 });
  });
  it('accepts a step at the ceiling and refuses one just over it', () => {
    expect(excessiveJogStep({ j1: 0 }, { j1: MAX_JOG_JOINT_DELTA_DEG })).toBe(null);
    expect(excessiveJogStep({ j1: 0 }, { j1: MAX_JOG_JOINT_DELTA_DEG + 0.5 })?.joint).toBe('j1');
  });
  it('treats a missing joint as zero', () => {
    expect(excessiveJogStep({}, { j6: 1 })).toBe(null);
  });
});
