// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/guides.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The step by step guides: which task each one helps with, how the step is moved and kept (and what a damaged store does), that every text exists in the
// eight languages, the window of a guide and the "Guide me" button of the next steps.
// =============================================================================
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from '../src/i18n';
import { GuideDialog } from '../src/components/GuideDialog';
import { NextStepsPanel } from '../src/components/NextStepsPanel';
import {
  GUIDES, GUIDES_KEY, GUIDE_IDS, GUIDE_OF_STEP, clampStep, isGuideId, isLastStep, nextIndex, parseProgress, previousIndex, readProgress, withProgress, withoutProgress,
} from '../src/lib/guides';
import { NEXT_STEP_IDS } from '../src/lib/nextSteps';
import type { NextStepsState } from '../src/lib/useNextSteps';
import { SCREENS } from '../src/nav/navModel';
import de from '../src/locales/de.json';
import en from '../src/locales/en.json';
import es from '../src/locales/es.json';
import fr from '../src/locales/fr.json';
import itLocale from '../src/locales/it.json';
import ja from '../src/locales/ja.json';
import pt from '../src/locales/pt.json';
import zh from '../src/locales/zh.json';

beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { cleanup(); window.localStorage.clear(); });

describe('the guides', () => {
  it('have steps that open screens that exist', () => {
    for (const id of GUIDE_IDS) {
      expect(GUIDES[id].id).toBe(id);
      expect(GUIDES[id].steps.length).toBeGreaterThanOrEqual(2);
      for (const step of GUIDES[id].steps) expect(Object.keys(SCREENS)).toContain(step.screen);
    }
  });

  it('are offered only for steps of the next steps that can be guided, one each', () => {
    for (const [step, guide] of Object.entries(GUIDE_OF_STEP)) {
      expect(NEXT_STEP_IDS as readonly string[]).toContain(step);
      expect(isGuideId(guide as string)).toBe(true);
    }
    expect(new Set(Object.values(GUIDE_OF_STEP)).size).toBe(Object.keys(GUIDE_OF_STEP).length);
    expect(GUIDE_OF_STEP.server).toBeUndefined();
    expect(GUIDE_OF_STEP.phone).toBeUndefined();
  });

  it('recognise only their own names', () => {
    expect(isGuideId('add_controller')).toBe(true);
    expect(isGuideId('delete_everything')).toBe(false);
    expect(isGuideId('')).toBe(false);
  });
});

