// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/screenTours.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// A tour for every screen of the menu and a tooltip on every entry: each entry of the menu has a tour and a mark to light it up, the words exist in the eight
// languages, the menu shows the tooltip, and the window of a generated tour says the name of the screen, how to open it and what the area is.
// =============================================================================
import { readFileSync } from 'node:fs';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '../src/i18n';
import { HydraStoreProviders } from '../src/storeContexts';
import { GroupedSidebar } from '../src/nav/GroupedSidebar';
import { MENU } from '../src/nav/navModel';
import { TourHost } from '../src/tour/TourHost';
import { resetTourPrefs, TOUR_PREFS_KEY } from '../src/tour/tourPrefs';
import { ALL_TOURS, SCREEN_TOURS, TOURS, tourById, tourForView } from '../src/tour/tours';
import { startTour, stepTour, stopTour } from '../src/tour/tourStore';
import { defaultControllers } from '../src/store';

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
type Catalogue = { screenHelp: { tips: Record<string, string>; tour: Record<string, string> } };
const catalogue = (language: string): Catalogue => JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as Catalogue;

beforeEach(() => { window.localStorage.removeItem(TOUR_PREFS_KEY); resetTourPrefs(); stopTour(); void i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); stopTour(); document.body.innerHTML = ''; window.localStorage.clear(); });

describe('the tours of the screens', () => {
  it('give every entry of the menu a tour, the ones written by hand or one made for it', () => {
    for (const entry of MENU) {
      const tour = tourForView(entry.views[0]);
      expect(tour, entry.id).toBeDefined();
      expect(tourById(tour!.id), entry.id).toBe(tour);
    }
    expect(new Set(ALL_TOURS.map((tour) => tour.id)).size).toBe(ALL_TOURS.length);
    expect(ALL_TOURS).toHaveLength(TOURS.length + SCREEN_TOURS.length);
  });

  it('are made for the entries that have no tour of their own and leave the written ones alone', () => {
    expect(SCREEN_TOURS.some((tour) => tour.id === 'overview' || tour.id === 'cameras')).toBe(false);
    expect(SCREEN_TOURS).toHaveLength(MENU.length - 2);
    expect(tourById('welcome')?.generated).toBeUndefined();
  });

  it('light up the entry in the menu and then the area of the screen, and open the screen first', () => {
    for (const tour of SCREEN_TOURS) {
      const entry = MENU.find((item) => item.id === tour.id)!;
      expect(entry.tour, tour.id).toBe(`nav-${entry.id}`);
      expect(tour.steps.map((step) => step.target), tour.id).toEqual([entry.tour, 'stage']);
      expect(tour.steps.every((step) => step.view === entry.views[0]), tour.id).toBe(true);
      expect(tour.generated?.label, tour.id).toBe(entry.label);
    }
  });

  it('are found for the first screen of an entry only', () => {
    expect(tourForView('adminLogs')?.id).toBe('adminLogs');
    expect(tourForView('adminAudit')).toBeUndefined();
    expect(tourForView('aiDashboard')).toBeUndefined();
  });
});

describe('the words of the screens', () => {
  it('have a tooltip for every entry and the three sentences of the tour, in the eight languages', () => {
    for (const language of LANGUAGES) {
      const { screenHelp } = catalogue(language);
      for (const entry of MENU) {
        const tip = screenHelp.tips[entry.id];
        expect(typeof tip, `${language} ${entry.id}`).toBe('string');
        expect(tip.length, `${language} ${entry.id}`).toBeGreaterThan(5);
        expect(tip.length, `${language} ${entry.id}`).toBeLessThan(140);
      }
      expect(Object.keys(screenHelp.tips).sort()).toEqual(MENU.map((entry) => entry.id).sort());
      for (const key of ['menu_b', 'stage_t', 'stage_b']) expect(screenHelp.tour[key], `${language} ${key}`).toBeTruthy();
      for (const key of ['menu_b', 'stage_t', 'stage_b']) expect(screenHelp.tour[key].includes('{{screen}}'), `${language} ${key}`).toBe(true);
    }
  });

  it('are not the English ones in the other languages', () => {
    const english = catalogue('en').screenHelp;
    for (const language of LANGUAGES.filter((item) => item !== 'en')) {
      const other = catalogue(language).screenHelp;
      const same = MENU.filter((entry) => other.tips[entry.id] === english.tips[entry.id]).map((entry) => entry.id);
      expect(same.length, `${language} ${same.join(',')}`).toBeLessThan(MENU.length / 2);
      expect(other.tour.stage_b).not.toBe(english.tour.stage_b);
    }
  });
});

describe('the menu and the window of a generated tour', () => {
  it('show the tooltip of an entry and carry its mark', () => {
    render(<HydraStoreProviders value={{ isAdmin: true, robots: defaultControllers[0].robots } as never}><GroupedSidebar open view="overview" go={() => {}} /></HydraStoreProviders>);
    const button = document.querySelector('[data-nav="overview"]')!;
    expect(button.getAttribute('title')).toBe(catalogue('en').screenHelp.tips.overview);
    expect(button.getAttribute('data-tour')).toBe('nav-overview');
  });

  const part = (name: string): void => {
    const element = document.createElement('div');
    element.setAttribute('data-tour', name);
    element.getBoundingClientRect = () => ({ left: 20, top: 100, width: 200, height: 60, right: 220, bottom: 160, x: 20, y: 100, toJSON: () => ({}) });
    document.body.appendChild(element);
  };

  it('says the name of the screen, how to open it and what the area is', () => {
    part('nav-robot');
    part('stage');
    render(<TourHost view="robot" setView={() => {}} />);
    act(() => { startTour('robot'); });
    expect(screen.getByTestId('tour-card').textContent).toContain('Click ');
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(i18n.t('nav.robots'));
    act(() => { stepTour(1); });
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(i18n.t('screenHelp.tour.stage_t', { screen: i18n.t('nav.robots') }));
    expect(screen.getByTestId('tour-card').textContent).toContain(i18n.t('nav.robots'));
  });
});
