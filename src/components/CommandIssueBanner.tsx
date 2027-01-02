// =============================================================================
// HYDRA-UMC STUDIO - UI Component: CommandIssueBanner.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// What the interface says when a command did not do what the operator asked: a stop that never reached the server, a
// robot held by someone else, a jog step refused as too large - and when the first read of the settings was refused
// for lack of a session (the robots on screen are then the built-in sample). It stays until it is dismissed (a
// remark on an accepted command fades by itself), because a failed STOP is exactly the thing that must not scroll
// past unnoticed.
// =============================================================================

import { PointsProblemBanner } from './PointsProblemBanner';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertOctagon, X } from 'lucide-react';
import { armJog } from '../lib/accessApi';
import { currentServerOrigin, listenOnlyActiveFor } from '../lib/listenOnlyGuard';
import { useStudioPrefs } from '../lib/studioPrefs';
import { allowUncheckedModel } from '../lib/modelConfirm';
import { useCommandFeedback, useFleet, useServerStatus } from '../storeContexts';

export function CommandIssueBanner() {
  const { t } = useTranslation();
  const { commandIssue, dismissCommandIssue, emergencyStop } = useCommandFeedback();
  const { settingsLoadError } = useServerStatus();
  const { robots } = useFleet();
  const prefs = useStudioPrefs();
  const listenOnly = listenOnlyActiveFor(currentServerOrigin(), prefs);

  // A remark on a command the server accepted is information, not an alarm: it fades. Every failure stays.
  const fades = commandIssue?.code === 'warnings' || commandIssue?.code === 'temperature_limit';
  useEffect(() => {
    if (!commandIssue || !fades) return;
    const timer = setTimeout(dismissCommandIssue, 8000);
    return () => clearTimeout(timer);
  }, [commandIssue, fades, dismissCommandIssue]);

  const robotsLabel = commandIssue
    ? commandIssue.robotIds.map((id) => robots.find((r) => r.id === id)?.name ?? `#${id}`).join(', ')
    : '';

  return (
    <div className="fixed top-[4.5rem] inset-x-0 z-[100] flex flex-col items-center gap-1 p-2 pointer-events-none">
      <PointsProblemBanner />
      {listenOnly && (
        <div role="status" data-testid="listen-only-banner" className="pointer-events-auto max-w-3xl w-full rounded-lg border border-amber-500/50 bg-amber-950/95 text-amber-200 text-xs font-bold px-4 py-2 shadow-2xl">
          {t('prefs.listen_only_banner')}
        </div>
      )}
      {settingsLoadError === 'login_required' && (
        <div role="status" className="pointer-events-auto max-w-3xl w-full rounded-lg border border-amber-500/50 bg-amber-950/95 text-amber-200 text-xs font-bold px-4 py-2 shadow-2xl">
          {t('command_issue.login_required')}
        </div>
      )}
      {commandIssue && (
        <div
          role="alert"
          aria-live="assertive"
          className={
            'pointer-events-auto max-w-3xl w-full rounded-lg border px-4 py-3 shadow-2xl flex items-start gap-3 ' +
            (commandIssue.code === 'warnings' || commandIssue.code === 'temperature_limit' || commandIssue.code === 'sim_blocked' || commandIssue.code === 'model_unchecked' || commandIssue.code === 'listen_only' || commandIssue.code === 'server_read_only' || commandIssue.code === 'settings_admin_only'
              ? 'border-amber-500/50 bg-amber-950/95 text-amber-100'
              : 'border-rose-500 bg-rose-950/95 text-rose-100')
          }
        >
          <AlertOctagon size={20} className="shrink-0 mt-0.5" />
          <div className="flex-1 text-xs leading-relaxed">
            <div className="font-black uppercase tracking-widest">{t('command_issue.title')}</div>
            <div className="font-bold">
              {t(`command_issue.${commandIssue.code}`, {
                command: commandIssue.command,
                robots: robotsLabel,
                detail: commandIssue.detail ?? '',
              })}
            </div>
            {commandIssue.code === 'jog_not_armed' && commandIssue.robotIds.length > 0 && (
              <button title={t('tips.ci_rearm')}
                type="button"
                data-testid="arm-from-banner"
                onClick={() => {
                  const robotId = commandIssue.robotIds[0];
                  void armJog(robotId, true).then(({ result }) => { if (result.ok) dismissCommandIssue(); });
                }}
                className="mt-2 px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase tracking-widest"
              >
                {t('command_issue.arm_jog')}
              </button>
            )}
            {commandIssue.code === 'model_unchecked' && (
              <button title={t('tips.mc_allow')}
                type="button"
                data-testid="allow-unchecked-model"
                onClick={() => {
                  for (const id of commandIssue.robotIds) {
                    const model = robots.find((r) => r.id === id)?.model;
                    if (model) allowUncheckedModel(id, model);
                  }
                  dismissCommandIssue();
                }}
                className="mt-2 px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase tracking-widest"
              >
                {t('command_issue.allow_model')}
              </button>
            )}
            {commandIssue.code === 'estop_failed' && (
              <button title={t('tips.ci_estop')}
                type="button"
                onClick={() => { void emergencyStop(); }}
                className="mt-2 px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-black uppercase tracking-widest"
              >
                {t('command_issue.retry_estop')}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={dismissCommandIssue}
            title={t('command_issue.dismiss')}
            aria-label={t('command_issue.dismiss')}
            className="shrink-0 p-1 rounded hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
