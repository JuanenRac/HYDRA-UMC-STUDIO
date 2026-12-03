// @vitest-environment jsdom
// =============================================================================
// HYDRA-UMC STUDIO - tests/passwordInput.test.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Every field that hides what is typed has an eye: it starts hidden, one press shows what was typed and the next hides it again, the label of the button says what the next
// press does in every language, and no component writes a bare password input any more.
// =============================================================================
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { PasswordInput } from '../src/components/PasswordInput';
import { SUPPORTED_LANGUAGES } from '../src/i18n';

afterEach(cleanup);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.tsx$/.test(name) ? [path] : [];
  });
}

describe('the eye of the password fields', () => {
  it('starts hidden, shows what was typed on a press and hides it again', () => {
    render(<PasswordInput aria-label="secret" defaultValue="hunter2" autoComplete="current-password" />);
    const field = screen.getByLabelText('secret') as HTMLInputElement;
    const eye = screen.getByRole('button');
    expect(field.type).toBe('password');
    expect(field.autocomplete).toBe('current-password');
    expect(eye.getAttribute('aria-pressed')).toBe('false');
    expect(eye.getAttribute('aria-label')).toBe(i18n.t('common.show_password'));
    fireEvent.click(eye);
    expect(field.type).toBe('text');
    expect(field.value).toBe('hunter2');
    expect(eye.getAttribute('aria-pressed')).toBe('true');
    expect(eye.getAttribute('aria-label')).toBe(i18n.t('common.hide_password'));
    fireEvent.click(eye);
    expect(field.type).toBe('password');
  });

  it('has its two labels in the eight languages', async () => {
    for (const language of SUPPORTED_LANGUAGES) {
      const table = JSON.parse(readFileSync(join(__dirname, '..', 'src', 'locales', `${language}.json`), 'utf8')) as { common: Record<string, string> };
      expect(table.common.show_password, language).toBeTruthy();
      expect(table.common.hide_password, language).toBeTruthy();
      if (language !== 'en') expect(table.common.show_password, language).not.toBe('Show password');
    }
  });

  it('is the only way a component writes a password input', () => {
    const bare = sources(join(__dirname, '..', 'src')).filter(path => !path.endsWith('PasswordInput.tsx') && /type=["']password["']/.test(readFileSync(path, 'utf8')));
    expect(bare).toEqual([]);
  });
});
