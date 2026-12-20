/**
 * "What am I missing?" and "what is wrong?" asked in words: the assistant answers them from the same data as the next steps of the start screen (what the server and the fleet already
 * report), never from a guess. A step the server does not report is said to be unknown, it is not counted as done or as pending. Nothing here reads the server or changes anything.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0
 */
import { hasCjk, normalize } from './engine';
import type { AttentionItem, NextStep } from '../lib/nextSteps';

export type StatusKind = 'missing' | 'wrong';

// What says it, in the eight languages, already normalised (no capitals, accents or punctuation); one phrase is enough, anywhere in the question.
const PHRASES: Record<StatusKind, readonly string[]> = {
  wrong: [
    'what is wrong', 'what s wrong', 'what went wrong', 'is something wrong', 'any problems', 'what needs attention', 'what is failing',
    'que va mal', 'que falla', 'hay algun problema', 'algo va mal', 'que necesita atencion',
    'was ist falsch', 'was lauft schief', 'gibt es probleme', 'was stimmt nicht', 'was braucht aufmerksamkeit',
    'ce qui ne va pas', 'qu est ce qui ne va pas', 'y a t il un probleme', 'quel est le probleme',
    'cosa non va', 'che cosa non va', 'c e un problema', 'cosa richiede attenzione',
    'o que esta mal', 'o que esta errado', 'ha algum problema', 'o que falha', 'o que precisa de atencao',
    'おかしい', 'うまくいかない', '問題はありますか', '注意が必要',
    '出了什么问题', '哪里不对', '有什么问题', '需要注意',
  ],
  missing: [
    'what is missing', 'what s missing', 'what am i missing', 'what is left', 'what is still to do', 'what do i still need', 'next steps',
    'que me falta', 'que falta', 'que queda por hacer', 'siguientes pasos', 'proximos pasos',
    'was fehlt', 'was ist noch zu tun', 'nachste schritte', 'was muss ich noch tun',
    'ce qui manque', 'qu est ce qui manque', 'que me reste t il a faire', 'prochaines etapes', 'reste a faire',
    'cosa manca', 'che cosa manca', 'cosa devo ancora fare', 'prossimi passi',
    'o que falta', 'o que me falta', 'o que ha por fazer', 'proximos passos',
    '足りない', '残りのこと', '次のステップ', 'まだやること',
    '还缺什么', '缺什么', '还差什么', '下一步', '还要做什么',
  ],
};


/** Whether the question asks what is missing or what is wrong (the second wins when both are in it, as a problem is more urgent); null when it asks neither. */
export function statusIntent(question: string): StatusKind | null {
  const query = ` ${normalize(question)} `;
  if (query.trim() === '') return null;
  for (const kind of ['wrong', 'missing'] as const) {
    for (const phrase of PHRASES[kind]) {
      if (hasCjk(phrase) ? query.includes(phrase) : query.includes(` ${phrase} `)) return kind;
    }
  }
  return null;
}

export interface StatusLine { key: string; params: Record<string, string | number>; screen: string }
export interface StatusReport { kind: StatusKind; lines: StatusLine[]; unknown: number }

/** The lines of an answer: the steps still to do (missing) or what asks for attention (wrong), with the screen where each is solved. */
export function statusReport(kind: StatusKind, steps: readonly NextStep[], attention: readonly AttentionItem[]): StatusReport {
  if (kind === 'wrong') {
    return {
      kind,
      unknown: 0,
      lines: attention.map((item): StatusLine => ({ key: `nextSteps.att_${item.id}`, params: { count: item.count ?? 0, version: item.version ?? '' }, screen: item.screen })),
    };
  }
  return {
    kind,
    unknown: steps.filter(step => step.state === 'unknown').length,
    lines: steps.filter(step => step.state === 'todo').map((step): StatusLine => ({ key: `nextSteps.step_${step.id}`, params: {}, screen: step.screen })),
  };
}

/** The text of an answer, from the translation function; `loaded` false means the server was not read yet. */
export function statusText(report: StatusReport, loaded: boolean, t: (key: string, params?: Record<string, string | number>) => string): string {
  if (!loaded) return t('assistant.status_loading');
  if (report.lines.length === 0) {
    const head = t(report.kind === 'wrong' ? 'assistant.status_all_fine' : 'assistant.status_none_missing');
    return report.unknown > 0 ? `${head}\n${t('assistant.status_unknown', { count: report.unknown })}` : head;
  }
  const lead = t(report.kind === 'wrong' ? 'assistant.status_wrong_lead' : 'assistant.status_missing_lead', { count: report.lines.length });
  const body = report.lines.map(line => `• ${t(line.key, line.params)}`);
  const tail = report.unknown > 0 ? [t('assistant.status_unknown', { count: report.unknown })] : [];
  return [lead, ...body, ...tail].join('\n');
}
