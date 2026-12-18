// =============================================================================
// HYDRA-UMC STUDIO - Ecosystem > Safety limits (administrators): AdminSafety.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The screen where an administrator sets the limits every client is held to (they live in the server, not in this
// app): the size of a relative jog and the range of an absolute one, by model; the hottest heated-bed target, by
// model; whether the jog has to be armed first and for how long; and whether a reservation has to name its
// controller. Every value is checked here against the hard ceilings the server reports, and the server checks
// again. The defaults are the prudent ones.
// =============================================================================
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Save, ShieldAlert, Trash2, Undo2 } from 'lucide-react';
import { setSafetyState, useSafetyState } from '../lib/accessStore';
import { fetchSafetyLimits, putSafetyLimits } from '../lib/accessApi';
import { MOTION_PRESETS, MOTION_TCP_HARD_MM_S, MOTION_TYPES, buildPatch, changedOnly, formFromLimits, lowersProtection, modelKey, type FormProblem, type MotionPresetName, type SafetyForm } from '../lib/safetyLimits';
import { buildMotionPatch, motionFormFromSettings, motionLowersProtection, type MotionForm } from '../lib/motionSettings';
import { ConfirmDialog } from './ConfirmDialog';
import { useFleet, useSession } from '../storeContexts';
import { ToolArmsPanel } from './ToolArmsPanel';

const input = 'w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-sky-500';

