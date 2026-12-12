// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/docsSearch.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The search of the documentation in the Help: what is read from the answer of the server, the refusals told apart, the window against a simulated server (the sections with
// their source, nothing found, a server with no documentation service, a question too long, a late answer dropped) and the way to it from the search of the book.
// Evidence: simulator. Not proved here: the real documentation service answering through the server.
// =============================================================================
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18n from '../src/i18n';
import { HelpBook } from '../src/components/HelpBook';
import { HelpDocsSearch } from '../src/components/HelpDocsSearch';
import { HelpModal } from '../src/components/HelpModal';
import { askDocs, docsFailureKey, DOCS_QUESTION_MAX, parseDocsAnswer, questionProblem } from '../src/lib/docsSearch';

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
const passage = (patch: Record<string, unknown> = {}) => ({
  citation: `manual.md#2@${'ab'.repeat(32)}`, source: 'manual.md', heading: 'CAN Bus Wiring', text: 'Twisted pair CAN bus wiring needs 120 ohm termination at both ends.',
  answer: 'Twisted pair CAN bus wiring needs 120 ohm termination at both ends.', score: 0.7, coverage: 0.8, ...patch,
});
const answer = (patch: Record<string, unknown> = {}) => ({ question: 'how do I wire the CAN bus', answerable: true, results: [passage()], corpus: { release: '0.8.0.0', signed: true, builtAtMs: 1 }, ...patch });

type Reply = { status: number; body?: unknown; wait?: Promise<void> };
function serve(replies: Reply[]) {
  const seen: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    seen.push(String(input));
    const reply = replies.length > 1 ? (replies.shift() as Reply) : replies[0];
    if (reply.wait) await reply.wait;
    return { ok: reply.status < 300, status: reply.status, headers: new Headers(), json: async () => reply.body ?? {} } as unknown as Response;
  }));
  return seen;
}
const ask = (text: string) => { fireEvent.change(screen.getByTestId('help-docs-input'), { target: { value: text } }); fireEvent.click(screen.getByTestId('help-docs-ask')); };

