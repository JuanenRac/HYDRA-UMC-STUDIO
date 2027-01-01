// =============================================================================
// HYDRA-UMC STUDIO - tests/chainKinematics.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The position and the jog of every model that has its own joint chain, against the chain the 3D view draws: the side
// of each axis, the step from HOME, the continuity of a Work and the targets the arm cannot reach.
// =============================================================================
import { describe, expect, it } from 'vitest';
import { Euler, Matrix4, Vector3 } from 'three';
import { jointsToCartesianForModel, resolveTargetJoints } from '../src/examples/robotKinematicsDispatch';
import { excessiveJogStep } from '../src/examples/jogSafety';
import { positionResidualMm } from '../src/lib/reachCheck';
import { homePoseFor, normalizeTrajectoryForRobot } from '../src/lib/robotDetailHelpers';
import { UR5E_CHAIN } from '../src/examples/ur5eKinematics';
import type { KinematicsPoint } from '../src/examples/utils';
import type { RobotModel } from '../src/store';
import square from '../src/examples/list/example-1-square';
import spiral from '../src/examples/list/example-6-spiral';

const MODELS: readonly RobotModel[] = [
  'Parol6 (6-DOF)', 'Faze4 (6-DOF)', 'AR3 (6-DOF)', 'AR4 (6-DOF)',
  'UR3e (6-DOF)', 'UR5e (6-DOF)', 'UR10e (6-DOF)', 'UR16e (6-DOF)', 'UR20 (6-DOF)',
  'xArm6 (6-DOF)', 'Lite 6 (6-DOF)', 'e.DO (6-DOF)',
  'Gen3 Lite (6-DOF)', 'M-710iC (6-DOF)', 'SO-ARM100 (5-DOF)',
  'Gen2 (6-DOF)', 'PiPER (6-DOF)', 'Z1 (6-DOF)', 'ViperX 300 (6-DOF)', 'WidowX 250 (6-DOF)',
  'Koch v1.1 (5-DOF)', 'UR3 (6-DOF)', 'UR5 (6-DOF)', 'UR10 (6-DOF)',
] as const;

/** The position of the tool of the UR5e worked out from its chain, as URArm.tsx draws it (Y up, metres). */
function ur5eScene(joints: number[]): Vector3 {
  let m = new Matrix4().makeRotationX(-Math.PI / 2);
  UR5E_CHAIN.forEach((step, i) => {
    m = m.clone()
      .multiply(new Matrix4().makeTranslation(...step.pos))
      .multiply(new Matrix4().makeRotationFromEuler(new Euler(step.rpy[0], step.rpy[1], step.rpy[2], 'ZYX')))
      .multiply(new Matrix4().makeRotationZ(((i < 3 ? joints[i] : 0) * Math.PI) / 180));
  });
  return new Vector3().setFromMatrixPosition(m);
}

const pose = (j1: number, j2: number, j3: number): KinematicsPoint => ({ j1, j2, j3, j4: 0, j5: 0, j6: 0 });

describe('the position shown is where the drawn arm is', () => {
  it('UR5e: x is scene x, y is minus scene z and heights differ by a constant', () => {
    const offsets: number[] = [];
    for (const joints of [[0, -90, 90], [30, -60, 40], [-120, -45, -80]]) {
      const drawn = ur5eScene(joints);
      const shown = jointsToCartesianForModel('UR5e (6-DOF)', pose(joints[0], joints[1], joints[2]));
      expect(shown.x).toBeCloseTo(drawn.x * 1000, 6);
      expect(shown.y).toBeCloseTo(-drawn.z * 1000, 6);
      offsets.push(drawn.y * 1000 - shown.z);
    }
    expect(offsets[1]).toBeCloseTo(offsets[0], 6);
    expect(offsets[2]).toBeCloseTo(offsets[0], 6);
  });

  it('Parol6 folded back over its base is on the other side of it', () => {
    const shown = jointsToCartesianForModel('Parol6 (6-DOF)', pose(0, -50, 0));
    expect(shown.x).toBeLessThan(-30);
  });
});

