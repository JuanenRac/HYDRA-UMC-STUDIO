// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/drawnArm.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The position said on screen against the arm that is drawn: every arm component is rendered, the transforms of its joint groups are composed
// and the origin of the last joint is compared with the forward kinematics of the model (wrist joints at zero). The two may differ only by
// where the scene places the base, which is the same for every posture.
// =============================================================================
import { cleanup, render } from '@testing-library/react';
import { createElement, type ComponentType } from 'react';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jointLimitsFor, jointsToCartesianForModel } from '../src/examples/robotKinematicsDispatch';
import { sceneOffsetFor } from '../src/lib/sceneOffset';
import type { RobotModel, RobotState } from '../src/store';

// The factories are moved above the imports: what they need is imported inside them.
vi.mock('@react-three/fiber', async () => {
  const THREE = await import('three');
  const geometry = new THREE.BoxGeometry(0.01, 0.01, 0.01);
  return { useLoader: () => geometry, useFrame: () => {}, useThree: () => ({}) };
});
vi.mock('@react-three/drei', async () => {
  const { createElement } = await import('react');
  const solid = ({ position, rotation, children }: Record<string, unknown>) => createElement('group', { position, rotation } as Record<string, unknown>, children as never);
  return { Cylinder: solid, RoundedBox: solid };
});
vi.mock('../src/hooks/usePartColors', () => ({ usePartColors: () => ({}) }));
vi.mock('../src/components/3d/Toolhead', async () => {
  const { createElement } = await import('react');
  return { default: () => createElement('i', { 'data-tool': '1' }) };
});

const ARMS = import.meta.glob('../src/components/3d/*Arm.tsx', { eager: true }) as Record<string, { default?: ComponentType<{ robot: RobotState }> } & Record<string, unknown>>;

const MODELS: Array<[RobotModel, string]> = [
  ['Parol6 (6-DOF)', 'Parol6Arm'], ['Faze4 (6-DOF)', 'Faze4Arm'], ['AR3 (6-DOF)', 'AR3Arm'], ['AR4 (6-DOF)', 'AR4Arm'],
  ['UR3e (6-DOF)', 'UR3eArm'], ['UR5e (6-DOF)', 'UR5eArm'], ['UR10e (6-DOF)', 'UR10eArm'], ['UR16e (6-DOF)', 'UR16eArm'], ['UR20 (6-DOF)', 'UR20Arm'],
  ['xArm6 (6-DOF)', 'XArm6Arm'], ['Lite 6 (6-DOF)', 'Lite6Arm'], ['e.DO (6-DOF)', 'EdoArm'], ['Gen3 Lite (6-DOF)', 'Gen3LiteArm'], ['M-710iC (6-DOF)', 'M710icArm'],
  ['SO-ARM100 (5-DOF)', 'SoArm100Arm'], ['Gen2 (6-DOF)', 'Gen2Arm'], ['PiPER (6-DOF)', 'PiperArm'], ['Z1 (6-DOF)', 'Z1Arm'], ['ViperX 300 (6-DOF)', 'Vx300sArm'],
  ['WidowX 250 (6-DOF)', 'Wx250sArm'], ['Koch v1.1 (5-DOF)', 'KochArm'], ['UR3 (6-DOF)', 'Ur3ClassicArm'], ['UR5 (6-DOF)', 'Ur5ClassicArm'], ['UR10 (6-DOF)', 'Ur10ClassicArm'],
  ['Generic (6-DOF)', 'GenericRobotArm'],
];

const propsOf = (element: Element): Record<string, unknown> => {
  const key = Object.keys(element).find(name => name.startsWith('__reactProps$'));
  return key ? (element as unknown as Record<string, Record<string, unknown>>)[key] : {};
};

function localMatrix(props: Record<string, unknown>): THREE.Matrix4 {
  const vector = (value: unknown, fallback: number) => value instanceof THREE.Vector3 ? value.clone() : Array.isArray(value) ? new THREE.Vector3(...(value as [number, number, number])) : new THREE.Vector3(fallback, fallback, fallback);
  const turn = new THREE.Quaternion();
  if (props.quaternion instanceof THREE.Quaternion) turn.copy(props.quaternion);
  else if (Array.isArray(props.quaternion)) turn.fromArray(props.quaternion as number[]);
  else if (props.rotation instanceof THREE.Euler) turn.setFromEuler(props.rotation);
  else if (Array.isArray(props.rotation)) turn.setFromEuler(new THREE.Euler(...(props.rotation as [number, number, number])));
  const scale = typeof props.scale === 'number' ? new THREE.Vector3(props.scale, props.scale, props.scale) : vector(props.scale, 1);
  return new THREE.Matrix4().compose(vector(props.position, 0), turn, scale);
}

// Groups between the one that carries the toolhead mount and the point the formula ends at: the gripper mesh placement of the two Interbotix arms,
// and on the generic arm the wrist roll stage past the wrist axis.
const PAST_THE_POINT: Partial<Record<RobotModel, number>> = { 'ViperX 300 (6-DOF)': 1, 'WidowX 250 (6-DOF)': 1, 'Generic (6-DOF)': 2 };

/** World position of the origin of the drawn group the formula ends at: the last joint (the wrist axis on the generic arm). */
function drawnFlange(container: HTMLElement, past: number): THREE.Vector3 {
  const marker = container.querySelector('[data-tool]');
  let joint = marker?.parentElement?.parentElement;
  for (let i = 0; i < past; i++) joint = joint?.parentElement;
  if (!joint) throw new Error('no toolhead in the drawing');
  const chain: Element[] = [];
  for (let element: Element | null = joint; element && element !== container; element = element.parentElement) chain.unshift(element);
  const world = new THREE.Matrix4();
  for (const element of chain) world.multiply(localMatrix(propsOf(element)));
  return new THREE.Vector3().setFromMatrixPosition(world);
}

const FRACTIONS: Array<[number, number, number]> = [[0, 0, 0], [0.3, 0, 0], [0, 0.25, 0], [0, 0, 0.25], [-0.2, 0.2, -0.3], [0.4, -0.15, 0.2]];

function offsets(model: RobotModel, name: string): THREE.Vector3[] {
  const Arm = ARMS[`../src/components/3d/${name}.tsx`].default ?? (ARMS[`../src/components/3d/${name}.tsx`][name] as ComponentType<{ robot: RobotState }>);
  return FRACTIONS.map(fraction => {
    const joints = { j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0 };
    (['j1', 'j2', 'j3'] as const).forEach((j, i) => { const [low, high] = jointLimitsFor(model, j); joints[j] = fraction[i] * Math.min(Math.abs(low), Math.abs(high), 180); });
    const { container } = render(createElement(Arm, { robot: { id: 1, model, joints, tool: 'none' } as unknown as RobotState }));
    const drawn = drawnFlange(container, PAST_THE_POINT[model] ?? 0);
    cleanup();
    const p = jointsToCartesianForModel(model, joints);
    // Robot millimetres to scene metres: x stays, z is up (scene y), y points to scene -z.
    return drawn.sub(new THREE.Vector3(p.x / 1000, p.z / 1000, -p.y / 1000));
  });
}

afterEach(cleanup);

describe('the position on screen is the position of the drawn arm', () => {
  it.each(MODELS)('%s: the drawn last joint and the formula differ only by the place of the base', (model, name) => {
    const all = offsets(model, name);
    const declared = sceneOffsetFor(model);
    for (const offset of all) expect(offset.distanceTo(new THREE.Vector3(...declared)) * 1000).toBeLessThan(2);
  });
});
