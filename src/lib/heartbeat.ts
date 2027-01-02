// =============================================================================
// HYDRA-UMC STUDIO - Is the server still there: lib/heartbeat.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// A browser only learns that a WebSocket is gone when it is closed: a network that drops without closing leaves the screen
// green with old data. This asks the server for any answer at all; a gateway error or silence counts as no answer.
import { apiUrl } from './apiBase';

export const HEARTBEAT_MS = 10_000;
export const HEARTBEAT_TIMEOUT_MS = 5_000;
export const HEARTBEAT_MISSES = 2;

export async function serverAnswers(timeoutMs = HEARTBEAT_TIMEOUT_MS): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl('/api/health'), { cache: 'no-store', signal: abort.signal });
    return res.status < 502 || res.status > 504;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
