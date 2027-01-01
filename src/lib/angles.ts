// =============================================================================
// HYDRA-UMC STUDIO - angle helpers: angles.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

// A joint does not take the short way round: an arm with a travel of -97 to 187 degrees goes from 170 to -90 back
// through 0, so the drawing moves straight from one value to the other.
export function lerpAngleDeg(current: number, target: number, t: number): number {
    return current + (target - current) * t;
}
