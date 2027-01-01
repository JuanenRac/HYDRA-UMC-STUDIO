// =============================================================================
// HYDRA-UMC STUDIO - lib/studioVersion.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The version of this STUDIO as published: the one of the project manifest. package.json only holds three numbers, so two different builds
// could read the same there.
// =============================================================================
import manifest from '../../hydra-umc.project.json';

export const STUDIO_VERSION: string = manifest.version;