describe('moving through a guide', () => {
  const guide = GUIDES.add_controller;
  const last = guide.steps.length - 1;

  it('stays between the first and the last step', () => {
    expect(clampStep(guide, -4)).toBe(0);
    expect(clampStep(guide, 99)).toBe(last);
    expect(clampStep(guide, 1.9)).toBe(1);
    expect(clampStep(guide, Number.NaN)).toBe(0);
    expect(clampStep(guide, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('goes forward and back without leaving the guide', () => {
    expect(nextIndex(guide, 0)).toBe(1);
    expect(nextIndex(guide, last)).toBe(last);
    expect(previousIndex(guide, 1)).toBe(0);
    expect(previousIndex(guide, 0)).toBe(0);
    expect(isLastStep(guide, last)).toBe(true);
    expect(isLastStep(guide, 0)).toBe(false);
    expect(isLastStep(guide, 500)).toBe(true);
  });
});

describe('what is remembered in this browser', () => {
  it('reads a stored place and brings a wrong one inside the guide', () => {
    expect(parseProgress(JSON.stringify({ add_controller: 1, set_up_robot: 77, assign_camera: -3 }))).toEqual({ add_controller: 1, set_up_robot: GUIDES.set_up_robot.steps.length - 1, assign_camera: 0 });
  });

  it('ignores damaged, foreign and misshapen content', () => {
    expect(parseProgress(null)).toEqual({});
    expect(parseProgress('')).toEqual({});
    expect(parseProgress('{broken')).toEqual({});
    expect(parseProgress('[1,2]')).toEqual({});
    expect(parseProgress('5')).toEqual({});
    expect(parseProgress(JSON.stringify({ nothing: 1, add_controller: 'two', set_up_robot: null }))).toEqual({});
  });

  it('adds and removes a place without touching the others', () => {
    const map = withProgress(withProgress({}, 'add_controller', 1), 'assign_camera', 2);
    expect(map).toEqual({ add_controller: 1, assign_camera: 2 });
    expect(withoutProgress(map, 'add_controller')).toEqual({ assign_camera: 2 });
    expect(map).toEqual({ add_controller: 1, assign_camera: 2 });
  });

  it('survives a storage that refuses to be read', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(readProgress()).toEqual({});
    spy.mockRestore();
  });
});

describe('the texts', () => {
  const locales: Record<string, unknown> = { en, es, de, fr, it: itLocale, ja, zh, pt };
  const pick = (locale: unknown, path: string): unknown => path.split('.').reduce<unknown>((node, key) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined), locale);

  it('exist in the eight languages for every guide and every step', () => {
    for (const [code, locale] of Object.entries(locales)) {
      for (const key of ['guides.close', 'guides.position', 'guides.open_screen', 'guides.back', 'guides.next', 'guides.done', 'nextSteps.guide_me']) {
        expect(typeof pick(locale, key), `${code} ${key}`).toBe('string');
      }
      for (const id of GUIDE_IDS) {
        expect(typeof pick(locale, `guides.${id}.title`), `${code} ${id}`).toBe('string');
        for (let n = 1; n <= GUIDES[id].steps.length; n += 1) expect((pick(locale, `guides.${id}.step_${n}`) as string).length, `${code} ${id} ${n}`).toBeGreaterThan(8);
        expect(pick(locale, `guides.${id}.step_${GUIDES[id].steps.length + 1}`), `${code} ${id} extra`).toBeUndefined();
      }
    }
  });

  it('keep the numbers of the position in every language', () => {
    for (const [code, locale] of Object.entries(locales)) {
      const text = pick(locale, 'guides.position') as string;
      expect(text, code).toContain('{{current}}');
      expect(text, code).toContain('{{total}}');
    }
  });
});

describe('the window of a guide', () => {
  const open = (id: 'add_controller' | 'set_up_robot' = 'add_controller') => {
    const onGo = vi.fn();
    const onClose = vi.fn();
    render(<GuideDialog id={id} onGo={onGo} onClose={onClose} />);
    return { onGo, onClose };
  };

  it('starts at the first step and tells where it is', () => {
    open();
    expect(screen.getByTestId('guide-position').textContent).toBe(i18n.t('guides.position', { current: 1, total: GUIDES.add_controller.steps.length }));
    expect(screen.getByTestId('guide-text').textContent).toBe(i18n.t('guides.add_controller.step_1'));
    expect((screen.getByTestId('guide-back') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('guide-done')).toBeNull();
  });

  it('goes through the steps, keeps the place and ends with Done', () => {
    const { onClose } = open();
    fireEvent.click(screen.getByTestId('guide-next'));
    expect(screen.getByTestId('guide-text').textContent).toBe(i18n.t('guides.add_controller.step_2'));
    expect(readProgress().add_controller).toBe(1);
    fireEvent.click(screen.getByTestId('guide-back'));
    expect(readProgress().add_controller).toBe(0);
    fireEvent.click(screen.getByTestId('guide-next'));
    fireEvent.click(screen.getByTestId('guide-next'));
    expect(screen.queryByTestId('guide-next')).toBeNull();
    fireEvent.click(screen.getByTestId('guide-done'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(readProgress().add_controller).toBeUndefined();
  });

  it('comes back to the step where it was left', () => {
    window.localStorage.setItem(GUIDES_KEY, JSON.stringify({ add_controller: 1 }));
    open();
    expect(screen.getByTestId('guide-text').textContent).toBe(i18n.t('guides.add_controller.step_2'));
  });

  it('opens the screen of the step and closes without losing the place', () => {
    const { onGo, onClose } = open();
    fireEvent.click(screen.getByTestId('guide-next'));
    fireEvent.click(screen.getByTestId('guide-open-screen'));
    expect(onGo).toHaveBeenCalledWith(GUIDES.add_controller.steps[1].screen);
    fireEvent.click(screen.getByTestId('guide-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(readProgress().add_controller).toBe(1);
  });

  it('is a dialog named after its task', () => {
    open('set_up_robot');
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe(i18n.t('guides.set_up_robot.title'));
  });
});

describe('the button of the next steps', () => {
  const state = (overrides: Partial<NextStepsState> = {}): NextStepsState => ({
    steps: [
      { id: 'server', state: 'todo', screen: 'adminServer' },
      { id: 'controller', state: 'todo', screen: 'settings' },
      { id: 'robot', state: 'done', screen: 'robot' },
      { id: 'second_factor', state: 'unknown', screen: 'settings' },
      { id: 'camera', state: 'todo', screen: 'cameras' },
    ],
    attention: [], hidden: {}, badge: 3, loaded: true, refresh: vi.fn(), hideStep: vi.fn(), showStep: vi.fn(), ...overrides,
  });

  it('is shown for a step to do that has a guide and opens that guide', () => {
    const onGuide = vi.fn();
    render(<NextStepsPanel state={state()} onGo={vi.fn()} onGuide={onGuide} />);
    fireEvent.click(screen.getByTestId('next-step-guide-controller'));
    expect(onGuide).toHaveBeenCalledWith('add_controller');
    fireEvent.click(screen.getByTestId('next-step-guide-camera'));
    expect(onGuide).toHaveBeenLastCalledWith('assign_camera');
  });

  it('is not shown for a step without a guide or one that is done, and is for one that is not known yet', () => {
    render(<NextStepsPanel state={state()} onGo={vi.fn()} onGuide={vi.fn()} />);
    expect(screen.queryByTestId('next-step-guide-server')).toBeNull();
    expect(screen.queryByTestId('next-step-guide-robot')).toBeNull();
    expect(screen.getByTestId('next-step-guide-controller')).toBeTruthy();
    expect(screen.getByTestId('next-step-guide-second_factor')).toBeTruthy();
  });

  it('is not shown by a panel that was given no way to open a guide', () => {
    render(<NextStepsPanel state={state()} onGo={vi.fn()} />);
    expect(screen.queryByTestId('next-step-guide-controller')).toBeNull();
  });
});
