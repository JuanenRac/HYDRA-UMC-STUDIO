// =============================================================================
// HYDRA-UMC STUDIO - tests/cjkDetection.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The test that tells Japanese and Chinese text from the other languages (the assistant matches those words anywhere and the others by whole word), written with
// explicit code points: Han characters, kana, CJK symbols and compatibility ideographs are CJK; Latin, accents, digits and Cyrillic are not.
// =============================================================================
import { describe, expect, it } from 'vitest';
import { hasCjk } from '../src/assistant/engine';
import { statusIntent } from '../src/assistant/statusAnswers';

describe('hasCjk', () => {
  it('is true for Han characters, kana, CJK symbols and compatibility ideographs', () => {
    for (const text of ['\u4E00', '\u9FFF', '\u3400', '\u4DBF', '\u3042', '\u30AB', '\u30FF', '\u3000', '\u3105', '\u2E80', '\u2FD5', '\uF900', '\uFAFF', '\u3053\u3093\u306B\u3061\u306F', 'abc \u4E2D abc']) {
      expect(hasCjk(text), text).toBe(true);
    }
  });

  it('is false for Latin text, accents, digits, Cyrillic, Arabic and an empty text', () => {
    for (const text of ['', 'hello', 'Ni\u00F1o caf\u00E9', 'stra\u00DFe', '12345', '\u041F\u0440\u0438\u0432\u0435\u0442', '\u0645\u0631\u062D\u0628\u0627', '\u2E7F', '\uA000', '\uFB00']) {
      expect(hasCjk(text), text).toBe(false);
    }
  });
});

describe('the questions about what is missing, in Japanese and Chinese', () => {
  it('are recognised anywhere in the sentence', () => {
    expect(statusIntent('\u6B21\u306E\u30B9\u30C6\u30C3\u30D7\u3092\u6559\u3048\u3066')).toBe('missing');
    expect(statusIntent('\u8FD8\u7F3A\u4EC0\u4E48\uFF1F')).toBe('missing');
  });

  it('are not mistaken for a question about something else', () => {
    expect(statusIntent('\u3053\u3093\u306B\u3061\u306F')).toBeNull();
    expect(statusIntent('hello there')).toBeNull();
  });
});
