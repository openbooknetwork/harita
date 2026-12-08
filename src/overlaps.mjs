// The overlap test of a build, for a check: zones of two families that share a page and overlap by more than 1 km2.
// harita build stops on the first; harita check lists them all, so a story that checks ok is one that builds.
import fs from 'fs';
import path from 'path';
import { readStory, storyFolders, hash } from '@openbooknetwork/kitap';
import engine from './engine.mjs';

const readCache = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const writeCache = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}`; fs.writeFileSync(tmp, JSON.stringify(value)); fs.renameSync(tmp, file); };

// The problems of a story's zones as the build would meet them, a line each: [] where the zones are clean. It reads
// and writes the build's own cache of cleaned zones, so a story that was built as it stands costs one read.
export function zoneOverlaps({ root = process.cwd(), story, cache = path.join(root, '.cache', 'kitap') } = {}) {
  const rel = p => path.relative(root, p), fail = (where, msg) => { throw new Error(`${where}: ${msg}`); };
  const overlaps = [];
  try {
    const dir = storyFolders(path.join(root, 'content'), rel).get(story);
    if (!dir) return [];  // no such story: the book's check says so
    const content = readStory({ root, story, engine });
    engine.bundle(content, { root, where: rel(dir), log: () => {}, fail, cache, hash, readCache, writeCache, rel, options: {}, overlaps });
  } catch (err) { overlaps.push(err.message); }
  return overlaps;
}
