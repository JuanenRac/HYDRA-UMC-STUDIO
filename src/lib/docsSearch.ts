// =============================================================================
// HYDRA-UMC STUDIO - src/lib/docsSearch.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The search of the documentation of the installation (GET /api/docs/search of the server, which asks HYDRA-UMC-DOCS-QA). A read only: it gives back the sections of the
// documentation that match the question, each with where it comes from, or says that nothing answers it. Nothing is generated and nothing is sent to a machine. The answer is
// read defensively: what is not in the shape of the contract is dropped, and an answer that cannot be read at all is treated as a refusal.
import { asObject } from './panelApi';
import { ServerHttpError, serverClient } from './serverClient';

/** The most characters of a question the server takes. */
export const DOCS_QUESTION_MAX = 500;
/** The number of sections asked for, and the most the server gives. */
export const DOCS_TOP_K = 5;

export interface DocsPassage { citation: string; source: string; heading: string; text: string; answer?: string; score: number; coverage: number }
export interface DocsAnswer { question: string; answerable: boolean; reason: string; results: DocsPassage[]; corpus?: { release: string | null; signed: boolean } }

/** Why a question cannot be sent: it is empty or longer than the server takes. */
export function questionProblem(question: string): 'empty' | 'long' | null {
  const text = question.trim();
  if (text === '') return 'empty';
  return text.length > DOCS_QUESTION_MAX ? 'long' : null;
}

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readPassage(raw: unknown): DocsPassage | null {
  const one = asObject(raw);
  if (typeof one.citation !== 'string' || typeof one.source !== 'string' || typeof one.heading !== 'string' || typeof one.text !== 'string') return null;
  if (!isFiniteNumber(one.score) || !isFiniteNumber(one.coverage)) return null;
  return {
    citation: one.citation, source: one.source, heading: one.heading, text: one.text, score: one.score, coverage: one.coverage,
    ...(typeof one.answer === 'string' && one.answer !== '' ? { answer: one.answer } : {}),
  };
}

/** The answer of the server, or null when it is not one. An answer that says it is answerable but holds no section is read as not answerable. */
export function parseDocsAnswer(data: unknown): DocsAnswer | null {
  const body = asObject(data);
  if (typeof body.answerable !== 'boolean' || !Array.isArray(body.results)) return null;
  const results: DocsPassage[] = [];
  for (const item of body.results) {
    const passage = readPassage(item);
    if (!passage) return null;
    results.push(passage);
  }
  const answerable = body.answerable && results.length > 0;
  const corpus = asObject(body.corpus);
  return {
    question: typeof body.question === 'string' ? body.question : '',
    answerable,
    reason: answerable ? '' : typeof body.reason === 'string' ? body.reason : '',
    results: answerable ? results : [],
    ...(typeof corpus.signed === 'boolean' ? { corpus: { release: typeof corpus.release === 'string' ? corpus.release : null, signed: corpus.signed } } : {}),
  };
}

/** What came of asking: the answer, or why there is none (`off`: the server has no documentation service or an older server; `bad`: the question was refused; `forbidden`: the session;
 *  `refused`: the service did not answer like the documentation service; `wait`: no connection). */
export type DocsOutcome = { kind: 'answer'; answer: DocsAnswer } | { kind: 'off' | 'bad' | 'forbidden' | 'refused' | 'wait' };

export async function askDocs(question: string, topK: number = DOCS_TOP_K): Promise<DocsOutcome> {
  if (questionProblem(question) !== null) return { kind: 'bad' };
  try {
    const answer = parseDocsAnswer(await serverClient.getDocsSearch({ query: { q: question.trim(), top_k: String(topK) } }));
    return answer ? { kind: 'answer', answer } : { kind: 'refused' };
  } catch (error) {
    if (!(error instanceof ServerHttpError)) return { kind: 'wait' };
    if (error.status === 404 || error.status === 503) return { kind: 'off' };
    if (error.status === 400) return { kind: 'bad' };
    if (error.status === 401 || error.status === 403) return { kind: 'forbidden' };
    return { kind: 'refused' };
  }
}

/** The translation key of the sentence that says why there is no answer. */
export const docsFailureKey = (kind: Exclude<DocsOutcome['kind'], 'answer'>): string => `helpDocs.error_${kind}`;
