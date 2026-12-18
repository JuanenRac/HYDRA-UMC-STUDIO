// =============================================================================
// HYDRA-UMC STUDIO - System Configuration Dialog, updates: components/config/OperatorPinCard.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The order that makes the display forget its operator PIN. It has the switch of the server (`operatorPin.enabled`, off by default; turning it on asks a confirmation and
// the proof of a recent sign-in, turning it off asks nothing; fixed by the environment of the server it is locked) and, once the switch is on, the button that gives the
// order: a confirmation that asks for the password and a six-digit one-time code (the server asks for both, always), then it shows the order waiting for the display and the
// last result the display reported. The display decides whether to obey. An administrator only: for anyone else, or on an older server, nothing shows.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound } from 'lucide-react';
import { UpdateProofFields, useUpdateProof } from './UpdateProof';
import { reauthenticate, type ProofNeeds } from '../../lib/updateGuard';
import {
  operatorPinCodeReady, operatorPinNeedsConfirmation, readOperatorPinOrder, readOperatorPinSwitch, resetOperatorPin, saveOperatorPinSwitch,
  type OperatorPinOrderState, type OperatorPinSwitch,
} from '../../lib/operatorPin';

/** The reset always asks for both, whatever the update switches say. */
const STRICT: ProofNeeds = { password: true, code: true };

type Asking = 'switch' | 'reset' | null;

