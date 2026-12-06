// The book's commands as the tests call them: kitap's, run with the map engine, so a test reads as before the split.
import { fileURLToPath } from 'url';
import engine from '../src/index.mjs';
const ENGINE_PATH = fileURLToPath(new URL('../src/index.mjs', import.meta.url));
import * as kitap from '@openbooknetwork/kitap';
import { buildPages as kitapBuildPages, storyAssets as kitapStoryAssets } from '@openbooknetwork/kitap/src/build.mjs';
import { patterns as haritaPatterns } from '../src/palette.mjs';

const withEngine = fn => (opts = {}) => fn({ engine, ...opts });
export const build = withEngine(kitap.build);
export const check = withEngine(kitap.check);
export const i18n = withEngine(kitap.i18n);
export const upload = withEngine(kitap.upload);
export const dev = (opts = {}) => kitap.dev({ engine: ENGINE_PATH, ...opts });
export const buildPages = withEngine(kitapBuildPages);
export const storyAssets = withEngine(kitapStoryAssets);
export const patterns = withEngine(haritaPatterns);
export const { image, rehash, deploy, describe, resolve } = kitap;
export { zones } from '../src/zones.mjs';
export * as schema from '../src/schema.mjs';
export { storeReader } from '@openbooknetwork/kitap/src/store.mjs';
export { webpSizes } from '@openbooknetwork/kitap/src/upload.mjs';
export { site } from '@openbooknetwork/kitap/src/worker.mjs';
// a story's bundle with the map's fields beside the book's, as the tests read it
export const flat = B => ({ ...B, ...B.harita, pages: B.pages.map(p => ({ ...p, ...p.harita })) });

// A story's bundle as its files make it together: the core its page names, with every part of its folder merged in.
// dir is the story's folder in dist/ or in a listing of the pages bucket. readFile and list read that folder.
import fs from 'fs';
import path from 'path';
import { joinBundle } from '@openbooknetwork/kitap/src/split.mjs';
const runPart = (text, parts) => new Function('KITAP_PART', `${text}; return typeof BUNDLE === 'undefined' ? null : BUNDLE;`)((name, data) => { parts[name] = data; });
export function storyParts(dir) {
  const build = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').match(/src="([0-9a-f]{10})\/core\.js"/)[1], folder = path.join(dir, build), parts = {};
  const core = runPart(fs.readFileSync(path.join(folder, 'core.js'), 'utf8'), parts);
  for (const f of fs.readdirSync(folder, { recursive: true }).filter(f => f.endsWith('.js') && f !== 'core.js')) runPart(fs.readFileSync(path.join(folder, f), 'utf8'), parts);
  return { build, core, parts };
}
export const storyBundle = dir => { const { core, parts } = storyParts(dir); return joinBundle(core, Object.values(parts)); };
