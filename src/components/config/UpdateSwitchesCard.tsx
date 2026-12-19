// =============================================================================
// HYDRA-UMC STUDIO - System Configuration Dialog, updates: components/config/UpdateSwitchesCard.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The switches of the server that decide whether the programs of the device can be looked up and updated from here, and what is asked of the person first: look for newer
// releases (asks GitHub; off by default), allow the server to apply updates (off by default; turning it on asks a confirmation), ask for the password again before updating,
// ask for a one-time code (both on by default; turning one down asks a confirmation) and how many seconds a sign-in counts as recent. They are the options `updateCheck.enabled`
// and `maintenance.*` of the configuration of the server, saved with the same call as the rest of Server Administration; an administrator only. Release tags are only
// installed when signed: that rule lives in the root-owned file of the device and is shown, not changed, in the panel of the programs.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';
import { REAUTH_MAX_SECONDS, REAUTH_MIN_SECONDS, needsConfirmation, readSwitches, saveSwitch, type SwitchChange, type UpdateSwitches } from '../../lib/updateGuard';

export function UpdateSwitchesCard({ onChanged }: { onChanged?: () => void }) {
  const { t } = useTranslation();
  const [switches, setSwitches] = useState<UpdateSwitches | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [ask, setAsk] = useState<SwitchChange | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [seconds, setSeconds] = useState('');
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    void readSwitches().then((value) => {
      if (!alive.current) return;
      setSwitches(value); setLoaded(true);
      if (value) setSeconds(String(value.reauthSeconds));
    });
  }, []);

  const apply = useCallback(async (change: SwitchChange, confirmed: boolean) => {
    setMessage(null); setAsk(null);
    const result = await saveSwitch(change, confirmed);
    if (!alive.current) return;
    if (!result.ok) { setMessage(t(`updsw.error_${result.reason}`)); return; }
    if (result.switches) { setSwitches(result.switches); setSeconds(String(result.switches.reauthSeconds)); }
    setMessage(t('updsw.saved'));
    onChanged?.();
  }, [onChanged, t]);

  const change = (next: SwitchChange) => {
    if (needsConfirmation(next, switches)) { setMessage(null); setAsk(next); return; }
    void apply(next, false);
  };

  // Nothing to show on a server that does not carry the switches in its configuration (an older one) or to an account that cannot read it.
  if (!loaded || !switches) return null;

  const row = (testId: string, kind: 'look' | 'apply' | 'requireReauth' | 'requireTotp', value: boolean, title: string, hint: string) => (
    <label className="flex items-start gap-3 text-xs text-slate-300">
      <input title={t('tips.usw_switch')} type="checkbox" data-testid={testId} checked={value} onChange={(event) => change({ kind, value: event.target.checked })} className="mt-0.5" />
      <span><strong className="block">{t(title)}</strong><span className="text-slate-500 text-[10px]">{t(hint)}</span></span>
    </label>
  );

  const secondsOk = /^[0-9]{2,4}$/.test(seconds) && Number(seconds) >= REAUTH_MIN_SECONDS && Number(seconds) <= REAUTH_MAX_SECONDS;

  return (
    <section className="space-y-4" data-testid="updsw-card">
      <div>
        <h3 className="text-sm font-black text-sky-400 uppercase tracking-widest border-b border-slate-800 pb-2 flex items-center gap-2"><SlidersHorizontal size={16} /> {t('updsw.title')}</h3>
        <p className="text-[10px] text-slate-600 leading-relaxed pt-2">{t('updsw.intro')}</p>
      </div>
      {row('updsw-look', 'look', switches.look, 'updsw.look_title', 'updsw.look_hint')}
      {row('updsw-apply', 'apply', switches.apply, 'updsw.apply_title', 'updsw.apply_hint')}
      {row('updsw-reauth', 'requireReauth', switches.requireReauth, 'updsw.reauth_title', 'updsw.reauth_hint')}
      {row('updsw-totp', 'requireTotp', switches.requireTotp, 'updsw.totp_title', 'updsw.totp_hint')}
      <label className="block text-[10px] text-slate-400">{t('updsw.seconds_label')}
        <span className="flex items-center gap-2 mt-1">
          <input title={t('tips.us_secs')} type="text" inputMode="numeric" value={seconds} data-testid="updsw-seconds" onChange={(event) => setSeconds(event.target.value.replace(/[^0-9]/g, ''))} className="w-24 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200" />
          <button title={t('tips.us_secs_apply')} type="button" data-testid="updsw-seconds-save" disabled={!secondsOk || Number(seconds) === switches.reauthSeconds} onClick={() => void apply({ kind: 'reauthSeconds', value: Number(seconds) }, false)} className="px-2 py-1 rounded border border-slate-700 text-slate-300 text-[10px] disabled:opacity-40">{t('updsw.seconds_save')}</button>
          <span className="text-slate-600">{t('updsw.seconds_range', { min: REAUTH_MIN_SECONDS, max: REAUTH_MAX_SECONDS })}</span>
        </span>
      </label>
      {ask && (
        <div role="alertdialog" aria-label={t('updsw.confirm_title')} data-testid="updsw-confirm" className="border border-amber-500/40 rounded-xl p-4 space-y-3 bg-slate-950">
          <p className="text-xs text-slate-200">{t(ask.kind === 'apply' ? 'updsw.confirm_apply' : 'updsw.confirm_weaken')}</p>
          <div className="flex gap-3">
            <button title={t('tips.op_yes')} type="button" data-testid="updsw-confirm-yes" onClick={() => void apply(ask, true)} className="px-3 py-1 rounded bg-sky-600 text-white text-xs">{t('updsw.confirm_yes')}</button>
            <button title={t('tips.mt_no')} type="button" data-testid="updsw-confirm-no" onClick={() => setAsk(null)} className="px-3 py-1 rounded border border-slate-700 text-slate-300 text-xs">{t('updsw.confirm_no')}</button>
          </div>
        </div>
      )}
      {message && <p role="status" data-testid="updsw-message" className="text-xs text-amber-400">{message}</p>}
    </section>
  );
}
