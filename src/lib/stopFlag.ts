// =============================================================================
// HYDRA-UMC STUDIO - lib/stopFlag.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// A global stop that has not been confirmed yet outlives the page: signing out reloads it, and the sign-in screen must still say that the
// robots may be moving.
// =============================================================================
const KEY = 'hydra.stop_unconfirmed';

const store = (): Storage | null => {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
};

export function markStopUnconfirmed(): void {
  try { store()?.setItem(KEY, '1'); } catch { /* a full or blocked storage must never stop a STOP */ }
}

export function clearStopUnconfirmed(): void {
  try { store()?.removeItem(KEY); } catch { /* same */ }
}

export function stopUnconfirmed(): boolean {
  try { return store()?.getItem(KEY) === '1'; } catch { return false; }
}
