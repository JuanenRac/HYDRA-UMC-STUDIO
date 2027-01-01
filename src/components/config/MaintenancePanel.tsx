// =============================================================================
// HYDRA-UMC STUDIO - System Configuration Dialog, updates: components/config/MaintenancePanel.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Versions and maintenance of the programs installed on the machine, on the routes of the server under /api/admin/maintenance: for each program the release in use,
// the earlier one it keeps and the last thing that happened, then three actions: install a package that is already in the packages folder of the server, go back to
// the earlier release, and clean up the old releases. It only looks until the person allows applying in the section "HYDRA-UMC updates" (the same switch, off by
// default); even then every action asks for a confirmation that names what it does, and the password (and the code) again when the server asks for a recent sign-in.
// While the routes are off on the server the panel says so and offers nothing.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Wrench, RefreshCw, Download, Undo2, Trash2 } from 'lucide-react';
import { failureKey as panelFailureKey, panelCall, type PanelFailure } from '../../lib/panelApi';
import { useStudioPrefs } from '../../lib/studioPrefs';
import { UpdateProofFields, useUpdateProof } from './UpdateProof';
import { ManifestFlashSwitch } from './ManifestFlashSwitch';
import { OperatorPinCard } from './OperatorPinCard';
import { RunningRobotsWarning, useRunningRobots } from '../../hooks/useRunningRobots';
import {
  KEEP_DEFAULT, KEEP_MAX, KEEP_MIN, clampKeep, eventKey, lastEvent, parseMaintenanceStatus, runMaintenance, validPackage,
  type MaintenanceComponent, type MaintenanceRequest, type MaintenanceResult,
} from '../../lib/maintenance';

type Done = { action: MaintenanceRequest['action']; subject: string };

