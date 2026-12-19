// =============================================================================
// HYDRA-UMC STUDIO - Help, search of the documentation: components/HelpDocsSearch.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// A question to the documentation of the installation (lib/docsSearch.ts): the sections that match, each with the document it comes from. It only reads: nothing here is generated
// and nothing is sent to a machine. When the server has no documentation service the window says so and the rest of the Help works as before.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { askDocs, docsFailureKey, DOCS_QUESTION_MAX, questionProblem, type DocsAnswer, type DocsOutcome } from '../lib/docsSearch';

export function HelpDocsSearch({ initialQuestion }: { initialQuestion?: string }) {
  const { t } = useTranslation();
  const [question, setQuestion] = useState(initialQuestion ?? '');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<DocsOutcome | null>(null);
  // the question a late answer belongs to: an answer to an older question is dropped
  const turn = useRef(0);
  const problem = questionProblem(question);

  const ask = async () => {
    if (problem !== null || busy) return;
    const mine = ++turn.current;
    setBusy(true);
    const result = await askDocs(question);
    if (mine !== turn.current) return;
    setOutcome(result);
    setBusy(false);
  };
  useEffect(() => () => { turn.current += 1; }, []);

  return (
    <div data-testid="help-docs" className="space-y-4">
      <p className="text-sm text-slate-400 leading-relaxed">{t('helpDocs.intro')}</p>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void ask(); }}>
        <div className="relative flex-1 min-w-48">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input title={t('tips.hd_question')} data-testid="help-docs-input" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t('helpDocs.placeholder')} aria-label={t('helpDocs.placeholder')}
            maxLength={DOCS_QUESTION_MAX + 1} className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-2 text-sm text-slate-200 outline-none focus:border-sky-400" />
        </div>
        <button title={t('tips.hd_ask')} type="submit" data-testid="help-docs-ask" disabled={problem !== null || busy}
          className="px-4 py-2 text-xs font-bold rounded-lg bg-sky-500 text-slate-950 border border-sky-400 uppercase disabled:opacity-40">{busy ? t('helpDocs.asking') : t('helpDocs.ask')}</button>
      </form>
      {problem === 'long' && <p data-testid="help-docs-long" className="text-xs text-amber-300">{t('helpDocs.error_long', { max: DOCS_QUESTION_MAX })}</p>}
      {outcome && outcome.kind !== 'answer' && <p data-testid="help-docs-error" role="alert" className="text-sm text-amber-300">{t(docsFailureKey(outcome.kind), { max: DOCS_QUESTION_MAX })}</p>}
      {outcome?.kind === 'answer' && <Answer answer={outcome.answer} />}
    </div>
  );
}

function Answer({ answer }: { answer: DocsAnswer }) {
  const { t } = useTranslation();
  if (!answer.answerable) {
    return (
      <div data-testid="help-docs-nothing" className="space-y-1">
        <p className="text-sm text-slate-300">{t('helpDocs.nothing')}</p>
        {answer.reason && <p className="text-xs text-slate-500">{t('helpDocs.reason', { reason: answer.reason })}</p>}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('helpDocs.sections', { count: answer.results.length })}</h4>
      {answer.results.map((item, index) => (
        <article key={`${item.citation}-${index}`} data-testid="help-docs-result" className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
          <h5 className="text-sm font-semibold text-slate-100">{item.heading || item.source}</h5>
          {item.answer && <p data-testid="help-docs-sentence" className="text-sm text-sky-200 leading-relaxed">{item.answer}</p>}
          <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-line">{item.text.length > 600 ? `${item.text.slice(0, 600)}...` : item.text}</p>
          <p className="text-[11px] text-slate-500 break-all">{t('helpDocs.from', { source: item.source })} <span className="font-mono">{item.citation}</span></p>
        </article>
      ))}
      {answer.corpus && <p data-testid="help-docs-corpus" className="text-[11px] text-slate-500">{answer.corpus.signed ? t('helpDocs.corpus_signed', { release: answer.corpus.release ?? '?' }) : t('helpDocs.corpus_unsigned')}</p>}
    </div>
  );
}