export function AdminSafety() {
  const { t } = useTranslation();
  const { isAdmin } = useSession();
  const { robots } = useFleet();
  const state = useSafetyState();
  const [form, setForm] = useState<SafetyForm>(() => formFromLimits(state.limits));
  const [motionForm, setMotionForm] = useState<MotionForm>(() => motionFormFromSettings(state.limits.motion));
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [busy, setBusy] = useState(false);
  // Whether the values on the screen are the ones the server reported (and not the prudent fallback of the store).
  const [loaded, setLoaded] = useState(false);
  const [newModel, setNewModel] = useState('');
  // A save that lowers a protection waits here for the confirmation of the administrator.
  const [pendingLower, setPendingLower] = useState<Record<string, unknown> | null>(null);

  // The values the server reports fill the form, unless the administrator has started to edit.
  useEffect(() => {
    let cancelled = false;
    void fetchSafetyLimits().then((read) => {
      if (cancelled || !read) return;
      setSafetyState(read.state);
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!dirty) {
      setForm(formFromLimits(state.limits));
      setMotionForm(motionFormFromSettings(state.limits.motion));
    }
  }, [state.limits, dirty]);

  const knownModels = useMemo(() => [...new Set(robots.map((r) => modelKey(r.model)).filter(Boolean))], [robots]);

  if (!isAdmin) return <p className="text-sm text-slate-400">{t('safety.admin_only')}</p>;

  const edit = (patch: Partial<SafetyForm>) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); setNotice(''); setError(''); };
  const editMotion = (patch: Partial<MotionForm>) => { setMotionForm((f) => ({ ...f, ...patch })); setDirty(true); setNotice(''); setError(''); };
  const editRow = (index: number, patch: Partial<SafetyForm['rows'][number]>) => edit({ rows: form.rows.map((r, i) => (i === index ? { ...r, ...patch } : r)) });

  const problemText = (problem: FormProblem, field: string | undefined) => t(`safety.problem_${problem}`, { field: field ?? '' });

  const send = async (patch: Record<string, unknown>) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const { result, state: saved } = await putSafetyLimits(patch);
      if (!result.ok || !saved) {
        setError(t('safety.save_failed', { detail: result.detail ?? `HTTP ${result.status}` }));
        return;
      }
      setSafetyState(saved);
      setForm(formFromLimits(saved.limits));
      setMotionForm(motionFormFromSettings(saved.limits.motion));
      setDirty(false);
      setNotice(t('safety.saved'));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!loaded) return;
    const built = buildPatch(form, state.hardLimits);
    if (!built.ok || !built.patch) { setError(problemText(built.problem ?? 'number', built.field)); return; }
    // Only what the person changed is sent, so a value they did not touch is never written over the server's.
    const read = formFromLimits(state.limits);
    const base = buildPatch(read, state.hardLimits);
    const patch = base.ok && base.patch ? changedOnly(base.patch, built.patch) : built.patch;
    // The motion request of version 2.0 is a section of its own: it is sent only when something in it changed.
    const motionBuilt = buildMotionPatch(motionForm);
    if (!motionBuilt.ok || !motionBuilt.patch) { setError(t(`safety.motion_problem_${motionBuilt.problem ?? 'number'}`, { field: motionBuilt.field ?? '' })); return; }
    const readMotion = motionFormFromSettings(state.limits.motion);
    const motionBase = buildMotionPatch(readMotion);
    const motionPatch = motionBase.ok && motionBase.patch ? changedOnly(motionBase.patch, motionBuilt.patch) : motionBuilt.patch;
    if (Object.keys(motionPatch).length > 0) patch.motion = motionPatch;
    if (Object.keys(patch).length === 0) { setDirty(false); setNotice(t('safety.nothing_changed')); return; }
    if (lowersProtection(read, form) || motionLowersProtection(readMotion, motionForm)) { setPendingLower(patch); return; }
    await send(patch);
  };

  const restoreDefaults = () => { setForm(formFromLimits(state.defaults)); setMotionForm(motionFormFromSettings(state.defaults.motion)); setDirty(true); setNotice(''); setError(''); };

  const addModel = () => {
    const key = modelKey(newModel);
    if (!key) return;
    if (form.rows.some((r) => modelKey(r.model) === key)) { setError(problemText('duplicate', key)); return; }
    edit({ rows: [...form.rows, { model: key, maxAmount: '', maxAbsolute: '', bedMaxC: '' }] });
    setNewModel('');
  };

  const hard = state.hardLimits;

  return (
    <div className="flex flex-col gap-4 overflow-y-auto pr-2 text-slate-300" data-testid="admin-safety">
      <ConfirmDialog
        open={pendingLower !== null}
        message={t('safety.confirm_lower')}
        onConfirm={() => { const patch = pendingLower; setPendingLower(null); if (patch) void send(patch); }}
        onCancel={() => setPendingLower(null)}
      />
      <div>
        <h2 className="text-lg font-black text-slate-100 flex items-center gap-2"><ShieldAlert size={20} className="text-amber-400" />{t('safety.title')}</h2>
        <p className="text-xs text-slate-400 max-w-3xl">{t('safety.intro')}</p>
        {!loaded && <p role="alert" data-testid="safety-not-loaded" className="text-xs text-amber-400 max-w-3xl mt-1">{t('safety.not_loaded')}</p>}
      </div>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col gap-3">
        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">{t('safety.section_jog_arm')}</h3>
        <label className="flex items-start gap-2 text-xs" title={t('safety.tip_arm_required')}>
          <input type="checkbox" data-testid="arm-required" checked={form.armRequired} onChange={(e) => edit({ armRequired: e.target.checked })} />
          <span><span className="font-bold">{t('safety.arm_required')}</span><br /><span className="text-slate-500">{t('safety.arm_required_hint')}</span></span>
        </label>
        <label className="flex items-center gap-2 text-xs" title={t('safety.tip_arm_ttl')}>
          <span className="w-56">{t('safety.arm_ttl')}</span>
          <input className={input + ' max-w-[8rem]'} inputMode="numeric" value={form.armTtlSeconds} onChange={(e) => edit({ armTtlSeconds: e.target.value })} aria-label={t('safety.arm_ttl')} />
          <span className="text-slate-500">{t('safety.range_seconds', { min: hard.armTtlMs.min / 1000, max: hard.armTtlMs.max / 1000 })}</span>
        </label>
        <label className="flex items-start gap-2 text-xs" title={t('safety.tip_require_controller')}>
          <input type="checkbox" data-testid="require-controller" checked={form.requireControllerId} onChange={(e) => edit({ requireControllerId: e.target.checked })} />
          <span><span className="font-bold">{t('safety.require_controller')}</span><br /><span className="text-slate-500">{t('safety.require_controller_hint')}</span></span>
        </label>
        <label className="flex items-center gap-2 text-xs" title={t('safety.tip_audit_motion')}>
          <span className="w-56">{t('safety.audit_motion_interval')}</span>
          <input className={input + ' max-w-[8rem]'} inputMode="numeric" data-testid="audit-motion-interval" value={form.auditMotionSeconds} onChange={(e) => edit({ auditMotionSeconds: e.target.value })} aria-label={t('safety.audit_motion_interval')} />
          <span className="text-slate-500">{t('safety.range_seconds', { min: hard.auditMotionIntervalSeconds.min, max: hard.auditMotionIntervalSeconds.max })}</span>
        </label>
        <p className="text-[11px] text-slate-500 -mt-2">{t('safety.audit_motion_interval_hint')}</p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col gap-3">
        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">{t('safety.section_limits')}</h3>
        <p className="text-[11px] text-slate-500">{t('safety.limits_hint', { amount: hard.jogMaxAmount, absolute: hard.jogMaxAbsolute, bed: hard.bedMaxC })}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[560px]">
            <thead>
              <tr className="text-slate-500 uppercase tracking-wider text-[10px]">
                <th className="py-1 pr-2">{t('safety.col_model')}</th>
                <th className="py-1 pr-2">{t('safety.col_jog_relative')}</th>
                <th className="py-1 pr-2">{t('safety.col_jog_absolute')}</th>
                <th className="py-1 pr-2">{t('safety.col_bed')}</th>
                <th className="py-1" />
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-slate-800">
                <td className="py-1 pr-2 font-bold">{t('safety.row_default')}</td>
                <td className="py-1 pr-2"><input className={input} data-testid="default-amount" value={form.defaultMaxAmount} onChange={(e) => edit({ defaultMaxAmount: e.target.value })} aria-label={t('safety.col_jog_relative')} title={t('safety.tip_default_jog_relative')} /></td>
                <td className="py-1 pr-2"><input className={input} value={form.defaultMaxAbsolute} onChange={(e) => edit({ defaultMaxAbsolute: e.target.value })} aria-label={t('safety.col_jog_absolute')} title={t('safety.tip_default_jog_absolute')} /></td>
                <td className="py-1 pr-2"><input className={input} value={form.defaultBedMaxC} onChange={(e) => edit({ defaultBedMaxC: e.target.value })} aria-label={t('safety.col_bed')} title={t('safety.tip_default_bed')} /></td>
                <td />
              </tr>
              {form.rows.map((row, index) => (
                <tr key={row.model} className="border-t border-slate-800">
                  <td className="py-1 pr-2 font-mono">{row.model}</td>
                  <td className="py-1 pr-2"><input className={input} value={row.maxAmount} placeholder={t('safety.inherit')} onChange={(e) => editRow(index, { maxAmount: e.target.value })} aria-label={`${row.model} ${t('safety.col_jog_relative')}`} title={t('safety.tip_model_row')} /></td>
                  <td className="py-1 pr-2"><input className={input} value={row.maxAbsolute} placeholder={t('safety.inherit')} onChange={(e) => editRow(index, { maxAbsolute: e.target.value })} aria-label={`${row.model} ${t('safety.col_jog_absolute')}`} title={t('safety.tip_model_row')} /></td>
                  <td className="py-1 pr-2"><input className={input} value={row.bedMaxC} placeholder={t('safety.inherit')} onChange={(e) => editRow(index, { bedMaxC: e.target.value })} aria-label={`${row.model} ${t('safety.col_bed')}`} title={t('safety.tip_model_row')} /></td>
                  <td className="py-1">
                    <button type="button" onClick={() => edit({ rows: form.rows.filter((_, i) => i !== index) })} title={t('safety.remove_model')} aria-label={t('safety.remove_model')} className="p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-rose-400"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center gap-2">
          <input title={t('tips.sf_newmodel')}
            className={input + ' max-w-[16rem]'}
            list="safety-known-models"
            value={newModel}
            placeholder={t('safety.add_model_placeholder')}
            aria-label={t('safety.add_model_placeholder')}
            onChange={(e) => setNewModel(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') addModel(); }}
          />
          <datalist id="safety-known-models">{knownModels.map((m) => <option key={m} value={m} />)}</datalist>
          <button type="button" onClick={addModel} title={t('safety.tip_add_model')} className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-black uppercase tracking-wider border border-slate-600 text-slate-300 hover:bg-slate-800"><Plus size={12} />{t('safety.add_model')}</button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col gap-3" data-testid="motion-v2">
        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">{t('safety.motion_title')}</h3>
        <p className="text-[11px] text-slate-500">{t('safety.motion_hint', { ceiling: MOTION_TCP_HARD_MM_S })}</p>
        <label className="flex items-start gap-2 text-xs" title={t('safety.tip_motion_enabled')}>
          <input type="checkbox" data-testid="motion-enabled" checked={motionForm.enabled} onChange={(e) => editMotion({ enabled: e.target.checked })} />
          <span><span className="font-bold">{t('safety.motion_enabled')}</span><br /><span className="text-slate-500">{t('safety.motion_enabled_hint')}</span></span>
        </label>
        <div className="flex items-center gap-4 flex-wrap text-xs">
          <label className="flex items-center gap-2" title={t('safety.tip_motion_max_preset')}>
            <span>{t('safety.motion_max_preset')}</span>
            <select className={input + ' max-w-[9rem]'} data-testid="motion-max-preset" value={motionForm.maxPreset} onChange={(e) => editMotion({ maxPreset: e.target.value as MotionPresetName })}>
              {MOTION_PRESETS.map((name) => <option key={name} value={name}>{t(`safety.motion_preset_${name}`)}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2" title={t('safety.tip_motion_default_preset')}>
            <span>{t('safety.motion_default_preset')}</span>
            <select className={input + ' max-w-[9rem]'} data-testid="motion-default-preset" value={motionForm.defaultPreset} onChange={(e) => editMotion({ defaultPreset: e.target.value as MotionPresetName })}>
              {MOTION_PRESETS.map((name) => <option key={name} value={name}>{t(`safety.motion_preset_${name}`)}</option>)}
            </select>
          </label>
        </div>
        <div className="flex items-center gap-4 flex-wrap text-xs">
          <span className="font-bold">{t('safety.motion_types')}</span>
          {MOTION_TYPES.map((type) => (
            <label key={type} className="flex items-center gap-1" title={t('safety.tip_motion_type')}>
              <input
                type="checkbox"
                data-testid={`motion-type-${type}`}
                checked={motionForm.allowedTypes.includes(type)}
                onChange={(e) => editMotion({ allowedTypes: e.target.checked ? [...motionForm.allowedTypes, type] : motionForm.allowedTypes.filter((x) => x !== type) })}
              />
              <span>{t(`safety.motion_type_${type}`)}</span>
            </label>
          ))}
        </div>
        <p className="text-[11px] text-slate-500 -mt-2">{t('safety.motion_types_hint')}</p>
        <div className="flex items-center gap-4 flex-wrap text-xs">
          {MOTION_PRESETS.map((name) => (
            <label key={name} className="flex items-center gap-2" title={t('safety.tip_motion_tcp')}>
              <span>{t('safety.motion_tcp', { preset: t(`safety.motion_preset_${name}`) })}</span>
              <input className={input + ' max-w-[6rem]'} inputMode="decimal" data-testid={`motion-tcp-${name}`} value={motionForm.tcpSpeedMmS[name]} onChange={(e) => editMotion({ tcpSpeedMmS: { ...motionForm.tcpSpeedMmS, [name]: e.target.value } })} aria-label={t('safety.motion_tcp', { preset: t(`safety.motion_preset_${name}`) })} />
            </label>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">{t('safety.motion_evidence')}</p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <ToolArmsPanel canReset={isAdmin} />
      </section>

      <div className="flex items-center gap-3 flex-wrap">
        <button type="button" disabled={busy || !dirty || !loaded} onClick={() => { void save(); }} data-testid="safety-save" title={t('safety.tip_save')} className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-widest text-slate-950 bg-sky-500 hover:bg-sky-400 disabled:opacity-40"><Save size={14} />{t('safety.save')}</button>
        <button type="button" disabled={busy} onClick={restoreDefaults} title={t('safety.tip_restore')} className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-widest text-slate-300 bg-slate-800 hover:bg-slate-700 disabled:opacity-40"><Undo2 size={14} />{t('safety.restore_defaults')}</button>
        {notice && <span role="status" className="text-xs font-bold text-emerald-400">{notice}</span>}
        {error && <span role="alert" className="text-xs font-bold text-rose-400">{error}</span>}
      </div>
    </div>
  );
}
