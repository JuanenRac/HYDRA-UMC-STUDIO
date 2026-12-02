// =============================================================================
// HYDRA-UMC STUDIO - tests/guardAbort.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================
import { describe, expect, it } from 'vitest';
import { GUARD_ABORT_CODES, parseGuardAbort, readGuardAbort } from '../src/lib/guardAbort';
import en from '../src/locales/en.json';

const answer = (status: number, body: unknown): Response => ({ status, ok: status >= 200 && status < 300, json: async () => body }) as unknown as Response;

describe('the answer of the guard-abort route', () => {
  it('reads a refusal with its cause, point and time', () => {
    const reading = parseGuardAbort({ robotId: 1, abort: { code: 'step-too-large', index: 7, detail: 'joint j2 moves 40 degrees', at: '2026-01-02T03:04:05.000Z' } });
    expect(reading).toEqual({ state: 'abort', abort: { code: 'step-too-large', index: 7, detail: 'joint j2 moves 40 degrees', at: '2026-01-02T03:04:05.000Z' } });
  });

  it('reads abort null as nothing refused', () => {
    expect(parseGuardAbort({ robotId: 1, abort: null })).toEqual({ state: 'none' });
  });

  it.each([
    ['no abort field', { robotId: 1 }],
    ['not an object', 'text'],
    ['null', null],
    ['an unknown cause', { abort: { code: 'something-new', index: 0, detail: '', at: '2026-01-02T03:04:05Z' } }],
    ['a negative index', { abort: { code: 'not-finite', index: -1, detail: '', at: '2026-01-02T03:04:05Z' } }],
    ['a fractional index', { abort: { code: 'not-finite', index: 1.5, detail: '', at: '2026-01-02T03:04:05Z' } }],
    ['a time that is not text', { abort: { code: 'not-finite', index: 0, detail: '', at: 5 } }],
  ])('does not show %s as a refusal', (_name, body) => {
    expect(parseGuardAbort(body)).toEqual({ state: 'error' });
  });

  it('keeps the technical text short', () => {
    const reading = parseGuardAbort({ abort: { code: 'not-finite', index: 0, detail: 'x'.repeat(1000), at: '2026-01-02T03:04:05Z' } });
    expect(reading.state === 'abort' && reading.abort.detail.length).toBe(300);
  });

  it('has a sentence for every cause the server can give', () => {
    const catalog = (en as unknown as { guard_abort: Record<string, string> }).guard_abort;
    for (const code of GUARD_ABORT_CODES) expect(catalog[`code_${code.replace(/-/g, '_')}`], code).toBeTruthy();
  });
});

describe('reading the route', () => {
  it('asks for the robot by its number and answers what the server said', async () => {
    const seen: string[] = [];
    const reading = await readGuardAbort(3, async (url) => { seen.push(url); return answer(200, { robotId: 3, abort: null }); });
    expect(reading).toEqual({ state: 'none' });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatch(/\/api\/robot\/3\/guard-abort$/);
  });

  it('takes a 404 as the guard being off', async () => {
    expect(await readGuardAbort(3, async () => answer(404, { error: 'not found' }))).toEqual({ state: 'off' });
  });

  it('takes any other refusal, an answer that is not JSON and a lost network as an error', async () => {
    expect(await readGuardAbort(3, async () => answer(401, {}))).toEqual({ state: 'error' });
    expect(await readGuardAbort(3, async () => ({ status: 200, ok: true, json: async () => { throw new Error('no json'); } }) as unknown as Response)).toEqual({ state: 'error' });
    expect(await readGuardAbort(3, async () => { throw new Error('offline'); })).toEqual({ state: 'error' });
  });
});
