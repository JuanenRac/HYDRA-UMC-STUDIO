// =============================================================================
// HYDRA-UMC STUDIO - Step by step guide: components/GuideDialog.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// One guide of lib/guides.ts as a small window: what to do in this step, a button that opens the screen where it is done, and Back / Next / Done. The
// step reached is kept in this browser. It only tells and leads to a screen: nothing here changes the machine.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import {
  GUIDES, clampStep, isLastStep, nextIndex, previousIndex, readProgress, withProgress, withoutProgress, writeProgress, type GuideId,
} from '../lib/guides';

type Props = { id: GuideId; onGo: (screen: string) => void; onClose: () => void };

export function GuideDialog({ id, onGo, onClose }: Props) {
  const { t } = useTranslation();
  const guide = GUIDES[id];
  const [index, setIndex] = useState(() => clampStep(guide, readProgress()[id] ?? 0));
  const move = (to: number) => { setIndex(to); writeProgress(withProgress(readProgress(), id, to)); };
  const last = isLastStep(guide, index);
  const finish = () => { writeProgress(withoutProgress(readProgress(), id)); onClose(); };

  return (
    <div role="dialog" aria-modal="true" aria-label={t(`guides.${id}.title`)} data-testid="guide-dialog" className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="relative w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl space-y-4 text-xs text-slate-300">
        <button type="button" data-testid="guide-close" onClick={onClose} aria-label={t('guides.close')} title={t('guides.close')} className="absolute right-3 top-3 min-w-11 min-h-11 inline-flex items-center justify-center text-slate-400 hover:text-white"><X size={18} /></button>
        <h3 className="pr-10 text-sm font-black text-sky-400 uppercase tracking-widest">{t(`guides.${id}.title`)}</h3>
        <p data-testid="guide-position" className="text-[10px] font-black uppercase tracking-widest text-slate-400">{t('guides.position', { current: index + 1, total: guide.steps.length })}</p>
        <p data-testid="guide-text" className="text-sm leading-relaxed text-slate-200">{t(`guides.${id}.step_${index + 1}`)}</p>
        <button title={t('tips.as_goto')} type="button" data-testid="guide-open-screen" onClick={() => onGo(guide.steps[index].screen)} className="min-h-11 px-3 rounded-lg bg-sky-500/20 text-sky-200 font-bold">{t('guides.open_screen')}</button>
        <div className="flex items-center justify-between gap-3 pt-2">
          <button title={t('tips.as_prev')} type="button" data-testid="guide-back" disabled={index === 0} onClick={() => move(previousIndex(guide, index))} className="min-h-11 px-3 rounded-lg text-slate-300 hover:text-white disabled:opacity-40">{t('guides.back')}</button>
          {last
            ? <button title={t('tips.as_done')} type="button" data-testid="guide-done" onClick={finish} className="min-h-11 px-4 rounded-lg bg-emerald-500/20 text-emerald-200 font-bold">{t('guides.done')}</button>
            : <button title={t('tips.as_next')} type="button" data-testid="guide-next" onClick={() => move(nextIndex(guide, index))} className="min-h-11 px-4 rounded-lg bg-sky-500/20 text-sky-200 font-bold">{t('guides.next')}</button>}
        </div>
      </div>
    </div>
  );
}
