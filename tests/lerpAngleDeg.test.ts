// =============================================================================
// HYDRA-UMC STUDIO - tests/lerpAngleDeg.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================
import { describe, expect, it } from 'vitest';
import { lerpAngleDeg } from '../src/lib/angles';

describe('lerpAngleDeg', () => {
  // The drawing shows the sweep the arm will make: joint values are not angles on a circle.
  it.each([[170, -90], [187, -97], [179, -179], [350, 10]])('goes from %s to %s through the values in between', (from, to) => {
    expect(lerpAngleDeg(from, to, 0.5)).toBeCloseTo((from + to) / 2, 9);
    expect(lerpAngleDeg(from, to, 1)).toBeCloseTo(to, 9);
  });

  it('settles on the target, so the view stops repainting', () => {
    let at = 170;
    for (let i = 0; i < 200; i++) at = lerpAngleDeg(at, -90, 0.13);
    expect(Math.abs(at - -90)).toBeLessThan(0.01);
  });

  it('stays at the current value at t=0', () => {
    expect(lerpAngleDeg(45, 200, 0)).toBeCloseTo(45, 5);
  });
});
