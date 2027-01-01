// =============================================================================
// HYDRA-UMC STUDIO - camera picture tickets: mediaTicket.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// An <img> or a video element cannot send an Authorization header, so the live streams and the saved photos and
// recordings of a server that sets HYDRA_UMC_CAMERA_AUTH=required are opened with a short-lived ticket in the address
// (`?ticket=...`, POST /api/camera/ticket). A server that does not issue tickets (older, or one that leaves the
// pictures open) answers 404/401: the address is then used as it is.
// =============================================================================

import { useEffect, useState } from 'react';
import { serverClient } from './serverClient';

/** Tickets live five minutes on the server; ask for a new one a little before. */
const REFRESH_MS = 4 * 60 * 1000;
/** A ticket that could not be renewed is asked for again after this. */
const RETRY_MS = 5 * 1000;
/** Tickets live this long on the server: the one held is dropped once it is this old. */
const LIFETIME_MS = 5 * 60 * 1000;

export function withTicket(url: string, ticket: string | null): string {
  if (!ticket) return url;
  return `${url}${url.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(ticket)}`;
}

/** The current camera ticket for this signed-in client, renewed before it expires; null when there is none (no session, or the server does not issue them). */
export function useMediaTicket(authToken: string | null): string | null {
  const [ticket, setTicket] = useState<string | null>(null);
  useEffect(() => {
    if (!authToken) { setTicket(null); return; }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let heldSince = 0;
    const ask = async () => {
      let next: string | null = null;
      let failed = false;
      try {
        const body = (await serverClient.postCameraTicket()) as unknown as { ticket?: unknown } | null;
        if (typeof body?.ticket === 'string') next = body.ticket;
      } catch (error) {
        // 401/404: a server that does not issue tickets. Anything else may pass.
        const status = (error as { status?: number } | null)?.status;
        failed = status !== 401 && status !== 404;
      }
      if (cancelled) return;
      if (next) {
        heldSince = Date.now();
        setTicket(next);
        timer = setTimeout(ask, REFRESH_MS);
        return;
      }
      if (!failed || Date.now() - heldSince >= LIFETIME_MS) setTicket(null);
      if (failed) timer = setTimeout(ask, RETRY_MS);
    };
    ask();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [authToken]);
  return ticket;
}
