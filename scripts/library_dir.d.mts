// =============================================================================
// HYDRA-UMC STUDIO - scripts/library_dir.d.mts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Types of scripts/library_dir.mjs for the Vite config and the tests (the script itself stays plain JavaScript).
export const LIBRARY_DIR_ENV: string;
export function sharedDir(env?: Record<string, string | undefined>): string | null;
export function meshRoot(fallback: string, env?: Record<string, string | undefined>): string;
export function resolveModelFile(root: string, requestPath: string): string | null;
