// =============================================================================
// HYDRA-UMC STUDIO - System Configuration Dialog, updates: components/config/ManifestFlashSwitch.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The switch of the server that lets a firmware flash be vouched for by a signed update manifest (`updateManifest.flashEnabled`, off by default). It shows the state
// and where it comes from; when the environment of the server fixes it, it is locked. Turning it on asks a confirmation that says what it allows and the password and a one-time
// code again (the server always asks for both); turning it off asks nothing. An administrator only: for anyone else, or on an older server, nothing shows.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileSignature } from 'lucide-react';
import { UpdateProofFields, useUpdateProof } from './UpdateProof';
import { proofReady, reauthenticate, type ProofNeeds } from '../../lib/updateGuard';
import { manifestFlashNeedsConfirmation, readManifestFlash, saveManifestFlash, type ManifestFlashState } from '../../lib/manifestFlash';

const STRICT: ProofNeeds = { password: true, code: true };

export function ManifestFlashSwitch() {
  const { t } = useTranslation();
  const [state, setState] = useState<ManifestFlashState | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<'on' | 'off' | null>(null);
  const proof = useUpdateProof();
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    const result = await readManifestFlash();
    if (!alive.current) return;
    setState(result.ok ? result.state : null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!state) return null;

  const save = async (wanted: boolean) => {
    setBusy(true);
    setMessage(null);
    setSaved(null);
    const result = await saveManifestFlash(wanted);
    if (!alive.current) return;
    setBusy(false);
    if (!result.ok) {
      const guard = result.reason === 'reauth' || result.reason === 'second_factor' || result.reason === 'second_factor_missing';
      setMessage(t(guard ? `guard.start_${result.reason}` : `mflash.error_${result.reason}`));
      await load();
      return;
    }
    setSaved(wanted ? 'on' : 'off');
    await load();
  };

  const change = (wanted: boolean) => {
    if (manifestFlashNeedsConfirmation(wanted, state)) { setMessage(null); setSaved(null); setAsking(true); return; }
    void save(wanted);
  };

  const confirm = async () => {
    setMessage(null);
    const proven = await reauthenticate(proof.proof, STRICT);
    if (!alive.current) return;
    if (!proven.ok) { setMessage(t(`guard.reauth_${proven.reason}`)); return; }
    setAsking(false);
    proof.clear();
    await save(true);
  };

  return (
    <section className="space-y-3" data-testid="mflash-card">
      <div>
        <h3 className="text-sm font-black text-sky-400 uppercase tracking-widest border-b border-slate-800 pb-2 flex items-center gap-2"><FileSignature size={16} /> {t('mflash.title')}</h3>
        <p className="text-[10px] text-slate-600 leading-relaxed pt-2">{t('mflash.intro')}</p>
      </div>
      <label className="flex items-start gap-3 text-xs text-slate-300">
        <input title={t('tips.mf_switch')} type="checkbox" data-testid="mflash-toggle" checked={state.enabled} disabled={state.locked || busy} onChange={(event) => change(event.target.checked)} className="mt-0.5" />
        <span><strong className="block">{t('mflash.toggle_title')}</strong><span className="text-slate-500 text-[10px]">{t('mflash.toggle_hint')}</span></span>
      </label>
      <p data-testid="mflash-status" className="text-[10px] text-slate-500">{t(state.enabled ? 'mflash.status_on' : 'mflash.status_off')} {t(`mflash.source_${state.source}`)}</p>
      {state.locked && <p data-testid="mflash-locked" className="text-[10px] text-amber-400">{t('mflash.locked')}</p>}
      {state.enabled && !state.keysConfigured && <p data-testid="mflash-nokeys" className="text-[10px] text-amber-400">{t('mflash.no_keys')}</p>}
      {asking && (
        <div role="alertdialog" aria-label={t('mflash.confirm_title')} data-testid="mflash-confirm" className="border border-amber-500/40 rounded-xl p-4 space-y-3 bg-slate-950">
          <p className="text-xs text-slate-200">{t('mflash.confirm_on')}</p>
          <UpdateProofFields needs={STRICT} proof={proof.proof} onChange={proof.setProof} prefix="mflash" />
          <div className="flex gap-3">
            <button title={t('tips.op_yes')} type="button" data-testid="mflash-confirm-yes" disabled={!proofReady(STRICT, proof.proof) || busy} onClick={() => void confirm()} className="px-3 py-1 rounded bg-sky-600 text-white text-xs disabled:opacity-40">{t('mflash.confirm_yes')}</button>
            <button title={t('tips.mt_no')} type="button" data-testid="mflash-confirm-no" onClick={() => { setAsking(false); proof.clear(); }} className="px-3 py-1 rounded border border-slate-700 text-slate-300 text-xs">{t('mflash.confirm_no')}</button>
          </div>
        </div>
      )}
      {message && <p role="alert" data-testid="mflash-message" className="text-xs text-amber-400">{message}</p>}
      {saved && <p role="status" data-testid="mflash-saved" className="text-xs text-emerald-400">{t(`mflash.saved_${saved}`)}</p>}
    </section>
  );
}
