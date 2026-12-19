// =============================================================================
// HYDRA-UMC STUDIO - System Configuration Dialog, updates: components/config/AppUpdatesPanel.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The Android apps of the phone and of the watch that the server hands out without GitHub: which version it holds of each, and the upload of a newer APK. The server
// asks for the same proof of a recent sign-in as before any other update. Nothing is installed from here: each phone says there is a newer version and the person
// holding it decides.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Smartphone, Trash2, Upload } from 'lucide-react';
import { appRefusalKey, readApps, removeApp, uploadApp, type AppPackage, type AppsResult, type AppsStatus } from '../../lib/appUpdates';
import { megabytes } from '../../lib/updateBundle';
import { UpdateProofFields, useUpdateProof } from './UpdateProof';

const APPS: Array<AppPackage['app']> = ['phone', 'watch'];

export function AppUpdatesPanel() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<AppsStatus | null>(null);
  const [unavailable, setUnavailable] = useState<'off' | 'forbidden' | 'wait' | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; detail: string; good?: boolean } | null>(null);
  const proof = useUpdateProof();
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    const seen = await readApps();
    if (!alive.current) return;
    if (seen.kind !== 'status') { setUnavailable(seen.kind); return; }
    setUnavailable(null); setStatus(seen.status);
  }, []);

  useEffect(() => { void load(); }, [load]);

  /** Proves the sign-in, does the change and says what came of it. */
  const change = async (action: () => Promise<AppsResult>, done: string) => {
    setBusy(true); setMessage(null);
    const proven = await proof.prove();
    if (!alive.current) return;
    if (!proven.ok) { setBusy(false); setMessage({ text: t(`guard.reauth_${proven.reason}`), detail: '' }); return; }
    const result = await action();
    if (!alive.current) return;
    setBusy(false);
    if (result.ok) { proof.clear(); setStatus(result.status); setMessage({ text: done, detail: '', good: true }); return; }
    if (result.guard) { proof.reveal(result.guard); setMessage({ text: t(`guard.start_${result.guard}`), detail: '' }); return; }
    setMessage({ text: t(appRefusalKey(result.reason)), detail: result.detail });
  };

  const tooLarge = Boolean(file && status && status.maxBytes > 0 && file.size > status.maxBytes);

  return (
    <section className="space-y-4" data-testid="apps-panel">
      <div>
        <h3 className="text-sm font-black text-sky-400 uppercase tracking-widest border-b border-slate-800 pb-2 flex items-center gap-2"><Smartphone size={16} /> {t('apps.title')}</h3>
        <p className="text-[10px] text-slate-600 leading-relaxed pt-2">{t('apps.intro')}</p>
      </div>

      {unavailable && <p role="status" data-testid="apps-unavailable" className="text-xs text-slate-500">{t(unavailable === 'off' ? 'apps.off' : unavailable === 'forbidden' ? 'apps.refused_forbidden' : 'apps.refused_network')}</p>}

      {status && !unavailable && (
        <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[9px] uppercase tracking-widest text-slate-600"><th className="px-4 py-2">{t('apps.col_app')}</th><th className="px-4 py-2">{t('apps.col_version')}</th><th className="px-4 py-2">SHA-256</th><th className="px-4 py-2">{t('apps.col_source')}</th><th className="px-4 py-2" /></tr></thead>
            <tbody>
              {APPS.map((app) => {
                const held = status.apps.find((one) => one.app === app);
                return (
                  <tr key={app} data-testid={`apps-row-${app}`} className="border-t border-slate-800 text-slate-300">
                    <td className="px-4 py-2">{t(`apps.name_${app}`)}</td>
                    <td className="px-4 py-2 font-mono">{held ? `${held.versionName} (${held.versionCode})` : t('apps.none')}</td>
                    <td className="px-4 py-2 font-mono text-[9px] text-slate-500" title={held?.sha256}>{held ? held.sha256.slice(0, 16) : '-'}</td>
                    <td className="px-4 py-2 text-[10px] text-slate-500">{held ? t(`apps.source_${held.source}`) : '-'}</td>
                    <td className="px-4 py-2 text-right">
                      {held?.source === 'upload' && (
                        <button title={t('tips.app_remove')} type="button" data-testid={`apps-remove-${app}`} disabled={busy || !proof.ready} onClick={() => void change(() => removeApp(app), t('apps.removed'))} className="inline-flex items-center gap-1 text-[10px] text-slate-400 disabled:opacity-40"><Trash2 size={12} /> {t('apps.remove')}</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-4 py-3 border-t border-slate-800 space-y-3">
            <label className="block text-[10px] text-slate-400">{t('apps.choose', { max: megabytes(status.maxBytes) })}
              <input title={t('tips.app_file')} type="file" accept=".apk" data-testid="apps-file" disabled={busy} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(null); }} className="mt-1 block text-xs text-slate-300" />
            </label>
            {tooLarge && <p role="alert" data-testid="apps-too-large" className="text-[10px] text-amber-400">{t('apps.refused_app_too_large')}</p>}
            <UpdateProofFields needs={proof.needs} proof={proof.proof} onChange={proof.setProof} prefix="apps" />
            <button title={t('tips.app_upload')} type="button" data-testid="apps-upload" disabled={!file || tooLarge || busy || !proof.ready} onClick={() => { if (file) void change(() => uploadApp(file), t('apps.uploaded')); }} className="flex items-center gap-1 text-[10px] text-sky-400 disabled:opacity-40"><Upload size={12} /> {busy ? t('apps.uploading') : t('apps.upload')}</button>
          </div>
        </div>
      )}

      {message && <p role={message.good ? 'status' : 'alert'} data-testid="apps-message" className={`text-xs ${message.good ? 'text-emerald-400' : 'text-amber-400'}`}>{message.text}{message.detail && <span className="block font-mono text-[9px] text-slate-500">{message.detail}</span>}</p>}
    </section>
  );
}
