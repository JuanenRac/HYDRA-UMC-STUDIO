// =============================================================================
// HYDRA-UMC STUDIO - UI Component: PointsProblemBanner.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Says which robots have a points file the server could not use, so an empty list of points is not taken for one
// that was never recorded. It stays until it is closed or the file is fine again.
// =============================================================================

import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertOctagon, X } from 'lucide-react';
import { pointsProblemsSnapshot, subscribePointsProblems, type PointsProblem } from '../lib/pointsProblemsFeed';
import { useFleet } from '../storeContexts';

export function PointsProblemBanner() {
  const { t } = useTranslation();
  const problems = useSyncExternalStore(subscribePointsProblems, pointsProblemsSnapshot);
  const { controllers } = useFleet();
  const [closed, setClosed] = useState<PointsProblem[] | null>(null);
  if (problems.length === 0 || closed === problems) return null;

  const robotOf = (p: PointsProblem) => controllers?.find((c) => c.id === p.controllerId)?.robots.find((r) => r.id === p.robotId);
  // New points recorded for a robot with a damaged file replace what was lost: nothing more to say about it.
  const lines = (['damaged', 'unreadable'] as const).map((kind) => ({
    kind,
    names: problems
      .filter((p) => p.kind === kind && !(kind === 'damaged' && (robotOf(p)?.recordedPoints.length ?? 0) > 0))
      .map((p) => robotOf(p)?.name ?? `#${p.robotId}`),
  })).filter((line) => line.names.length > 0);
  if (lines.length === 0) return null;

  return (
    <div role="alert" data-testid="points-problem-banner" className="pointer-events-auto max-w-3xl w-full rounded-lg border border-rose-500 bg-rose-950/95 text-rose-100 px-4 py-3 shadow-2xl flex items-start gap-3">
      <AlertOctagon size={20} className="shrink-0 mt-0.5" />
      <div className="flex-1 text-xs font-bold leading-relaxed">
        {lines.map((line) => <div key={line.kind}>{t(`command_issue.points_${line.kind}`, { robots: line.names.join(', ') })}</div>)}
      </div>
      <button type="button" onClick={() => setClosed(problems)} title={t('command_issue.dismiss')} aria-label={t('command_issue.dismiss')} className="shrink-0 p-1 rounded hover:bg-white/10">
        <X size={16} />
      </button>
    </div>
  );
}
