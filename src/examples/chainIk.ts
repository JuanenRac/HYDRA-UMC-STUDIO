// =============================================================================
// HYDRA-UMC STUDIO - position kinematics of a real joint chain: chainIk.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// One rule for every model that has its own chain (the same one HYDRA-UMC SUITE follows):
//  - the tool position is read from the chain itself, in the frame of the points of a Work: millimetres, Z up,
//    x = scene x, y = MINUS scene z (the scene of the drawing is Y up), z = scene y minus the height of the model;
//  - the inverse solves j1, j2 and j3 together against that same chain, never leaving the joint limits;
//  - it starts from the present posture and, among the postures that reach the target, takes the one that moves the
//    joints least.
// When nothing reaches the target the closest posture found is returned; callers measure how far it stays.
// =============================================================================

import { Vector3 } from 'three';
import type { KinematicsPoint } from './utils';

export type ChainLimits = Record<'j1' | 'j2' | 'j3' | 'j4' | 'j5' | 'j6', [number, number]>;

export const FREE_LIMITS: ChainLimits = {
  j1: [-180, 180], j2: [-180, 180], j3: [-180, 180], j4: [-180, 180], j5: [-180, 180], j6: [-180, 180],
};

/** Position of the tool in the scene (Y up, metres) for the first three joints, with the wrist at zero. */
export type SceneFk = (j1: number, j2: number, j3: number) => Vector3;

export interface ChainKinematics {
  jointsToCartesian(pt: KinematicsPoint): { x: number; y: number; z: number; a: number; b: number; c: number };
  cartesianToJoints(x: number, y: number, z: number, a: number, b: number, c: number, seed?: Partial<KinematicsPoint>): KinematicsPoint;
}

type Triple = [number, number, number];

const REACHED_MM = 0.01;
const DEG = Math.PI / 180;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The angle a whole number of turns from `value` inside [lo, hi] that is closest to `value`, clamped when none fits. */
function fitAngle(value: number, [lo, hi]: [number, number]): number {
  if (!Number.isFinite(value)) return clamp(0, lo, hi);
  if (value >= lo && value <= hi) return value;
  const shifted = value - 360 * Math.round((value - (lo + hi) / 2) / 360);
  return shifted >= lo && shifted <= hi ? shifted : clamp(value, lo, hi);
}