export function MaintenancePanel() {
  const blocked = useRunningRobots();
  const { t } = useTranslation();
  const prefs = useStudioPrefs();
  const [programs, setPrograms] = useState<MaintenanceComponent[] | null>(null);
  const [failure, setFailure] = useState<PanelFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [keep, setKeep] = useState(String(KEEP_DEFAULT));
  const [packageName, setPackageName] = useState('');
  const [allowDowngrade, setAllowDowngrade] = useState(false);
  const [pending, setPending] = useState<MaintenanceRequest | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const proof = useUpdateProof();
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    setBusy(true);
    const result = await panelCall(client => client.getAdminMaintenanceStatus(), parseMaintenanceStatus);
    if (!alive.current) return;
    if (result.ok) { setPrograms(result.value); setFailure(null); } else { setPrograms(null); setFailure(result.failure); }
    setBusy(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const canApply = prefs.selfUpdateApply && programs !== null && !running;
  const keepNumber = clampKeep(keep);
  const subjectOf = (request: MaintenanceRequest): string => (request.action === 'install' ? request.package : request.component);
  const describe = (request: MaintenanceRequest): string => {
    if (request.action === 'install') return t(request.allowDowngrade ? 'maint.confirm_install_downgrade' : 'maint.confirm_install', { package: request.package });
    if (request.action === 'rollback') return t('maint.confirm_rollback', { program: request.component });
    return t('maint.confirm_prune', { program: request.component, keep: request.keep });
  };

  const explain = (result: Extract<MaintenanceResult, { ok: false }>): string => {
    const base = t(`maint.start_${result.reason}`);
    return result.message && (result.reason === 'failed' || result.reason === 'refused' || result.reason === 'timed_out') ? `${base} ${result.message}` : base;
  };

  const confirm = async () => {
    if (!pending) return;
    const request = pending;
    setMessage(null);
    // the proof of a recent sign-in the server asks before it changes anything: the password (and the code) again, kept in the dialog until it is right
    const proven = await proof.prove();
    if (!alive.current) return;
    if (!proven.ok) { setMessage(t(`guard.reauth_${proven.reason}`)); return; }
    setPending(null);
    proof.clear();
    setRunning(true);
    setDone(null);
    const result = await runMaintenance(request);
    if (!alive.current) return;
    setRunning(false);
    if (!result.ok) {
      if (result.reason === 'reauth' || result.reason === 'second_factor' || result.reason === 'second_factor_missing') {
        proof.reveal(result.reason);
        if (result.reason !== 'second_factor_missing') setPending(request);
        setMessage(t(`guard.start_${result.reason}`));
        return;
      }
      setMessage(explain(result));
      // a tool that ran and failed may still have changed the state (an install that was put back): look again
      if (result.reason === 'failed' || result.reason === 'timed_out' || result.reason === 'network') void load();
      return;
    }
    setDone({ action: request.action, subject: subjectOf(request) });
    await load();
  };

  const versionText = (release: { version: string | null } | null) => release?.version ?? '-';
  const installable = validPackage(packageName.trim());

  return (
    <section className="space-y-4" data-testid="maint-panel">
      <div>
        <h3 className="text-sm font-black text-sky-400 uppercase tracking-widest border-b border-slate-800 pb-2 flex items-center gap-2"><Wrench size={16} /> {t('maint.title')}</h3>
        <p className="text-[10px] text-slate-600 leading-relaxed pt-2">{t('maint.intro')}</p>
      </div>

      {failure && <p role="alert" data-testid="maint-error" className="text-xs text-amber-400">{failure === 'unsupported' ? t('maint.unsupported') : t(panelFailureKey(failure))}</p>}

      {programs && (
        <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{t('maint.programs')}</span>
            <button title={t('tips.mt_refresh')} type="button" data-testid="maint-refresh" onClick={() => void load()} disabled={busy || running} className="flex items-center gap-1 text-[10px] text-sky-400 disabled:opacity-40"><RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> {t('maint.refresh')}</button>
          </div>
          {programs.length === 0 && <p data-testid="maint-empty" className="p-4 text-xs text-slate-500">{t('maint.none_found')}</p>}
          {programs.length > 0 && (
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[9px] uppercase tracking-widest text-slate-600"><th className="px-4 py-2">{t('maint.col_program')}</th><th className="px-4 py-2">{t('maint.col_current')}</th><th className="px-4 py-2">{t('maint.col_previous')}</th><th className="px-4 py-2">{t('maint.col_last')}</th><th className="px-4 py-2" /></tr></thead>
              <tbody>
                {programs.map((program) => {
                  const last = lastEvent(program);
                  return (
                    <tr key={program.name} data-testid="maint-row" className="border-t border-slate-800 text-slate-300">
                      <td className="px-4 py-2 font-mono">{program.name}</td>
                      <td className="px-4 py-2 font-mono" data-testid={`maint-current-${program.name}`}>{versionText(program.current)}</td>
                      <td className="px-4 py-2 font-mono text-slate-500" data-testid={`maint-previous-${program.name}`}>{versionText(program.previous)}</td>
                      <td className="px-4 py-2 text-slate-500" data-testid={`maint-last-${program.name}`}>{last ? t(`maint.event_${eventKey(last.event)}`, { version: last.version ?? '?', at: last.at ?? '?' }) : '-'}{last?.reason ? <span className="block text-[9px] font-mono text-slate-600">{last.reason}</span> : null}</td>
                      <td className="px-4 py-2 text-right space-x-2 whitespace-nowrap">
                        <button title={t('tips.mt_rollback')} type="button" data-testid={`maint-rollback-${program.name}`} disabled={!canApply || program.previous === null} onClick={() => setPending({ action: 'rollback', component: program.name })} className="inline-flex items-center gap-1 text-[10px] text-slate-400 disabled:opacity-30"><Undo2 size={12} /> {t('maint.rollback')}</button>
                        <button title={t('tips.mt_prune')} type="button" data-testid={`maint-prune-${program.name}`} disabled={!canApply} onClick={() => setPending({ action: 'prune', component: program.name, keep: keepNumber })} className="inline-flex items-center gap-1 text-[10px] text-slate-400 disabled:opacity-30"><Trash2 size={12} /> {t('maint.prune')}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="px-4 py-2 border-t border-slate-800 text-[10px] text-slate-600" data-testid="maint-mode">{prefs.selfUpdateApply ? t('maint.mode_apply') : t('maint.mode_check_only')}</p>
        </div>
      )}

      {programs && (
        <div className="bg-slate-950 rounded-xl border border-slate-800 p-4 space-y-3">
          <label className="block text-[10px] text-slate-400">{t('maint.keep_label')}
            <input title={t('tips.mt_keep')} type="number" min={KEEP_MIN} max={KEEP_MAX} step={1} value={keep} data-testid="maint-keep" onChange={(event) => setKeep(event.target.value)} className="mt-1 block w-24 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200" />
            <span className="block text-[9px] text-slate-600 pt-1">{t('maint.keep_hint', { min: KEEP_MIN, max: KEEP_MAX })}</span>
          </label>
          <div className="border-t border-slate-800 pt-3 space-y-2">
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">{t('maint.install_title')}</div>
            <p className="text-[10px] text-slate-600 leading-relaxed">{t('maint.install_hint')}</p>
            <label className="block text-[10px] text-slate-400">{t('maint.package_label')}
              <input title={t('tips.mt_package')} type="text" value={packageName} maxLength={128} autoComplete="off" spellCheck={false} placeholder={t('maint.package_placeholder')} data-testid="maint-package" onChange={(event) => setPackageName(event.target.value)} className="mt-1 block w-72 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono text-slate-200" />
            </label>
            <label className="flex items-center gap-2 text-[10px] text-slate-400"><input title={t('tips.mt_downgrade')} type="checkbox" data-testid="maint-downgrade" checked={allowDowngrade} onChange={(event) => setAllowDowngrade(event.target.checked)} /> {t('maint.allow_downgrade')}</label>
            {packageName.trim() !== '' && !installable && <p data-testid="maint-package-invalid" className="text-[10px] text-amber-400">{t('maint.package_invalid')}</p>}
            <button title={t('tips.mt_install')} type="button" data-testid="maint-install" disabled={!canApply || !installable} onClick={() => setPending({ action: 'install', package: packageName.trim(), allowDowngrade })} className="inline-flex items-center gap-1 text-[10px] text-sky-400 disabled:opacity-30"><Download size={12} /> {t('maint.install')}</button>
          </div>
        </div>
      )}

      {pending && (
        <div role="alertdialog" aria-label={t('maint.confirm_title')} data-testid="maint-confirm" className="border border-amber-500/40 rounded-xl p-4 space-y-3 bg-slate-950">
          <p className="text-xs text-slate-200">{describe(pending)}</p>
          <p className="text-[10px] text-slate-500">{t('maint.confirm_note')}</p>
          {pending.action !== 'prune' && <RunningRobotsWarning names={blocked} />}
          <UpdateProofFields needs={proof.needs} proof={proof.proof} onChange={proof.setProof} prefix="maint" />
          <div className="flex gap-3">
            <button title={t('tips.mt_yes')} type="button" data-testid="maint-confirm-yes" disabled={!proof.ready || running || (pending.action !== 'prune' && blocked.length > 0)} onClick={() => void confirm()} className="px-3 py-1 rounded bg-sky-600 text-white text-xs disabled:opacity-40">{t('maint.confirm_yes')}</button>
            <button title={t('tips.mt_no')} type="button" data-testid="maint-confirm-no" onClick={() => setPending(null)} className="px-3 py-1 rounded border border-slate-700 text-slate-300 text-xs">{t('maint.confirm_no')}</button>
          </div>
        </div>
      )}

      {running && <p role="status" data-testid="maint-running" className="text-xs text-slate-400">{t('maint.running')}</p>}
      {message && <p role="alert" data-testid="maint-message" className="text-xs text-amber-400">{message}</p>}
      {done && <p role="status" data-testid="maint-done" className="text-xs text-emerald-400">{t(`maint.done_${done.action}`, { subject: done.subject })}</p>}

      <ManifestFlashSwitch />
      <OperatorPinCard />
    </section>
  );
}
