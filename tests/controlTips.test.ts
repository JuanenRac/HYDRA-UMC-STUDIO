// =============================================================================
// HYDRA-UMC STUDIO - tests/controlTips.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Every control of the interface explains itself: a button, field, list, link or clickable surface written in any screen has a tooltip, its own or that of the label around it.
// A new control without one fails here, with its file and line. The texts of the "tips" group of the catalogues are all in use and written in the eight languages.
// =============================================================================
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind, type JsxOpeningElement, type JsxSelfClosingElement, type SourceFile } from 'ts-morph';
import { describe, expect, it } from 'vitest';

const LANGUAGES = ['en', 'es', 'de', 'fr', 'it', 'ja', 'zh', 'pt'];
const ALWAYS_CONTROLS = ['button', 'select', 'textarea', 'summary'];
const PRESS_HANDLERS = ['onClick', 'onPointerDown', 'onMouseDown'];
const CONTROL_ROLE = /"(button|switch|tab|slider|checkbox|radio|menuitem)"/;
const SRC = path.resolve(__dirname, '../src');

type Element = JsxOpeningElement | JsxSelfClosingElement;

const attributesOf = (element: Element): Map<string, string> => {
  const found = new Map<string, string>();
  for (const attribute of element.getAttributes()) {
    if (Node.isJsxAttribute(attribute)) found.set(attribute.getNameNode().getText(), attribute.getInitializer()?.getText() ?? 'true');
  }
  return found;
};

function isControl(tag: string, attributes: Map<string, string>): boolean {
  if (!/^[a-z]/.test(tag)) return false; // a component of ours: the elements it draws are checked in its own file
  const base = tag.replace('motion.', '');
  if (ALWAYS_CONTROLS.includes(base)) return true;
  if (base === 'input') return attributes.get('type') !== '"hidden"';
  if (base === 'a') return attributes.has('href') || attributes.has('onClick');
  return PRESS_HANDLERS.some((name) => attributes.has(name)) || CONTROL_ROLE.test(attributes.get('role') ?? '');
}

function hasTooltip(element: Element): boolean {
  if (attributesOf(element).has('title')) return true;
  for (let parent: Node | undefined = element.getParent(); parent; parent = parent.getParent()) {
    if (Node.isJsxElement(parent)) {
      const opening = parent.getOpeningElement();
      if (opening.getTagNameNode().getText() === 'label' && attributesOf(opening).has('title')) return true;
    }
  }
  return false;
}

function controlsWithoutTooltip(source: SourceFile, name: string): { total: number; missing: string[] } {
  const elements: Element[] = [...source.getDescendantsOfKind(SyntaxKind.JsxOpeningElement), ...source.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement)];
  const controls = elements.filter((element) => isControl(element.getTagNameNode().getText(), attributesOf(element)));
  return { total: controls.length, missing: controls.filter((element) => !hasTooltip(element)).map((element) => `${name}:${element.getStartLineNumber()} <${element.getTagNameNode().getText()}>`) };
}

const project = new Project({ skipAddingFilesFromTsConfig: true });
project.addSourceFilesAtPaths(`${SRC.replace(/\\/g, '/')}/**/*.{ts,tsx}`);
const sources = project.getSourceFiles();

const catalogue = (language: string): Record<string, string> => (JSON.parse(readFileSync(`src/locales/${language}.json`, 'utf8')) as { tips: Record<string, string> }).tips;
const asked = new Set(sources.flatMap((source) => [...source.getFullText().matchAll(/\bt\('tips\.([a-z0-9_]+)'\)/g)].map((match) => match[1]!)));

describe('every control of the interface has a tooltip', () => {
  it('in every screen', () => {
    const results = sources.map((source) => controlsWithoutTooltip(source, path.relative(SRC, source.getFilePath()).replace(/\\/g, '/')));
    expect(results.reduce((sum, result) => sum + result.total, 0)).toBeGreaterThan(700);
    expect(results.flatMap((result) => result.missing)).toEqual([]);
  }, 60_000);

  it('and the check sees a control without one, but not one explained by its label', () => {
    const sample = new Project({ useInMemoryFileSystem: true }).createSourceFile(
      'sample.tsx',
      'export const A = () => (<div><button onClick={go}>Go</button><input type="hidden" /><label title="x"><input type="checkbox" /></label><div onPointerDown={drag} /><a>plain</a></div>);',
    );
    expect(controlsWithoutTooltip(sample, 'sample.tsx').missing).toEqual(['sample.tsx:1 <button>', 'sample.tsx:1 <div>']);
  });

  it('uses every tooltip of the catalogue and asks for none that is missing', () => {
    expect([...asked].sort()).toEqual(Object.keys(catalogue('en')).sort());
  });

  it('writes each one in the eight languages, translated and short', () => {
    const english = catalogue('en');
    for (const language of LANGUAGES) {
      const tips = catalogue(language);
      expect(Object.keys(tips).sort(), language).toEqual(Object.keys(english).sort());
      for (const [key, text] of Object.entries(tips)) {
        expect(text.trim().length, `${language} ${key}`).toBeGreaterThan(3);
        expect(text.length, `${language} ${key}`).toBeLessThan(200);
        if (language !== 'en') expect(text, `${language} ${key}`).not.toBe(english[key]);
      }
    }
  });
});
