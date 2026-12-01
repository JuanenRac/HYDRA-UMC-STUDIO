// =============================================================================
// HYDRA-UMC STUDIO - src/lib/useNextSteps.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Reads, for the next steps, what the server says about itself (one read shared by the button of the top bar and the start screen, kept for a minute),
// joins it with the fleet and keeps what the person hid in this browser.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFleet } from '../storeContexts';
import {
  badgeCount, evaluateAttention, evaluateSteps, hide, readHidden, restore, writeHidden,
  type AttentionItem, type HiddenMap, type NextStep, type NextStepId, type Hidden, type NextStepsInput,
} from './nextSteps';
import { panelCall } from './panelApi';
import { parseSelfUpdateStatus } from './selfUpdate';
import { totpApi } from './totpApi';
import { parseServerInfo, type ServerInfo } from './updatesView';
import { studioNotice } from './updateNotice';

interface ServerSnapshot { info: ServerInfo | null; secondFactorOn: boolean | null; studioLatest: string | null }

const FRESH_MS = 60_000;
let cached: { at: number; value: ServerSnapshot } | null = null;
let inflight: Promise<ServerSnapshot> | null = null;

async function readServer(): Promise<ServerSnapshot> {
  const [info, totp, update] = await Promise.all([
    panelCall(client => client.getHydraInfo(), parseServerInfo),
    totpApi.status(),
    panelCall(client => client.getAdminSelfUpdate(), parseSelfUpdateStatus),
  ]);
  return {
    info: info.ok ? info.value : null,
    secondFactorOn: totp.ok ? totp.value.enabled : null,
    studioLatest: update.ok ? (studioNotice(update.value, '')?.latest ?? null) : null,
  };
}

/** One read of the server, shared by everybody that asks within a minute (`force` asks again). */
export function loadServerSnapshot(force = false, now: () => number = Date.now): Promise<ServerSnapshot> {
  if (!force && cached && now() - cached.at < FRESH_MS) return Promise.resolve(cached.value);
  if (inflight) return inflight;
  inflight = readServer().then((value) => { cached = { at: now(), value }; return value; }).finally(() => { inflight = null; });
  return inflight;
}

/** For the tests: forget what was read. */
export function forgetServerSnapshot(): void {
  cached = null;
  inflight = null;
}

export interface NextStepsState {
  steps: NextStep[];
  attention: AttentionItem[];
  hidden: HiddenMap;
  /** What is still to do and asks for attention: the number on the button. */
  badge: number;
  loaded: boolean;
  refresh: () => void;
  hideStep: (id: NextStepId, kind: Hidden) => void;
  showStep: (id: NextStepId) => void;
}

/** `enabled` false (the embedded view of the phone app) reads nothing from the server. */
export function useNextSteps(enabled = true): NextStepsState {
  const { robots, cameras } = useFleet();
  const [server, setServer] = useState<ServerSnapshot | null>(null);
  const [hidden, setHidden] = useState<HiddenMap>(() => readHidden());

  const refresh = useCallback(() => {
    void loadServerSnapshot(true).then(setServer);
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    void loadServerSnapshot().then((value) => { if (alive) setServer(value); });
    return () => { alive = false; };
  }, [enabled]);

  const hideStep = useCallback((id: NextStepId, kind: Hidden) => {
    setHidden((map) => { const next = hide(map, id, kind, Date.now()); writeHidden(next); return next; });
  }, []);
  const showStep = useCallback((id: NextStepId) => {
    setHidden((map) => { const next = restore(map, id); writeHidden(next); return next; });
  }, []);

  return useMemo(() => {
    const info = server?.info ?? null;
    const input: NextStepsInput = {
      info,
      secondFactorOn: server?.secondFactorOn ?? null,
      // nothing is known until the server was read once, and a server that does not answer leaves the fleet lists as they are
      cameraCount: server ? cameras.filter((camera) => camera.assignedRobotId !== undefined).length : null,
      robotsOffline: server && info ? robots.filter((robot) => !robot.online).length : null,
      studioLatest: server?.studioLatest ?? null,
    };
    const steps = evaluateSteps(input);
    // before the first answer the list is not drawn as "to do": the server step would read as pending
    const attention = server ? evaluateAttention(input) : [];
    return { steps, attention, hidden, badge: server ? badgeCount(steps, attention, hidden, Date.now()) : 0, loaded: server !== null, refresh, hideStep, showStep };
  }, [server, robots, cameras, hidden, refresh, hideStep, showStep]);
}
