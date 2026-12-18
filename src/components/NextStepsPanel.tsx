// =============================================================================
// HYDRA-UMC STUDIO - Next steps: components/NextStepsPanel.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// What is done, what is next and what asks for attention, with a button to open the screen where each step is done. It is drawn on the start screen and,
// from the button of the top bar, in a drawer. It only tells and leads to a screen: nothing here changes the machine.
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Circle, HelpCircle, RefreshCw, X } from 'lucide-react';
import { isHidden, type NextStep, type NextStepId } from '../lib/nextSteps';
import type { NextStepsState } from '../lib/useNextSteps';
import { GUIDE_OF_STEP, type GuideId } from '../lib/guides';

type Props = { state: NextStepsState; onGo: (screen: string) => void; onGuide?: (id: GuideId) => void; now?: () => number };

function StepIcon({ state }: { state: NextStep['state'] }) {
  if (state === 'done') return <CheckCircle2 size={16} className="text-emerald-400 shrink-0" aria-hidden="true" />;
  if (state === 'todo') return <Circle size={16} className="text-amber-400 shrink-0" aria-hidden="true" />;
  return <HelpCircle size={16} className="text-slate-500 shrink-0" aria-hidden="true" />;
}

/** The list itself, used by the start screen and by the drawer. */
export function NextStepsPanel({ state, onGo, onGuide, now = Date.now }: Props) {
  const { t } = useTranslation();
  const { steps, attention, hidden, loaded } = state;
  const moment = now();
  const shown = steps.filter((step) => !isHidden(hidden, step.id, moment));
  const hiddenSteps = steps.filter((step) => isHidden(hidden, step.id, moment));
  const done = steps.filter((step) => step.state === 'done').length;

  if (!loaded) return <p data-testid="next-steps-loading" className="text-xs text-slate-500 p-4">{t('common.loading')}</p>;

  return (
    <section data-testid="next-steps" className="space-y-5 text-xs text-slate-300">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-black text-sky-400 uppercase tracking-widest">{t('nextSteps.title')}</h3>
        <div className="flex items-center gap-3">
          <span data-testid="next-steps-progress" className="text-[10px] font-black uppercase tracking-widest text-slate-400">{t('nextSteps.progress', { done, total: steps.length })}</span>
          <button type="button" data-testid="next-steps-refresh" onClick={state.refresh} aria-label={t('nextSteps.refresh')} title={t('nextSteps.refresh')} className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-sky-400 hover:text-sky-200"><RefreshCw size={14} /></button>
        </div>
      </div>

      {attention.length > 0 && (
        <div data-testid="next-steps-attention" className="rounded-xl border border-amber-500/30 bg-amber-500/5 divide-y divide-amber-500/20">
          <p className="px-4 py-2 text-[10px] font-black uppercase tracking-widest text-amber-300">{t('nextSteps.attention_title')}</p>
          {attention.map((item) => (
            <div key={item.id} data-testid={`next-steps-attention-${item.id}`} className="flex items-center gap-3 px-4 py-2">
              <AlertTriangle size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
              <span className="flex-1">{t(`nextSteps.att_${item.id}`, { count: item.count ?? 0, version: item.version ?? '' })}</span>
              <button title={t('tips.ns_open')} type="button" onClick={() => onGo(item.screen)} className="min-h-11 px-3 font-bold text-sky-300 underline">{t('nextSteps.open')}</button>
            </div>
          ))}
        </div>
      )}

      <ol className="rounded-xl border border-slate-800 bg-slate-950 divide-y divide-slate-800">
        {shown.map((step) => (
          <li key={step.id} data-testid={`next-step-${step.id}`} data-state={step.state} className="flex items-start gap-3 px-4 py-3">
            <StepIcon state={step.state} />
            <div className="flex-1 space-y-1">
              <div className="font-bold text-slate-200">{t(`nextSteps.step_${step.id}`)}{step.count !== undefined && step.state !== 'unknown' ? ` (${step.count})` : ''}</div>
              <div className="text-[10px] text-slate-500 leading-relaxed">{step.state === 'unknown' ? t('nextSteps.unknown_note') : t(`nextSteps.step_${step.id}_hint`)}</div>
              {step.state !== 'done' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button title={t('tips.ns_open')} type="button" data-testid={`next-step-go-${step.id}`} onClick={() => onGo(step.screen)} className="min-h-11 px-3 rounded-lg bg-sky-500/20 text-sky-200 font-bold">{t('nextSteps.do_it')}</button>
                  {onGuide && GUIDE_OF_STEP[step.id] && <button title={t('tips.ns_guide')} type="button" data-testid={`next-step-guide-${step.id}`} onClick={() => onGuide(GUIDE_OF_STEP[step.id] as GuideId)} className="min-h-11 px-3 rounded-lg bg-sky-500/10 text-sky-300 font-bold">{t('nextSteps.guide_me')}</button>}
                  <button title={t('tips.ns_later')} type="button" data-testid={`next-step-later-${step.id}`} onClick={() => state.hideStep(step.id, 'later')} className="min-h-11 px-3 rounded-lg text-slate-400 hover:text-slate-200">{t('nextSteps.later')}</button>
                  <button title={t('tips.ns_na')} type="button" data-testid={`next-step-na-${step.id}`} onClick={() => state.hideStep(step.id, 'na')} className="min-h-11 px-3 rounded-lg text-slate-400 hover:text-slate-200">{t('nextSteps.not_applicable')}</button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>

      {hiddenSteps.length > 0 && (
        <div data-testid="next-steps-hidden" className="space-y-1">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">{t('nextSteps.hidden_title', { count: hiddenSteps.length })}</p>
          {hiddenSteps.map((step) => (
            <div key={step.id} className="flex items-center gap-3">
              <span className="flex-1 text-slate-500">{t(`nextSteps.step_${step.id}`)}</span>
              <button title={t('tips.ns_again')} type="button" data-testid={`next-step-show-${step.id}`} onClick={() => state.showStep(step.id as NextStepId)} className="min-h-11 px-3 text-sky-300 underline">{t('nextSteps.show_again')}</button>
            </div>
          ))}
        </div>
      )}
      {steps.every((step) => step.state === 'done') && <p data-testid="next-steps-all-done" className="text-emerald-400">{t('nextSteps.all_done')}</p>}
    </section>
  );
}

/** The drawer opened from the top bar. */
export function NextStepsDrawer({ state, onGo, onGuide, onClose }: { state: NextStepsState; onGo: (screen: string) => void; onGuide?: (id: GuideId) => void; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <aside role="dialog" aria-label={t('nextSteps.title')} data-testid="next-steps-drawer" className="absolute right-0 top-0 bottom-0 z-30 w-full max-w-md overflow-y-auto bg-slate-900 border-l border-slate-800 shadow-2xl p-4 pt-14">
      <button type="button" data-testid="next-steps-close" onClick={onClose} aria-label={t('nextSteps.close')} title={t('nextSteps.close')} className="absolute right-3 top-3 min-w-11 min-h-11 inline-flex items-center justify-center text-slate-400 hover:text-white"><X size={18} /></button>
      <NextStepsPanel state={state} onGo={(screen) => { onClose(); onGo(screen); }} onGuide={onGuide && ((id) => { onClose(); onGuide(id); })} />
    </aside>
  );
}