beforeEach(() => { void i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the reading of the answer', () => {
  it('keeps the sections in the shape of the contract and the way the corpus was signed', () => {
    const read = parseDocsAnswer(answer())!;
    expect(read.answerable).toBe(true);
    expect(read.results[0]).toEqual(passage());
    expect(read.corpus).toEqual({ release: '0.8.0.0', signed: true });
    expect(parseDocsAnswer(answer({ corpus: undefined }))!.corpus).toBeUndefined();
    expect(parseDocsAnswer(answer({ corpus: { release: null, signed: false } }))!.corpus).toEqual({ release: null, signed: false });
  });

  it('reads an answer with no section, or one that says it cannot answer, as not answerable with no sections', () => {
    expect(parseDocsAnswer(answer({ results: [] }))!.answerable).toBe(false);
    const none = parseDocsAnswer({ question: 'x', answerable: false, reason: 'no section shares a word with the question', results: [passage()] })!;
    expect([none.answerable, none.results, none.reason]).toEqual([false, [], 'no section shares a word with the question']);
  });

  it('refuses what is not an answer of the documentation search', () => {
    for (const bad of [null, undefined, 'text', 4, [], {}, { answerable: 'yes', results: [] }, { answerable: true }, answer({ results: [null] }), answer({ results: [passage({ score: 'x' })] }),
      answer({ results: [passage({ citation: 3 })] }), answer({ results: [passage({ coverage: NaN })] })]) {
      expect(parseDocsAnswer(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('drops an empty sentence and tells a question that cannot be sent', () => {
    expect(parseDocsAnswer(answer({ results: [passage({ answer: '' })] }))!.results[0]).not.toHaveProperty('answer');
    expect(questionProblem('')).toBe('empty');
    expect(questionProblem('   ')).toBe('empty');
    expect(questionProblem('x'.repeat(DOCS_QUESTION_MAX))).toBeNull();
    expect(questionProblem('x'.repeat(DOCS_QUESTION_MAX + 1))).toBe('long');
  });
});

describe('asking the server', () => {
  it('sends the question and the number of sections to the route of the contract', async () => {
    const seen = serve([{ status: 200, body: answer() }]);
    const outcome = await askDocs('  how do I wire the CAN bus  ');
    expect(outcome.kind).toBe('answer');
    const url = new URL(seen[0], 'http://x');
    expect(url.pathname.endsWith('/api/docs/search')).toBe(true);
    expect([url.searchParams.get('q'), url.searchParams.get('top_k')]).toEqual(['how do I wire the CAN bus', '5']);
  });

  it('tells apart a server with no documentation service, a refused question, a refused session, a service that answers badly and no connection', async () => {
    const kinds: Array<[Reply, string]> = [[{ status: 404 }, 'off'], [{ status: 503 }, 'off'], [{ status: 400 }, 'bad'], [{ status: 401 }, 'forbidden'], [{ status: 403 }, 'forbidden'],
      [{ status: 502 }, 'refused'], [{ status: 500 }, 'refused'], [{ status: 200, body: { nothing: true } }, 'refused']];
    for (const [reply, kind] of kinds) {
      serve([reply]);
      expect((await askDocs('anything')).kind, `${reply.status}`).toBe(kind);
    }
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
    expect((await askDocs('anything')).kind).toBe('wait');
  });

  it('does not ask a question the server would refuse', async () => {
    const seen = serve([{ status: 200, body: answer() }]);
    expect((await askDocs('')).kind).toBe('bad');
    expect((await askDocs('x'.repeat(DOCS_QUESTION_MAX + 1))).kind).toBe('bad');
    expect(seen).toEqual([]);
  });
});

describe('the window', () => {
  it('shows each section with the sentence that answers, its source and how the documentation was signed', async () => {
    serve([{ status: 200, body: answer({ results: [passage(), passage({ heading: 'Firmware Flashing', answer: undefined, citation: `manual.md#3@${'cd'.repeat(32)}` })] }) }]);
    render(<HelpDocsSearch />);
    ask('how do I wire the CAN bus');
    await waitFor(() => expect(screen.getAllByTestId('help-docs-result')).toHaveLength(2));
    expect(screen.getAllByTestId('help-docs-sentence')).toHaveLength(1);
    expect(screen.getAllByTestId('help-docs-result')[0].textContent).toContain(`manual.md#2@${'ab'.repeat(32)}`);
    expect(screen.getByTestId('help-docs-corpus').textContent).toContain('0.8.0.0');
  });

  it('says that nothing answers and why', async () => {
    serve([{ status: 200, body: { question: 'x', answerable: false, reason: 'no section shares a word with the question', results: [] } }]);
    render(<HelpDocsSearch />);
    ask('something unrelated');
    expect((await screen.findByTestId('help-docs-nothing')).textContent).toContain('no section shares a word');
  });

  it('says it when the server has no documentation service, and when the connection fails', async () => {
    serve([{ status: 503 }]);
    render(<HelpDocsSearch />);
    ask('anything');
    expect((await screen.findByTestId('help-docs-error')).textContent).toBe(i18n.t(docsFailureKey('off')));
    cleanup();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
    render(<HelpDocsSearch />);
    ask('anything');
    expect((await screen.findByTestId('help-docs-error')).textContent).toBe(i18n.t(docsFailureKey('wait')));
  });

  it('cannot send an empty or too long question, and says how long one may be', () => {
    const seen = serve([{ status: 200, body: answer() }]);
    render(<HelpDocsSearch />);
    expect((screen.getByTestId('help-docs-ask') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId('help-docs-input'), { target: { value: 'x'.repeat(DOCS_QUESTION_MAX + 1) } });
    expect((screen.getByTestId('help-docs-ask') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('help-docs-long').textContent).toContain(String(DOCS_QUESTION_MAX));
    expect(seen).toEqual([]);
  });

  it('cannot ask again while the first question is being answered', async () => {
    let release!: () => void;
    const first = new Promise<void>((resolve) => { release = resolve; });
    const seen = serve([{ status: 200, body: answer(), wait: first }]);
    render(<HelpDocsSearch />);
    ask('first');
    await waitFor(() => expect((screen.getByTestId('help-docs-ask') as HTMLButtonElement).disabled).toBe(true));
    fireEvent.submit(screen.getByTestId('help-docs-input').closest('form') as HTMLFormElement);
    expect(seen).toHaveLength(1);
    release();
    await waitFor(() => expect(screen.getByTestId('help-docs-result')).toBeTruthy());
    expect((screen.getByTestId('help-docs-ask') as HTMLButtonElement).disabled).toBe(false);
  });

  it('starts with the question the book could not answer', () => {
    render(<HelpDocsSearch initialQuestion="how do I wire the CAN bus" />);
    expect((screen.getByTestId('help-docs-input') as HTMLInputElement).value).toBe('how do I wire the CAN bus');
  });
});

describe('the way from the Help', () => {
  it('offers the search of the documentation when the book finds nothing, and only then', () => {
    const onDocs = vi.fn();
    render(<HelpBook level="all" onLevel={() => undefined} onClose={() => undefined} onGuides={() => undefined} onDocs={onDocs} />);
    expect(screen.queryByTestId('help-book-ask-docs')).toBeNull();
    fireEvent.change(screen.getByTestId('help-book-search'), { target: { value: 'zzzzqqqq' } });
    fireEvent.click(screen.getByTestId('help-book-ask-docs'));
    expect(onDocs).toHaveBeenCalledWith('zzzzqqqq');
  });

  it('does not offer it when the book has what was searched, or when the box is blank', () => {
    render(<HelpBook level="all" onLevel={() => undefined} onClose={() => undefined} onGuides={() => undefined} onDocs={() => undefined} />);
    fireEvent.change(screen.getByTestId('help-book-search'), { target: { value: 'stop' } });
    expect(screen.queryByTestId('help-book-ask-docs')).toBeNull();
  });

  it('opens from the Help as a tab with its own name', () => {
    serve([{ status: 200, body: answer() }]);
    render(<HelpModal onClose={() => undefined} initialTab="docs" />);
    expect(screen.getByTestId('help-docs')).toBeTruthy();
    expect(screen.getAllByText(i18n.t('helpDocs.label')).length).toBeGreaterThan(0);
  });
});

describe('the text in the eight languages', () => {
  const catalogue = (code: string) => JSON.parse(readFileSync(`src/locales/${code}.json`, 'utf8')).helpDocs as Record<string, string>;
  const english = catalogue('en');

  it('has the same keys everywhere, each key of the failures the code can name, and text in every one', () => {
    for (const code of LANGUAGES) {
      const other = catalogue(code);
      expect(Object.keys(other).sort(), code).toEqual(Object.keys(english).sort());
      for (const value of Object.values(other)) expect(value.trim().length, code).toBeGreaterThan(1);
    }
    for (const kind of ['off', 'bad', 'forbidden', 'refused', 'wait'] as const) expect(english[docsFailureKey(kind).replace('helpDocs.', '')], kind).toBeDefined();
  });

  it('keeps the placeholders of English, and is translated', () => {
    const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join();
    for (const code of LANGUAGES.filter((item) => item !== 'en')) {
      const other = catalogue(code);
      for (const [key, value] of Object.entries(english)) {
        expect(holes(other[key]!), `${code} ${key}`).toBe(holes(value));
        if (value.length > 20) expect(other[key], `${code} ${key}`).not.toBe(value);
      }
    }
  });
});
