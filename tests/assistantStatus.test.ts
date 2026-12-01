// =============================================================================
// HYDRA-UMC STUDIO - tests/assistantStatus.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// The assistant answers "what am I missing" and "what is wrong" from the data of the next steps (never from a guess), in the eight languages, and reads long answers in pieces at
// the speed the person chose.
// =============================================================================
import { afterEach, describe, expect, it, vi } from 'vitest';
import { statusIntent, statusReport, statusText } from '../src/assistant/statusAnswers';
import { CHUNK_MAX, chunkText, speak } from '../src/assistant/speech';
import type { AttentionItem, NextStep } from '../src/lib/nextSteps';
import en from '../src/locales/en.json';

const MISSING = ['What is missing?', '¿Qué me falta?', 'Was fehlt noch?', "Qu'est-ce qui manque ?", 'Cosa manca?', '何が足りない？', '还缺什么？', 'O que falta?'];
const WRONG = ["What's wrong?", '¿Qué va mal?', 'Gibt es Probleme?', "Qu'est-ce qui ne va pas ?", 'Cosa non va?', '何かおかしい？', '哪里不对？', 'O que está mal?'];

describe('what the question asks', () => {
  it.each(MISSING)('"%s" asks what is missing', question => { expect(statusIntent(question)).toBe('missing'); });
  it.each(WRONG)('"%s" asks what is wrong', question => { expect(statusIntent(question)).toBe('wrong'); });
  it('answers neither for a task, an empty question or a near miss', () => {
    for (const question of ['How do I add a robot?', '', '   ', 'wrongdoing', 'What is missingno?']) expect(statusIntent(question)).toBeNull();
  });
  it('lets a problem win over what is missing', () => {
    expect(statusIntent('what is wrong and what is missing')).toBe('wrong');
  });
});

const steps: NextStep[] = [
  { id: 'server', state: 'done', screen: 'adminServer' },
  { id: 'controller', state: 'todo', screen: 'settings' },
  { id: 'robot', state: 'todo', screen: 'robot' },
  { id: 'second_factor', state: 'unknown', screen: 'settings' },
  { id: 'camera', state: 'done', count: 1, screen: 'cameras' },
];
const attention: AttentionItem[] = [{ id: 'robots_offline', screen: 'robot', count: 2 }];

const tr = (key: string, params: Record<string, string | number> = {}): string => {
  const found = key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), en);
  return typeof found === 'string' ? found.replace(/{{(\w+)}}/g, (_, name: string) => String(params[name] ?? '')) : `?${key}`;
};

describe('the report', () => {
  it('lists only the steps to do and counts the unknown ones apart', () => {
    const report = statusReport('missing', steps, attention);
    expect(report.lines.map(line => line.key)).toEqual(['nextSteps.step_controller', 'nextSteps.step_robot']);
    expect(report.lines.map(line => line.screen)).toEqual(['settings', 'robot']);
    expect(report.unknown).toBe(1);
  });
  it('lists what asks for attention for "wrong"', () => {
    const report = statusReport('wrong', steps, attention);
    expect(report.lines).toEqual([{ key: 'nextSteps.att_robots_offline', params: { count: 2, version: '' }, screen: 'robot' }]);
  });
  it('writes the text with real translations and every key it uses exists', () => {
    const text = statusText(statusReport('missing', steps, attention), true, tr);
    expect(text).toContain('(2)');
    expect(text).toContain('• A controller is added');
    expect(text).toContain('1 step(s)');
    expect(text).not.toContain('?');
    expect(statusText(statusReport('wrong', steps, attention), true, tr)).toContain('Robots without a connection: 2.');
  });
  it('says so when nothing is missing, when all is fine and when the server was not read yet', () => {
    expect(statusText(statusReport('missing', [], []), true, tr)).toBe(en.assistant.status_none_missing);
    expect(statusText(statusReport('wrong', [], []), true, tr)).toBe(en.assistant.status_all_fine);
    expect(statusText(statusReport('wrong', steps, []), false, tr)).toBe(en.assistant.status_loading);
  });
  it('never counts an unknown step as pending or done', () => {
    const report = statusReport('missing', [{ id: 'phone', state: 'unknown', screen: 'settings' }], []);
    expect(report.lines).toEqual([]);
    expect(report.unknown).toBe(1);
  });
});

describe('long texts are read in pieces', () => {
  it('keeps everything, in order, with no piece over the limit', () => {
    let seed = 7;
    const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
    for (let round = 0; round < 40; round += 1) {
      const words = Array.from({ length: 5 + (next() % 120) }, () => 'w'.repeat(1 + (next() % 12)) + (next() % 9 === 0 ? '.' : ''));
      const text = words.join(' ');
      const pieces = chunkText(text);
      expect(pieces.every(piece => piece.length <= CHUNK_MAX)).toBe(true);
      expect(pieces.join(' ').replace(/\s+/g, '')).toBe(text.replace(/\s+/g, ''));
    }
  });
  it('splits a text with no spaces and an empty one', () => {
    expect(chunkText('a'.repeat(CHUNK_MAX * 2 + 5)).map(piece => piece.length)).toEqual([CHUNK_MAX, CHUNK_MAX, 5]);
    expect(chunkText('')).toEqual([]);
    expect(chunkText('One. Two! Three?')).toEqual(['One. Two! Three?']);
  });
});

class FakeUtterance {
  text: string; lang = ''; rate = 1; voice: unknown = null;
  onstart: (() => void) | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null;
  constructor(text: string) { this.text = text; }
}

describe('speaking at the chosen speed', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('reads every piece, starts once, ends once and uses the speed', () => {
    const spoken: FakeUtterance[] = [];
    vi.stubGlobal('window', { speechSynthesis: { cancel: vi.fn(), getVoices: () => [], speak: (item: FakeUtterance) => { spoken.push(item); } } });
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    const events: string[] = [];
    speak(`${'First sentence here. '.repeat(20)}`, 'en', { onStart: () => events.push('start'), onEnd: () => events.push('end') }, 'slow');
    expect(spoken.length).toBeGreaterThan(1);
    expect(spoken.every(item => item.rate === 0.8)).toBe(true);
    spoken[0]!.onstart?.();
    for (const item of spoken) item.onend?.();
    expect(events).toEqual(['start', 'end']);
    spoken.length = 0;
    speak('Short.', 'en', { onStart: () => undefined, onEnd: () => undefined }, 'fast');
    expect(spoken).toHaveLength(1);
    expect(spoken[0]!.rate).toBe(1.25);
  });
});