export function OperatorPinCard() {
  const { t } = useTranslation();
  const [state, setState] = useState<OperatorPinSwitch | null>(null);
  const [order, setOrder] = useState<OperatorPinOrderState | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<'on' | 'off' | 'sent' | null>(null);
  const proof = useUpdateProof();
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    const result = await readOperatorPinSwitch();
    if (!alive.current) return;
    setState(result.ok ? result.state : null);
    if (!result.ok || !result.state.enabled) { setOrder(null); return; }
    const status = await readOperatorPinOrder();
    if (!alive.current) return;
    setOrder(status.ok ? status.state : null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!state) return null;

  const close = () => { setAsking(null); proof.clear(); };

  const saveSwitch = async (wanted: boolean) => {
    setBusy(true);
    setMessage(null);
    setSaved(null);
    const result = await saveOperatorPinSwitch(wanted);
    if (!alive.current) return;
    setBusy(false);
    if (!result.ok) { setMessage(t(`opin.error_${result.reason}`)); await load(); return; }
    setSaved(wanted ? 'on' : 'off');
    await load();
  };

  const changeSwitch = (wanted: boolean) => {
    if (operatorPinNeedsConfirmation(wanted, state)) { setMessage(null); setSaved(null); setAsking('switch'); return; }
    void saveSwitch(wanted);
  };

  const confirmSwitch = async () => {
    setMessage(null);
    const proven = await proof.prove();
    if (!alive.current) return;
    if (!proven.ok) { setMessage(t(`guard.reauth_${proven.reason}`)); return; }
    close();
    await saveSwitch(true);
  };

  const confirmReset = async () => {
    setMessage(null);
    setBusy(true);
    const proven = await reauthenticate(proof.proof, STRICT);
    if (!alive.current) return;
    if (!proven.ok) { setBusy(false); setMessage(t(`guard.reauth_${proven.reason}`)); return; }
    const result = await resetOperatorPin(proof.proof.code);
    if (!alive.current) return;
    setBusy(false);
    if (!result.ok) {
      setMessage(t(`opin.reset_error_${result.reason}`, { seconds: result.retryAfter ?? '' }));
      if (result.reason === 'off' || result.reason === 'busy') { close(); await load(); }
      return;
    }
    close();
    setSaved('sent');
    await load();
  };

  const resetReady = proof.proof.password.length > 0 && operatorPinCodeReady(proof.proof.code);
  const canOrder = state.enabled && state.keyConfigured && order !== null && order.pending === null;

  return (
    <section className="space-y-3" data-testid="opin-card">
      <div>
        <h3 className="text-sm font-black text-sky-400 uppercase tracking-widest border-b border-slate-800 pb-2 flex items-center gap-2"><KeyRound size={16} /> {t('opin.title')}</h3>
        <p className="text-[10px] text-slate-600 leading-relaxed pt-2">{t('opin.intro')}</p>
      </div>
      <label className="flex items-start gap-3 text-xs text-slate-300">
        <input title={t('tips.op_switch')} type="checkbox" data-testid="opin-toggle" checked={state.enabled} disabled={state.locked || busy} onChange={(event) => changeSwitch(event.target.checked)} className="mt-0.5" />
        <span><strong className="block">{t('opin.toggle_title')}</strong><span className="text-slate-500 text-[10px]">{t('opin.toggle_hint')}</span></span>
      </label>
      <p data-testid="opin-status" className="text-[10px] text-slate-500">{t(state.enabled ? 'opin.status_on' : 'opin.status_off')} {t(`opin.source_${state.source}`)}</p>
      {state.locked && <p data-testid="opin-locked" className="text-[10px] text-amber-400">{t('opin.locked')}</p>}
      {state.enabled && !state.keyConfigured && <p data-testid="opin-nokey" className="text-[10px] text-amber-400">{t('opin.no_key')}</p>}

      {state.enabled && (
        <div className="space-y-2" data-testid="opin-order">
          <p className="text-[10px] text-slate-500">{t('opin.reset_hint')}</p>
          {order?.pending && <p data-testid="opin-pending" className="text-[10px] text-sky-300">{t('opin.pending', { counter: order.pending.counter, at: order.pending.orderedAt })}</p>}
          {order && !order.pending && (
            <p data-testid="opin-last" className="text-[10px] text-slate-400">
              {order.last ? t('opin.last', { result: t(`opin.result_${order.last.result}`), counter: order.last.counter, at: order.last.at }) : t('opin.last_none')}
            </p>
          )}
          <button title={t('tips.op_reset')} type="button" data-testid="opin-reset" disabled={!canOrder || busy} onClick={() => { setMessage(null); setSaved(null); setAsking('reset'); }}
            className="px-3 py-1 rounded bg-rose-700 text-white text-xs disabled:opacity-40">{t('opin.reset_button')}</button>
        </div>
      )}

      {asking === 'switch' && (
        <div role="alertdialog" aria-label={t('opin.confirm_title')} data-testid="opin-confirm" className="border border-amber-500/40 rounded-xl p-4 space-y-3 bg-slate-950">
          <p className="text-xs text-slate-200">{t('opin.confirm_on')}</p>
          <UpdateProofFields needs={proof.needs} proof={proof.proof} onChange={proof.setProof} prefix="opin" />
          <div className="flex gap-3">
            <button title={t('tips.op_yes')} type="button" data-testid="opin-confirm-yes" disabled={!proof.ready || busy} onClick={() => void confirmSwitch()} className="px-3 py-1 rounded bg-sky-600 text-white text-xs disabled:opacity-40">{t('opin.confirm_yes')}</button>
            <button title={t('tips.mt_no')} type="button" data-testid="opin-confirm-no" onClick={close} className="px-3 py-1 rounded border border-slate-700 text-slate-300 text-xs">{t('opin.confirm_no')}</button>
          </div>
        </div>
      )}
      {asking === 'reset' && (
        <div role="alertdialog" aria-label={t('opin.reset_confirm_title')} data-testid="opin-reset-confirm" className="border border-rose-500/40 rounded-xl p-4 space-y-3 bg-slate-950">
          <p className="text-xs text-slate-200">{t('opin.reset_confirm')}</p>
          <UpdateProofFields needs={STRICT} proof={proof.proof} onChange={proof.setProof} prefix="opin-reset" />
          <div className="flex gap-3">
            <button title={t('tips.op_reset_yes')} type="button" data-testid="opin-reset-yes" disabled={!resetReady || busy} onClick={() => void confirmReset()} className="px-3 py-1 rounded bg-rose-700 text-white text-xs disabled:opacity-40">{t('opin.reset_yes')}</button>
            <button title={t('tips.mt_no')} type="button" data-testid="opin-reset-no" onClick={close} className="px-3 py-1 rounded border border-slate-700 text-slate-300 text-xs">{t('opin.reset_no')}</button>
          </div>
        </div>
      )}
      {message && <p role="alert" data-testid="opin-message" className="text-xs text-amber-400">{message}</p>}
      {saved && <p role="status" data-testid="opin-saved" className="text-xs text-emerald-400">{t(`opin.saved_${saved}`)}</p>}
    </section>
  );
}
