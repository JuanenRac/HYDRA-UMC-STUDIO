// =============================================================================
// HYDRA-UMC STUDIO - scripts/third_party_notices.mjs
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The list of the libraries that travel inside the built page, with their licences, written from package-lock.json into
// public/ before every build so that the package carries it.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The packages of the lock file that are not only for development, as {name, version, license}. */
export function productionPackages(lock) {
  return Object.entries(lock.packages ?? {})
    .filter(([path, entry]) => path.startsWith('node_modules/') && !entry.dev)
    .map(([path, entry]) => ({ name: path.split('node_modules/').pop(), version: entry.version ?? '', license: entry.license ?? 'see the package' }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

export function noticesText(lock) {
  const rows = productionPackages(lock).map((p) => `| ${p.name} | ${p.version} | ${p.license} |`);
  return ['# Third-party libraries', '', 'Libraries distributed with this page and the licence each one declares. The 3D models carry their own attribution files.', '', '| Library | Version | Licence |', '| --- | --- | --- |', ...rows, ''].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  writeFileSync(new URL('../public/THIRD_PARTY_NOTICES.md', import.meta.url), noticesText(lock));
}
