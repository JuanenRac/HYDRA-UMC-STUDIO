// =============================================================================
// HYDRA-UMC STUDIO - tests/boundaryGaps.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Boundary and failure cases of small pure helpers: the camera stream labels,
// the Help tab lookup, the heated bed footprint limits and the role read of a
// token.
// =============================================================================
import { describe, expect, it } from 'vitest';
import { decodeJwtRole, ipStreamLabels } from '../src/store';
import { HELP_TABS, helpTabOf, paragraphsOfTab } from '../src/assistant/helpTabs';
import { heatedBedModel, heatedBedSize, resizeHeatedBed, selectHeatedBed } from '../src/heatedBeds';
import type { HeatedBedModule } from '../src/store';

const bed = (size?: unknown): HeatedBedModule => ({
  enabled: false, targetTemp: 0, currentTemp1: 0, currentTemp2: 0, ssrActive: false,
  size: size as HeatedBedModule['size'], worldPos: { x: 0, y: 0 }, worldRot: 0, renderScale: 1,
});

describe('ipStreamLabels', () => {
  it('reads no discovery (undefined or empty) as one unconfirmed stream', () => {
    expect(ipStreamLabels(undefined)).toEqual(['IP Vision Camera Main Stream']);
    expect(ipStreamLabels([])).toEqual(['IP Vision Camera Main Stream']);
    expect(ipStreamLabels(['/a'])).toEqual(['IP Vision Camera Main Stream']);
  });
  it('keeps the plain Sub Stream label for exactly two streams', () => {
    expect(ipStreamLabels(['/a', '/b'])).toEqual(['IP Vision Camera Main Stream', 'IP Vision Camera Sub Stream']);
  });
  it('numbers every stream after the first from three streams up, and the count follows the list', () => {
    expect(ipStreamLabels(['/a', '/b', '/c'])).toEqual([
      'IP Vision Camera Main Stream', 'IP Vision Camera Sub Stream 1', 'IP Vision Camera Sub Stream 2']);
    expect(ipStreamLabels(['/a', '/b', '/c', '/d', '/e'])).toHaveLength(5);
    expect(ipStreamLabels(['/a', '/b', '/c', '/d', '/e'])[4]).toBe('IP Vision Camera Sub Stream 4');
  });
});

describe('helpTabOf', () => {
  it('falls back to the start tab for an unknown view', () => {
    expect(helpTabOf('no-such-screen')).toBe('start');
    expect(helpTabOf('')).toBe('start');
  });
  it('does not read the properties of Object.prototype as screens', () => {
    for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) expect(helpTabOf(name)).toBe('start');
  });
  it('always answers one of the known tabs', () => {
    expect(HELP_TABS).toContain(helpTabOf('robot'));
  });
});

describe('paragraphsOfTab', () => {
  const lookup = (value: unknown) => (key: string, options?: Record<string, unknown>) => {
    expect(key).toBe('help.tabs.robots.paragraphs');
    expect(options).toEqual({ returnObjects: true });
    return value;
  };
  it('returns only the string paragraphs of an array, in order', () => {
    expect(paragraphsOfTab(lookup(['a', 1, null, '', 'b', true, { x: 1 }, ['n']]), 'robots')).toEqual(['a', '', 'b']);
  });
  it('returns an empty list when the translation is a string, an object, null or a number', () => {
    for (const value of ['help.tabs.robots.paragraphs', { 0: 'a' }, null, undefined, 3, true]) {
      expect(paragraphsOfTab(lookup(value), 'robots')).toEqual([]);
    }
  });
  it('returns an empty list for an empty array', () => {
    expect(paragraphsOfTab(lookup([]), 'robots')).toEqual([]);
  });
});

describe('heated bed footprint limits', () => {
  const fallback = heatedBedModel(undefined);
  it('accepts the exact limits 25 and 5000 and rejects 24 and 5001', () => {
    expect(heatedBedSize(bed({ width: 25, length: 5000 }))).toEqual({ width: 25, length: 5000 });
    expect(heatedBedSize(bed({ width: 24, length: 5001 }))).toEqual({ width: fallback.width, length: fallback.length });
  });
  it('replaces each axis on its own when only one is invalid', () => {
    expect(heatedBedSize(bed({ width: 300, length: 5001 }))).toEqual({ width: 300, length: fallback.length });
    expect(heatedBedSize(bed({ width: 10, length: 300 }))).toEqual({ width: fallback.width, length: 300 });
  });
  it('ignores NaN, infinity, fractions, strings, booleans, null and objects as sizes', () => {
    for (const bad of [NaN, Infinity, -Infinity, 25.5, '200', true, null, {}, [], -0 - 1]) {
      expect(heatedBedSize(bed({ width: bad, length: bad }))).toEqual({ width: fallback.width, length: fallback.length });
    }
  });
  it('uses the model of the module and the default model when there is no module, no size or an unknown model', () => {
    expect(heatedBedSize(undefined)).toEqual({ width: fallback.width, length: fallback.length });
    expect(heatedBedSize({})).toEqual({ width: fallback.width, length: fallback.length });
    expect(heatedBedSize({ modelId: '100x100x5' })).toEqual({ width: 100, length: 100 });
    expect(heatedBedSize({ modelId: 'unknown' })).toEqual({ width: fallback.width, length: fallback.length });
  });
  it('resizes one axis at the exact limits and refuses the values just outside', () => {
    const source = bed({ width: 200, length: 200 });
    expect(resizeHeatedBed(source, 'length', 25).size).toEqual({ width: 200, length: 25 });
    expect(resizeHeatedBed(source, 'width', 5000).size).toEqual({ width: 5000, length: 200 });
    expect(resizeHeatedBed(source, 'width', 24)).toBe(source);
    expect(resizeHeatedBed(source, 'length', 5001)).toBe(source);
    expect(resizeHeatedBed(source, 'width', -Infinity)).toBe(source);
  });
  it('does not change the module it receives', () => {
    const source = bed({ width: 200, length: 200 });
    resizeHeatedBed(source, 'width', 300);
    selectHeatedBed(source, '100x100x5');
    expect(source.size).toEqual({ width: 200, length: 200 });
  });
  it('resizes a module that has no size yet from the footprint of its model', () => {
    const source = { ...bed(undefined), modelId: '100x100x5' } as HeatedBedModule;
    expect(resizeHeatedBed(source, 'width', 150).size).toEqual({ width: 150, length: 100 });
  });
  it('refuses a model id of the Object prototype', () => {
    const source = bed({ width: 200, length: 200 });
    expect(selectHeatedBed(source, 'constructor')).toBe(source);
    expect(selectHeatedBed(source, '')).toBe(source);
  });
});

describe('decodeJwtRole, other bad payloads', () => {
  const token = (json: string) => `h.${Buffer.from(json).toString('base64url')}.s`;
  it('reads a role that is an empty string as that empty string', () => {
    expect(decodeJwtRole(token('{"role":""}'))).toBe('');
  });
  it('returns null for a payload that is JSON null, an array, a boolean role or a null role', () => {
    for (const json of ['null', '[]', '{"role":true}', '{"role":null}', '{"role":["admin"]}', '{"role":{"x":1}}']) {
      expect(decodeJwtRole(token(json)), json).toBeNull();
    }
  });
  it('returns null when the payload segment is empty', () => {
    expect(decodeJwtRole('h..s')).toBeNull();
  });
});
