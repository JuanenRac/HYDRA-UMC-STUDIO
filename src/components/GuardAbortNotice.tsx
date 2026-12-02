// =============================================================================
// HYDRA-UMC STUDIO - UI Component: GuardAbortNotice.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Why the trajectory guard of the server last refused or stopped the playback of this robot (read only). It shows nothing while the guard is off, while it has
// refused nothing, or while the answer cannot be read; it asks again when the playback of the robot starts or ends.
// =============================================================================

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { readGuardAbort, type GuardAbortCode, type GuardAbortReading } from '../lib/guardAbort';

export function GuardAbortNotice({ robotId, playing }: { robotId: number; playing: boolean }) {
  const { t } = useTranslation();
  const [reading, setReading] = useState<GuardAbortReading>({ state: 'off' });

  useEffect(() => {
    let alive = true;
    void readGuardAbort(robotId).then((next) => {
      if (alive) setReading(next);
    });
    return () => {
      alive = false;
    };
  }, [robotId, playing]);

  if (reading.state !== 'abort') return null;
  const { abort } = reading;
  const cause = (code: GuardAbortCode): string => {
    switch (code) {
      case 'not-finite': return t('guard_abort.code_not_finite');
      case 'joint-out-of-range': return t('guard_abort.code_joint_out_of_range');
      case 'position-out-of-range': return t('guard_abort.code_position_out_of_range');
      case 'start-too-far': return t('guard_abort.code_start_too_far');
      case 'step-too-large': return t('guard_abort.code_step_too_large');
      default: return t('guard_abort.code_point_unusable');
    }
  };
  const when = Number.isNaN(Date.parse(abort.at)) ? abort.at : new Date(abort.at).toLocaleString();
  return (
    <div role="status" data-testid="guard-abort-notice" title={abort.detail} className="mx-2 mt-2 flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-950/60 px-3 py-2 text-xs text-amber-200">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <div className="font-bold">{t('guard_abort.title')}</div>
        <div>{cause(abort.code)}</div>
        <div className="opacity-80">{t('guard_abort.point', { index: abort.index + 1 })} - {when}</div>
      </div>
    </div>
  );
}