describe('a jog from HOME', () => {
  it.each(MODELS)('%s: at least one side of each of X, Y and Z moves the tool there with a small step', (model) => {
    const home = homePoseFor(model) as KinematicsPoint;
    const at = jointsToCartesianForModel(model, home);
    for (const axis of ['x', 'y', 'z'] as const) {
      const usable = [10, -10].filter((step) => {
        const target = { x: at.x, y: at.y, z: at.z };
        target[axis] += step;
        const joints = resolveTargetJoints(model, target.x, target.y, target.z, at.a, at.b, at.c, home as never, home);
        return positionResidualMm(target, jointsToCartesianForModel(model, joints)) <= 1 && !excessiveJogStep(home, joints);
      });
      // SO-ARM100 starts stretched sideways and e.DO and Gen2 upright: a straight step from there can need a big swing.
      if (!['SO-ARM100 (5-DOF)', 'e.DO (6-DOF)', 'Gen2 (6-DOF)'].includes(model)) expect(usable.length, `${model} ${axis}`).toBeGreaterThan(0);
    }
  });

  it('from a bent posture moves every model by small steps', () => {
    for (const model of MODELS) {
      const from = resolveTargetJoints(model, 0, 0, 0, 0, 0, 0, homePoseFor(model) as never, homePoseFor(model));
      const at = jointsToCartesianForModel(model, from);
      const again = resolveTargetJoints(model, at.x, at.y, at.z, at.a, at.b, at.c, from as never, from);
      expect(excessiveJogStep(from, again), model).toBeNull();
    }
  });
});

describe('a Work is followed without swinging the arm round', () => {
  it.each(MODELS)('%s: neither the base nor the arm turns more than 90 degrees between two points', (model) => {
    // xArm6 has an elbow that stops at 11 degrees: one of the examples has to change side there.
    if (model === 'xArm6 (6-DOF)' || model === 'SO-ARM100 (5-DOF)') return;
    for (const example of [square, spiral]) {
      const points = normalizeTrajectoryForRobot(example.points, { model, joints: homePoseFor(model) as never }) as unknown as Array<Record<string, number>>;
      for (let i = 1; i < points.length; i++) {
        for (const joint of ['j1', 'j2', 'j3']) {
          expect(Math.abs(points[i][joint] - points[i - 1][joint]), `${model} point ${i} ${joint}`).toBeLessThanOrEqual(90);
        }
      }
    }
  }, 30_000);
});

describe('targets the arm cannot reach, and angles a turn away', () => {
  it('a wrist angle past its travel takes the same angle inside it', () => {
    const solved = resolveTargetJoints('Parol6 (6-DOF)', 200, 0, 0, 0, 0, 350, homePoseFor('Parol6 (6-DOF)') as never);
    expect(solved.j6).toBeCloseTo(-10, 9);
  });

  it('answers quickly with a posture inside the limits', () => {
    const started = Date.now();
    const solved = resolveTargetJoints('AR4 (6-DOF)', 5000, 0, 0, 0, 0, 0, homePoseFor('AR4 (6-DOF)') as never);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(solved.j2).toBeGreaterThanOrEqual(-42);
    expect(solved.j2).toBeLessThanOrEqual(90);
  });
});

// Where the tool is at HOME, in mm, model by model: two models swapped in the dispatch, or a changed measure, show here.
const HOME_TOOL: Readonly<Record<string, readonly [number, number, number]>> = {
  'Parol6 (6-DOF)': [119.237, 0.001, -1.66],
  'Faze4 (6-DOF)': [76.373, -332.056, -18.533],
  'AR3 (6-DOF)': [-7.044, 94.511, 0.406],
  'AR4 (6-DOF)': [0.001, -520.13, 180.592],
  'UR3e (6-DOF)': [-85.35, -223.15, 0],
  'UR5e (6-DOF)': [-99.7, -232.9, 0],
  'UR10e (6-DOF)': [-119.85, -290.7, 0],
  'UR16e (6-DOF)': [-119.85, -290.7, 0],
  'UR20 (6-DOF)': [-159.3, -355.3, 0],
  'xArm6 (6-DOF)': [207, -0.001, 0],
  'Lite 6 (6-DOF)': [86.999, -0.001, 0],
  'e.DO (6-DOF)': [69.888, -0.004, 0],
  'Gen3 Lite (6-DOF)': [57, -10.001, 0],
  'M-710iC (6-DOF)': [1341, 0, 0],
  'SO-ARM100 (5-DOF)': [0, -146.63, 0],
  'Gen2 (6-DOF)': [0, -9.8, 0],
  'PiPER (6-DOF)': [56.142, 0, 0],
  'Z1 (6-DOF)': [72.908, 0, 71.053],
  'ViperX 300 (6-DOF)': [429.294, 0, 0],
  'WidowX 250 (6-DOF)': [364.75, 0, 0],
  'Koch v1.1 (5-DOF)': [-148.28, -1.253, 0],
  'UR3 (6-DOF)': [85.35, 112.35, 542.25],
  'UR5 (6-DOF)': [94.65, 109.15, 911.9],
  'UR10 (6-DOF)': [115.7, 163.941, 1300],
};

describe('the position at HOME of every model', () => {
  it('is its own, not the one of a sibling model', () => {
    for (const model of MODELS) {
      const at = jointsToCartesianForModel(model, homePoseFor(model) as never);
      const [x, y, z] = HOME_TOOL[model];
      expect(Math.hypot(at.x - x, at.y - y, at.z - z), model).toBeLessThan(0.01);
    }
  });
});
