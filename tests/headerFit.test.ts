// =============================================================================
// HYDRA-UMC STUDIO - tests/headerFit.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The top bar keeps the product name on one line and never cuts the name of the screen to show its group.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const header = readFileSync('src/shell/AppHeader.tsx', 'utf8');

describe('AppHeader fit', () => {
  it('keeps the product name on one line on a wide window', () => {
    expect(header).toMatch(/<h1 className="[^"]*xl:whitespace-nowrap/);
  });
  it('shows the group of the screen only on a very wide window', () => {
    expect(header).toContain('<span className="hidden min-[2200px]:inline">{t(title.group)} / </span>');
  });
});
