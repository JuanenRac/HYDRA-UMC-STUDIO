/**
 * Reading the assistant aloud with the browser's own speech synthesis (no server, no download). A voice for the interface language is chosen when the browser has one; if it has none the
 * text is simply not read. Nothing here can fail loudly: speech is an extra, never a requirement.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0
 */
import type { Locale } from './knowledge';

const BCP47: Record<Locale, string> = { en: 'en-US', es: 'es-ES', de: 'de-DE', fr: 'fr-FR', it: 'it-IT', ja: 'ja-JP', zh: 'zh-CN', pt: 'pt-PT' };

export const speechAvailable = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

export function stopSpeech(): void {
  if (speechAvailable()) window.speechSynthesis.cancel();
}

/** Text without the numbering that is meant for the eye ("1. ", line breaks): read as sentences. */
export function speakable(text: string): string {
  return text.split('\n').map(line => line.replace(/^\d+[.)]\s*/, '').trim()).filter(Boolean).join('. ');
}

export type SpeechRate = 'slow' | 'normal' | 'fast';
const RATE: Record<SpeechRate, number> = { slow: 0.8, normal: 1, fast: 1.25 };
/** The pieces of a long text are read one after the other: some browsers cut an utterance of more than a few hundred characters. */
export const CHUNK_MAX = 180;

/** Splits a text at the ends of sentences (and, when a sentence is longer than `max`, at spaces or at `max`), keeping the order and losing nothing but spaces. */
export function chunkText(text: string, max: number = CHUNK_MAX): string[] {
  const sentences = text.match(/[^.!?。！？]+[.!?。！？]*\s*/gu) ?? [text];
  const out: string[] = [];
  let current = '';
  const push = (piece: string) => { const clean = piece.trim(); if (clean) out.push(clean); };
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > max) { push(current); current = ''; }
    if (sentence.length > max) {
      let rest = sentence;
      while (rest.length > max) {
        const cut = rest.lastIndexOf(' ', max);
        const at = cut > 0 ? cut : max;
        push(rest.slice(0, at));
        rest = rest.slice(at);
      }
      current = rest;
    } else {
      current += sentence;
    }
  }
  push(current);
  return out;
}

export function speak(text: string, language: Locale, hooks: { onStart: () => void; onEnd: () => void }, rate: SpeechRate = 'normal'): void {
  if (!speechAvailable() || !text.trim()) return;
  stopSpeech();
  const pieces = chunkText(speakable(text));
  const tag = BCP47[language];
  const voice = window.speechSynthesis.getVoices().find(item => item.lang.toLowerCase().startsWith(tag.slice(0, 2).toLowerCase()));
  pieces.forEach((piece, position) => {
    const utterance = new SpeechSynthesisUtterance(piece);
    utterance.lang = tag;
    utterance.rate = RATE[rate];
    if (voice) utterance.voice = voice;
    if (position === 0) utterance.onstart = hooks.onStart;
    utterance.onend = position === pieces.length - 1 ? hooks.onEnd : null;
    utterance.onerror = hooks.onEnd;
    window.speechSynthesis.speak(utterance);
  });
}