export function createChainKinematics(fk: SceneFk, zOffsetMm: number, limits: ChainLimits, home: Partial<KinematicsPoint> = {}): ChainKinematics {
  const range = [limits.j1, limits.j2, limits.j3];
  const homeQ: Triple = [home.j1 || 0, home.j2 || 0, home.j3 || 0];

  function position(q: Triple): Triple {
    const p = fk(q[0], q[1], q[2]);
    return [p.x * 1000, -p.z * 1000, p.y * 1000 - zOffsetMm];
  }

  const miss = (q: Triple, goal: Triple) => {
    const p = position(q);
    return Math.hypot(goal[0] - p[0], goal[1] - p[1], goal[2] - p[2]);
  };

  // Damped least squares from one starting posture; every step stays inside the limits.
  function descend(start: Triple, goal: Triple): { q: Triple; mm: number } {
    let q = start.map((v, i) => clamp(v, range[i][0], range[i][1])) as Triple;
    let mm = miss(q, goal);
    let damping = 1;
    let stalled = 0;
    for (let iter = 0; iter < 60 && mm > 1e-4; iter++) {
      const p = position(q);
      const e = [goal[0] - p[0], goal[1] - p[1], goal[2] - p[2]];
      const h = 0.01;
      const columns = [0, 1, 2].map((k) => {
        const probe = [...q] as Triple;
        probe[k] += h;
        const at = position(probe);
        return [(at[0] - p[0]) / h, (at[1] - p[1]) / h, (at[2] - p[2]) / h];
      });
      // (J^T J + damping^2 I) dq = J^T e, by Cramer's rule.
      const m = columns.map((ci, i) => columns.map((cj, j) => ci[0] * cj[0] + ci[1] * cj[1] + ci[2] * cj[2] + (i === j ? damping * damping : 0)));
      const v = columns.map((c) => c[0] * e[0] + c[1] * e[1] + c[2] * e[2]);
      const det3 = (a: number[][]) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
      const det = det3(m);
      if (!Number.isFinite(det) || Math.abs(det) < 1e-12) break;
      const dq = [0, 1, 2].map((k) => det3(m.map((row, r) => row.map((value, c) => (c === k ? v[r] : value)))) / det);
      const biggest = Math.max(...dq.map(Math.abs));
      const scale = biggest > 10 ? 10 / biggest : 1;
      const next = q.map((value, i) => clamp(value + dq[i] * scale, range[i][0], range[i][1])) as Triple;
      const nextMm = miss(next, goal);
      if (nextMm < mm) {
        const gain = mm - nextMm;
        q = next;
        mm = nextMm;
        damping = Math.max(0.01, damping / 3);
        stalled = gain < 1e-3 ? stalled + 1 : 0;
        if (gain < 1e-6 || stalled >= 3) break;
      } else {
        damping *= 4;
        if (damping > 1e4) break;
      }
    }
    return { q, mm };
  }

  const swing = (q: Triple, seed: Triple) => Math.max(...q.map((v, i) => Math.abs(v - seed[i])));

  // Postures spread over the whole travel and where each puts the tool: computed once per model, on first use.
  let table: { q: Triple; p: Triple }[] | null = null;

  function grid(): { q: Triple; p: Triple }[] {
    if (table) return table;
    const axes = range.map(([lo, hi]) => {
      const steps = clamp(Math.round((hi - lo) / 20), 4, 18);
      return Array.from({ length: steps + 1 }, (_, i) => lo + ((hi - lo) * i) / steps);
    });
    table = [];
    for (const a of axes[0]) for (const b of axes[1]) for (const c of axes[2]) table.push({ q: [a, b, c], p: position([a, b, c]) });
    return table;
  }

  function solve(goal: Triple, seed: Triple): Triple {
    const from = seed.map((v, i) => fitAngle(v, range[i])) as Triple;
    const first = descend(from, goal);
    // A posture that reaches the target close to the present one needs no search.
    if (first.mm < REACHED_MM && swing(first.q, from) <= 20) return first.q;

    const scored = grid().map(({ q, p }) => ({ q, mm: Math.hypot(goal[0] - p[0], goal[1] - p[1], goal[2] - p[2]) }));
    scored.sort((a, b) => a.mm - b.mm);
    // Starting points: the postures that land closest to the target, and among those that land near it the ones
    // closest to where the arm is. Each set is spread out, so the different ways of reaching it are all tried.
    const starts: Triple[] = [];
    const take = (list: { q: Triple }[], count: number) => {
      let added = 0;
      for (const { q } of list) {
        if (added >= count) break;
        if (starts.every((s) => swing(s, q) > 45)) {
          starts.push(q);
          added += 1;
        }
      }
    };
    take(scored, 6);
    take(scored.slice(0, 400).sort((a, b) => swing(a.q, from) - swing(b.q, from)), 6);
    const found = [first, ...starts.map((start) => descend(start, goal))];

    const reaching = found.filter((f) => f.mm < REACHED_MM);
    if (reaching.length > 0) return reaching.reduce((best, f) => (swing(f.q, from) < swing(best.q, from) ? f : best)).q;
    // Out of reach: the closest, and among equally close ones the one that moves least.
    const closest = Math.min(...found.map((f) => f.mm));
    return found.filter((f) => f.mm <= closest + 0.5).reduce((best, f) => (swing(f.q, from) < swing(best.q, from) ? f : best)).q;
  }

  return {
    jointsToCartesian(pt) {
      const [x, y, z] = position([pt.j1 || 0, pt.j2 || 0, pt.j3 || 0]);
      return { x, y, z, a: pt.j4 || 0, b: pt.j5 || 0, c: pt.j6 || 0 };
    },
    cartesianToJoints(x, y, z, a, b, c, seed) {
      const start: Triple = [seed?.j1 ?? homeQ[0], seed?.j2 ?? homeQ[1], seed?.j3 ?? homeQ[2]];
      const [j1, j2, j3] = solve([x, y, z], start);
      return { j1, j2, j3, j4: fitAngle(a || 0, limits.j4), j5: fitAngle(b || 0, limits.j5), j6: fitAngle(c || 0, limits.j6) };
    },
  };
}
