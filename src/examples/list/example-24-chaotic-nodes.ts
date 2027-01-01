// =============================================================================
// HYDRA-UMC STUDIO - React Component: example-24-chaotic-nodes.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

import type { KinematicsExample } from '../utils';
import { cartesianToJoints } from '../utils';

// A fixed seed: the points look scattered and are the same on every load, so what was looked at in simulation is what runs.
let seed = 24;
const scattered = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** Stores the Example configuration or state data. */
const example: KinematicsExample = {
  id: 'example-24-chaotic-nodes',
  name: 'Chaotic Nodes',
  points: Array.from({ length: 20 }, () => cartesianToJoints(
      200 - 40 + scattered() * 80,
      -40 + scattered() * 80,
      100 + scattered() * 50,
      -45 + scattered() * 90,
      -45 + scattered() * 90,
      -180 + scattered() * 360
  ))
};

export default example;
