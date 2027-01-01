// =============================================================================
// HYDRA-UMC STUDIO - System Configuration Dialog, updates: components/config/BundleUpdatePanel.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Updating the device from a signed file chosen on this computer, with no GitHub. The file is sent, the device checks its signature and shows each program with the
// version installed, the version in the file and what changes; nothing is installed until the administrator presses Install and confirms. An older version says so and
// asks for the password again. When something does not come up healthy the device goes back by itself and this panel says so, also after coming back later.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, PackageOpen, Upload } from 'lucide-react';
import { errorKey, followFleet, reasonKey, refusalKey, runActive } from '../../lib/fleetUpdate';
import { useStudioPrefs } from '../../lib/studioPrefs';
import { bundleRefusalKey, followBundle, installBundle, megabytes, readBundle, uploadBundle, type BundleStatus } from '../../lib/updateBundle';
import { PasswordInput } from '../PasswordInput';
import { UpdateProofFields, useUpdateProof } from './UpdateProof';
import { RunningRobotsWarning, useRunningRobots } from '../../hooks/useRunningRobots';

const RELOAD_AFTER_MS = 5000;

/** The times are the ones of a person waiting for a machine; a test passes shorter ones. */
export interface BundleUpdatePanelTimes { pollMs?: number; silenceMs?: number; reloadMs?: number }

