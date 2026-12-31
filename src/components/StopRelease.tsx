// =============================================================================
// HYDRA-UMC STUDIO - UI Component: StopRelease.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// The release of the global STOP (POST /api/stop-all/release), offered only to an administrator while that stop is on,
// and only after a confirmation. It starts no movement. The physical emergency stop is released on the machine.
// =============================================================================

import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { serverClient } from '../lib/serverClient';
import { stopStateSnapshot, subscribeStopState } from '../lib/stopStateFeed';
import { useSession } from '../storeContexts';
import { ConfirmDialog } from './ConfirmDialog';

export function StopReleaseButton() {
  const { t } = useTranslation();
  const { isAdmin } = useSession();
  const snapshot = useSyncExternalStore(subscribeStopState, stopStateSnapshot);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!isAdmin || snapshot?.software !== 'stopped') return null;
  const release = async () => {
    setAsking(false);
    setFailed(false);
    try {
      await serverClient.postStopAllRelease();
    } catch {
      setFailed(true);
    }
  };
  return (
    <>
      <button
        type="button"
        data-testid="stop-release"
        onClick={() => setAsking(true)}
        title={t('stop_all.release_confirm')}
        className="rounded-full border border-amber-400 bg-amber-950 hover:bg-amber-900 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-200 shrink-0"
      >
        {t('stop_all.release')}
      </button>
      {failed && <span role="alert" className="text-xs font-bold text-rose-300 shrink-0">{t('stop_all.release_failed')}</span>}
      {asking && createPortal(
        <div className="fixed inset-0 z-[96]">
          <ConfirmDialog open message={t('stop_all.release_confirm')} danger onConfirm={() => { void release(); }} onCancel={() => setAsking(false)} />
        </div>,
        document.body,
      )}
    </>
  );
}