export function BundleUpdatePanel({ pollMs, silenceMs, reloadMs }: BundleUpdatePanelTimes = {}) {
  const blocked = useRunningRobots();
  const { t } = useTranslation();
  const prefs = useStudioPrefs();
  const [status, setStatus] = useState<BundleStatus | null>(null);
  const [unavailable, setUnavailable] = useState<'off' | 'forbidden' | 'wait' | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ text: string; detail: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [silent, setSilent] = useState<number | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [serverUpdated, setServerUpdated] = useState(false);
  const proof = useUpdateProof();
  const following = useRef(false);
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const follow = useCallback(async (withServer: boolean) => {
    if (following.current) return;
    following.current = true;
    setGaveUp(false);
    const end = await followFleet({
      read: followBundle, cancelled: () => !alive.current, intervalMs: pollMs, silenceLimitMs: silenceMs,
      onStatus: (next) => { if (alive.current) { setStatus((now) => ({ maxBytes: now?.maxBytes ?? 0, busy: next.busy, report: next.report })); setSilent(null); } },
      onWaiting: (seconds) => { if (alive.current) setSilent(seconds); },
    });
    following.current = false;
    if (!alive.current) return;
    if (end.kind === 'silent') { setGaveUp(true); return; }
    setSilent(null);
    if (end.kind === 'ended' && withServer && end.status.report?.state === 'done') setServerUpdated(true);
  }, [pollMs, silenceMs]);

  const load = useCallback(async () => {
    const seen = await readBundle();
    if (!alive.current) return;
    if (seen.kind !== 'status') { setUnavailable(seen.kind); return; }
    setUnavailable(null); setGaveUp(false); setSilent(null); setStatus(seen.status);
    if (runActive(seen.status.report)) void follow(seen.status.report?.services.some((row) => row.name === 'server' && row.action === 'update') ?? false);
  }, [follow]);

  useEffect(() => { void load(); }, [load]);

  // The server was updated: the page loads the new Studio.
  useEffect(() => {
    if (!serverUpdated) return;
    const timer = window.setTimeout(() => window.location.reload(), reloadMs ?? RELOAD_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [serverUpdated, reloadMs]);

  const report = status?.report ?? null;
  const running = runActive(report);
  const todo = report?.mode === 'plan' ? report.services.filter((row) => row.action === 'update') : [];
  const downgrade = report?.bundle?.downgrade === true;
  const canInstall = prefs.selfUpdateApply && !running && !uploading && todo.length > 0 && Boolean(report?.planId);
  const needsCode = report?.totpRequired === true;
  const tooLarge = Boolean(file && status && status.maxBytes > 0 && file.size > status.maxBytes);

  const send = async () => {
    if (!file) return;
    setUploading(true); setMessage(null); setConfirming(false);
    const result = await uploadBundle(file);
    if (!alive.current) return;
    setUploading(false);
    if (result.ok) { setStatus(result.status); return; }
    setMessage({ text: t(bundleRefusalKey(result.reason)), detail: result.detail });
  };

  const forget = () => { setCode(''); setPassword(''); proof.clear(); };

  const install = async () => {
    if (!report?.planId) return;
    setMessage(null);
    // the proof of a recent sign-in the server asks before it applies
    const proven = await proof.prove();
    if (!alive.current) return;
    if (!proven.ok) { setMessage({ text: t(`guard.reauth_${proven.reason}`), detail: '' }); return; }
    const withServer = todo.some((row) => row.name === 'server');
    const result = await installBundle({ planId: report.planId, code: needsCode ? code : undefined, password: downgrade ? password : undefined });
    if (!alive.current) return;
    if (!result.ok) {
      if (result.reason === 'reauth' || result.reason === 'second_factor' || result.reason === 'second_factor_missing') {
        proof.reveal(result.reason);
        setMessage({ text: t(`guard.start_${result.reason}`), detail: '' });
        return;
      }
      setMessage({ text: t(bundleRefusalKey(result.reason)), detail: result.detail });
      return;
    }
    setConfirming(false); forget();
    setStatus(result.status);
    void follow(withServer);
  };

  const failed = report?.state === 'failed';

  return (
    <section className="space-y-4" data-testid="bundle-panel">
      <div>
        <h3 className="text-sm font-black text-sky-400 uppercase tracking-widest border-b border-slate-800 pb-2 flex items-center gap-2"><PackageOpen size={16} /> {t('bundle.title')}</h3>
        <p className="text-[10px] text-slate-600 leading-relaxed pt-2">{t('bundle.intro')}</p>
      </div>

      {unavailable && <p role="status" data-testid="bundle-unavailable" className="text-xs text-slate-500">{t(unavailable === 'off' ? 'bundle.off' : unavailable === 'forbidden' ? 'bundle.refused_forbidden' : 'bundle.refused_network')}</p>}

      {status && !unavailable && (
        <div className="bg-slate-950 rounded-xl border border-slate-800 p-4 space-y-3">
          <label className="block text-[10px] text-slate-400">{t('bundle.choose', { max: megabytes(status.maxBytes) })}
            <input title={t('tips.bu_file')} type="file" accept=".tar" data-testid="bundle-file" disabled={uploading || running} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(null); }} className="mt-1 block text-xs text-slate-300" />
          </label>
          {tooLarge && <p role="alert" data-testid="bundle-too-large" className="text-[10px] text-amber-400">{t('bundle.refused_bundle_too_large')}</p>}
          <button title={t('tips.bu_upload')} type="button" data-testid="bundle-upload" disabled={!file || tooLarge || uploading || running || status.busy} onClick={() => void send()} className="flex items-center gap-1 text-[10px] text-sky-400 disabled:opacity-40"><Upload size={12} /> {uploading ? t('bundle.uploading') : t('bundle.upload')}</button>
        </div>
      )}

      {report && !unavailable && (
        <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden" data-testid="bundle-report">
          {report.bundle?.name && <p className="px-4 py-3 border-b border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400" data-testid="bundle-name">{t('bundle.name', { name: report.bundle.name })}</p>}
          {report.error && !failed && <p role="alert" className="px-4 py-2 text-[10px] text-amber-400" data-testid="bundle-refused">{t(refusalKey(report.error) ?? bundleRefusalKey(report.error))}</p>}
          {downgrade && report.mode === 'plan' && <p role="alert" className="px-4 py-2 text-xs text-amber-400" data-testid="bundle-downgrade">{t('bundle.downgrade_warning')}</p>}
          {report.services.length > 0 && (
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[9px] uppercase tracking-widest text-slate-600"><th className="px-4 py-2">{t('fleet.col_program')}</th><th className="px-4 py-2">{t('fleet.col_installed')}</th><th className="px-4 py-2">{t('bundle.col_new')}</th><th className="px-4 py-2">{t('bundle.col_changes')}</th><th className="px-4 py-2">{t('fleet.col_progress')}</th></tr></thead>
              <tbody>
                {report.services.map((row) => (
                  <tr key={row.name} data-testid="bundle-row" data-state={row.state} className="border-t border-slate-800 text-slate-300 align-top">
                    <td className="px-4 py-2 font-mono">{row.name}</td>
                    <td className="px-4 py-2 font-mono">{row.installed ?? '-'}</td>
                    <td className="px-4 py-2 font-mono">{row.latest ?? '-'}{row.downgrade && <span className="block text-[9px] text-amber-400" data-testid={`bundle-older-${row.name}`}>{t('bundle.older')}</span>}{reasonKey(row.reason) && !row.downgrade && <span className="block text-[9px] text-slate-500">{t(reasonKey(row.reason) as string)}</span>}</td>
                    <td className="px-4 py-2">
                      {row.changes && row.changes.length > 0
                        ? <details><summary title={t('tips.bu_changes')} className="cursor-pointer text-[10px] text-sky-400">{t('bundle.changes_count', { count: row.changes.length })}</summary><ul className="list-disc pl-4 text-[10px] text-slate-400 max-w-md">{row.changes.map((line, index) => <li key={index}>{line}</li>)}</ul></details>
                        : <span className="text-[10px] text-slate-600">{t('bundle.no_changes')}</span>}
                    </td>
                    <td className="px-4 py-2" data-testid={`bundle-progress-${row.name}`}>
                      <div className={row.state === 'failed' || row.state === 'rolled_back' ? 'text-red-400' : row.state === 'done' ? 'text-emerald-400' : 'text-slate-400'}>{row.error ? t(errorKey(row.error), { free: '?', need: '?' }) : report.mode === 'plan' ? t(`fleet.action_${row.action}`) : t(`fleet.state_${row.state}`)}</div>
                      {row.error && row.detail && <div className="text-[9px] font-mono text-slate-500 break-all max-w-xs">{row.detail}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {report.mode === 'plan' && todo.length === 0 && report.services.length > 0 && <p className="px-4 py-2 border-t border-slate-800 text-[10px] text-slate-500" data-testid="bundle-nothing">{t('bundle.refused_nothing_to_install')}</p>}
          {report.mode === 'plan' && todo.length > 0 && (
            <div className="px-4 py-3 border-t border-slate-800">
              <button title={t('tips.bu_install')} type="button" data-testid="bundle-install" disabled={!canInstall} onClick={() => { forget(); setMessage(null); setConfirming(true); }} className="flex items-center gap-1 px-3 py-1 rounded bg-sky-600 text-white text-xs disabled:opacity-40"><Download size={12} /> {t('bundle.install')}</button>
              {!prefs.selfUpdateApply && <p className="pt-2 text-[10px] text-slate-600" data-testid="bundle-check-only">{t('fleet.mode_check_only')}</p>}
            </div>
          )}
        </div>
      )}

      {confirming && report && (
        <div role="alertdialog" aria-label={t('bundle.install')} data-testid="bundle-confirm" className="border border-amber-500/40 rounded-xl p-4 space-y-3 bg-slate-950">
          <p className="text-xs text-slate-200">{t('bundle.confirm_body', { names: todo.map((row) => `${row.name} ${row.installed ?? '-'} -> ${row.latest}`).join(', ') })}</p>
          {todo.some((row) => row.name === 'server') && <p className="text-[10px] text-slate-500">{t('fleet.confirm_server')}</p>}
          <RunningRobotsWarning names={blocked} />
          {downgrade && (
            <>
              <p className="text-xs text-amber-400">{t('bundle.downgrade_warning')}</p>
              <label className="block text-[10px] text-slate-400">{t('bundle.password_again')}
                <PasswordInput value={password} autoComplete="current-password" data-testid="bundle-password" wrapperClassName="w-48" className="mt-1 block w-48 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200" onChange={(event) => setPassword(event.target.value)} />
              </label>
            </>
          )}
          {needsCode && (
            <label className="block text-[10px] text-slate-400">{t('fleet.code_label')}
              <input title={t('tips.tp_code')} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} data-testid="bundle-code" onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ''))} className="mt-1 block w-32 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-sm text-slate-200" />
            </label>
          )}
          <UpdateProofFields needs={proof.needs} proof={proof.proof} onChange={proof.setProof} prefix="bundle" />
          <div className="flex gap-3">
            <button title={t('tips.bu_confirm')} type="button" data-testid="bundle-confirm-yes" disabled={(needsCode && code.length !== 6) || (downgrade && !password) || !proof.ready || blocked.length > 0} onClick={() => void install()} className="px-3 py-1 rounded bg-sky-600 text-white text-xs disabled:opacity-40">{t('bundle.install')}</button>
            <button title={t('tips.mt_no')} type="button" data-testid="bundle-confirm-no" onClick={() => { setConfirming(false); forget(); }} className="px-3 py-1 rounded border border-slate-700 text-slate-300 text-xs">{t('fleet.confirm_no')}</button>
          </div>
        </div>
      )}

      {message && <p role="alert" data-testid="bundle-message" className="text-xs text-amber-400">{message.text}{message.detail && <span className="block font-mono text-[9px] text-slate-500">{message.detail}</span>}</p>}
      {running && <p className="text-xs text-sky-400" role="status" data-testid="bundle-running">{t('fleet.run_running')}</p>}
      {report?.state === 'done' && <p className="text-xs text-emerald-400" role="status" data-testid="bundle-done">{t('bundle.done')}</p>}
      {failed && (
        <p role="alert" className="text-xs text-red-400 border border-red-500/40 rounded-xl p-3" data-testid="bundle-failed">
          {t(report?.bundle?.rolledBack ? 'bundle.rolled_back' : 'bundle.rollback_failed', { name: report?.stoppedAt ?? '' })}
          {report?.bundle?.detail && <span className="block font-mono text-[9px] text-slate-500">{report.bundle.detail}</span>}
        </p>
      )}
      {silent !== null && running && !gaveUp && <p className="text-xs text-amber-400" role="status" data-testid="bundle-waiting">{t('fleet.waiting', { seconds: silent })}</p>}
      {gaveUp && <p className="text-xs text-amber-400" role="alert" data-testid="bundle-gaveup">{t('fleet.gave_up')} <button title={t('tips.su_look')} type="button" className="underline" onClick={() => void load()}>{t('fleet.look_again')}</button></p>}
      {report?.state === 'interrupted' && <p className="text-xs text-amber-400" role="alert">{t('fleet.run_interrupted')}</p>}
      {serverUpdated && <p className="text-xs text-emerald-400" data-testid="bundle-reloading">{t('fleet.reloading')}</p>}
    </section>
  );
}
