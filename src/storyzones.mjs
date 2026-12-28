// The zones a story defines, and the names its story.yaml gives the map: what the build holds when it reads them, in
// one place for two callers. The build reads a story through kitap, which refuses a story with no pages, and
// harita zones --check reads the zones alone, before any page is drawn. Both run this code, so a zone the check
// passes is one the build reads.
import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { check, Zone, SharedZone, ZoneUses, Story, liftStory } from './schema.mjs';
import { libraryItems, storyFolders, isZone } from './folders.mjs';
import { idOf, listDirs } from './util.mjs';
import { noCountry, clipFault } from './countries.mjs';

export const ID = /^[a-z0-9][a-z0-9-]*$/;
export const ZONE_FOLDER_RULE = 'a zone folder is named in lowercase letters, digits and dashes, such as ottoman-1402';
const exists = p => fs.existsSync(p);
// the .geojson files of a zones/ folder, in its subfolders too, which only order them
const geojsonIn = p => !exists(p) ? []
  : fs.readdirSync(p, { recursive: true }).sort()
    .filter(f => f.endsWith('.geojson') && !f.split(path.sep).some(x => x.startsWith('.')));

// a battle family takes the colours of the story family with its id, or with its id among the aliases
export function familyAliases(M, storyFile, fail) {
  const aliasOf = {};
  for (const [f, fam] of Object.entries(M.families)) for (const a of fam.aliases ?? []) {
    if (M.families[a]) fail(storyFile, `family "${f}" has the alias "${a}", which is the id of another family`);
    if (aliasOf[a]) fail(storyFile, `the alias "${a}" is on both "${aliasOf[a]}" and "${f}", keep it on one`);
    aliasOf[a] = f;
  }
  return aliasOf;
}

// The faults of the names story.yaml gives the map, a line each: a country the atlas lacks, and a name of land or
// of the labels that is not among the countries. A name that is no country ends with what to write in its place.
export const nameFaults = M => [...countryFaults(M), ...listFaults(M)];
// the two kinds apart, since the build tells a country outside the extent between them
export const countryFaults = M => M.countries.filter(n => noCountry(n)).map(n => `country ${noCountry(n)}`);
export function listFaults(M) {
  const hint = n => noCountry(n) ? `: ${noCountry(n)}` : '', lines = [];
  for (const n of M.land) if (!M.countries.includes(n)) lines.push(`land "${n}" is not in countries${hint(n)}`);
  if (M.labels?.countries) for (const n of [...Object.keys(M.labels.names), ...M.labels.hide])
    if (!M.countries.includes(n)) lines.push(`labels name "${n}" is not in countries${hint(n)}`);
  return lines;
}

// Gives E, the story's tables, what defines its zones: defineZones(dir, attempt) for the files and the zones.yaml
// of one folder, useZone(entry) for an entry once every file is read, resolveZone(id, at) for a zone a page names.
// The caller gives its readers and its way to fail, and E with map, aliasOf and the empty zone tables.
export function zoneDefs(E, { content, fail, rel, storyFile, T, define, zoneLib, readJson, readYaml, translatorFor }) {
  const M = E.map;
  E.storyFamily = f => M.families[f] ? f : E.aliasOf[f] ?? null;
  // --- shared zones: content/shared/zones/<id>/zone.geojson, read when a story first names one ---
  const commonZones = path.join(content, 'shared', 'zones');
  const sharedIds = () => zoneLib(commonZones);
  // a zone file of the story says "the story's countries"; a shared zone and an entry name the story's file
  const checkClip = (clip, at, file = storyFile) => {
    const fault = clipFault(clip, M.countries, file);
    if (fault) fail(at, fault);
  };
  // the folder as written: its outline, its name and its family before the story's aliases
  const sharedZone = (id, at) => {
    if (E.zoneFolders[id]) return E.zoneFolders[id].data;
    if (!sharedIds().has(id)) fail(at, `unknown zone "${id}"`);
    const dir = sharedIds().get(id), file = path.join(dir, 'zone.geojson'), feat = readJson(file, SharedZone);
    const p = feat.properties, t = translatorFor({ defaultLang: p.default_language, dir, where: rel(file) });
    const name = t.tr(p.name, 'zone.name');
    const data = { family: p.family, name, geometry: feat.geometry, clipNames: p.clip ?? null, file: rel(file), dir };
    E.zoneFolders[id] = { id, dir: rel(dir), defaultLang: p.default_language, translator: t, data, used: false,
      kind: 'zone' };
    return data;
  };
  // a shared zone's family is the story's family of that id or alias, for its colour and its place among the zones
  const sharedFamily = d => E.storyFamily(d.family) ?? fail(d.file, `family "${d.family}" is not in ${storyFile}, `
    + `give a family there the id or alias "${d.family}", or the zone a family of the story in zones.yaml`);
  // a zone a page or an include names: the story's, else a shared one as it is
  E.resolveZone = (id, at) => {
    if (E.zoneFiles.has(id) && sharedIds().has(id))
      fail(at, `zone "${id}" is in ${rel(E.definedIn[`zone ${id}`])} and in ${rel(sharedIds().get(id))}, keep one`);
    if (E.zones[id]) return id;
    const d = sharedZone(id, at);
    checkClip(d.clipNames, d.file);
    const zone = { id, family: sharedFamily(d), name: d.name, geometry: d.geometry, clipNames: d.clipNames };
    define(E.zones, id, zone, d.file, 'zone', d.dir);
    E.zoneFolders[id].used = true;
    return id;
  };
  // a zones.yaml entry: the outline of the zone it names, its own name and family where it gives them, and the clip
  // the story chose for it, else the story's land
  const resolving = [];
  E.useZone = u => {
    if (u.done) return E.zones[u.id];
    if (resolving.includes(u.id))
      fail(u.file, `zone "${u.id}" takes its outline from itself, through ${resolving.join(', ')}`);
    resolving.push(u.id);
    try {
      const entry = u.zone !== u.id && E.zoneUses.find(x => x.id === u.zone);
      const other = u.zone !== u.id && (entry ? E.useZone(entry) : E.zones[u.zone]);
      const base = other || sharedZone(u.zone, u.file), shared = !other;
      const family = !u.family ? shared ? sharedFamily(base) : base.family
        : E.storyFamily(u.family) ?? fail(u.file, `zone "${u.id}" uses unknown family "${u.family}"`);
      checkClip(u.clip, u.file);
      // a zone file or another entry of this id makes define report it twice
      const name = u.name ? T(u.name, `zones.${u.id}.name`) : base.name;
      const zone = { id: u.id, family, name, geometry: base.geometry, clipNames: u.clip ?? null };
      define(E.zones, u.id, zone, u.file, 'zone', u.dir);
      if (shared && !u.name) E.zoneFolders[u.zone].used = true;
      u.done = true;
      return E.zones[u.id];
    } finally { resolving.pop(); }
  };
  // the zone files of one folder, each defined at once, and the entries of its zones.yaml, kept for useZone
  E.defineZones = (dir, attempt) => {
    const zoneDir = path.join(dir, 'zones');
    for (const f of geojsonIn(zoneDir)) attempt(dir, () => {
      const file = path.join(zoneDir, f), feat = readJson(file, Zone), p = feat.properties;
      const id = p.id ?? idOf(path.basename(f, '.geojson'));
      if (!M.families[p.family]) fail(rel(file), `unknown family "${p.family}"`);
      checkClip(p.clip, rel(file), null);
      const name = T(p.name, `zones.${id}.name`);
      const zone = { id, family: p.family, name, geometry: feat.geometry, clipNames: p.clip ?? null };
      define(E.zones, id, zone, rel(file), 'zone', dir);
      E.zoneFiles.add(id);
    });
    const usesFile = path.join(dir, 'zones.yaml');
    if (exists(usesFile)) attempt(dir, () => {
      const file = rel(usesFile);
      for (const [id, u] of Object.entries(readYaml(usesFile, ZoneUses))) E.zoneUses.push({ id, ...u, file, dir });
    });
  };
  return E;
}

// harita zones --check --story <id>: the faults of one story's zones and of the names in its story.yaml, a line
// each, [] where there is none. It reads story.yaml, the zone files and the zones.yaml of shared/ and of each page
// folder, and cuts nothing, so it takes about a second and runs on a story that has no page yet. Of a page.yaml and
// an include.yaml it reads the list of zones alone, since a shared zone of the book is read when one names it.
export function zoneFaults({ root = process.cwd(), story } = {}) {
  const rel = p => path.relative(root, p), content = path.join(root, 'content'), lines = [];
  const fail = (where, msg) => { throw new Error(`${where}: ${msg}`); };
  const attempt = (dir, fn) => { try { return fn(); } catch (err) { lines.push(err.message); } };
  const loadYaml = p => {
    try { return yaml.load(fs.readFileSync(p, 'utf8')) ?? {}; } catch (e) { fail(rel(p), e.message); }
  };
  const readYaml = (p, schema) => check(schema, loadYaml(p), rel(p));
  const readJson = (p, schema) => {
    let data;
    try { data = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { fail(rel(p), e.message); }
    return check(schema, data, rel(p));
  };
  const stories = storyFolders(content, rel), storyDir = stories.get(story);
  if (!storyDir)
    fail('content/', `"${story}" is not a story folder, the stories are ${[...stories.keys()].join(', ')}`);
  const storyFile = path.join(storyDir, 'story.yaml');
  // a story.yaml that does not read, or whose families clash, leaves nothing to hold the zones against
  let E;
  try {
    const M = check(Story, liftStory(loadYaml(storyFile)), rel(storyFile)).harita;
    const aliasOf = familyAliases(M, rel(storyFile), fail);
    E = { map: M, zones: {}, definedIn: {}, zoneFiles: new Set(), zoneUses: [], zoneFolders: {}, aliasOf };
  } catch (err) { return [err.message]; }
  const define = (table, id, value, file, kind, dir) => {
    if (table[id]) fail(file, `${kind} "${id}" is defined twice`);
    table[id] = value; E.definedIn[`${kind} ${id}`] = dir;
  };
  const libraries = new Map();
  const zoneLib = dir => {
    if (!libraries.has(dir)) {
      let items;
      try { items = libraryItems(dir, isZone, rel); } catch (err) { fail(rel(dir), err.message); }
      for (const [name, full] of items) if (!ID.test(name)) fail(rel(full), ZONE_FOLDER_RULE);
      libraries.set(dir, items);
    }
    return libraries.get(dir);
  };
  // the names are checked as written, and no catalogue is read: a missing translation is the book's check to find
  const asWritten = v => v;
  zoneDefs(E, { content, fail, rel, storyFile: rel(storyFile), T: asWritten, define, zoneLib, readJson, readYaml,
    translatorFor: () => ({ tr: asWritten }) });
  // the page folders as the book walks them: a folder with page.yaml is a page, one with include.yaml places a
  // battle, which holds no zones of its own, and any other folder is a header for the pages below it
  const pages = [], includes = [];
  const walk = dir => {
    for (const name of listDirs(dir)) {
      const full = path.join(dir, name);
      if (exists(path.join(full, 'page.yaml'))) pages.push(full);
      else if (exists(path.join(full, 'include.yaml'))) includes.push(full);
      else walk(full);
    }
  };
  walk(path.join(storyDir, 'pages'));
  for (const dir of [path.join(storyDir, 'shared'), ...pages]) attempt(dir, () => E.defineZones(dir, attempt));
  for (const u of E.zoneUses) attempt(u.dir, () => E.useZone(u));
  // The zones an include and a page name, in the build's order. Only the list is read: a file that does not read,
  // or a list that is none, is the book's check to report.
  const named = (dir, name) => {
    const file = path.join(dir, name);
    let data;
    try { data = yaml.load(fs.readFileSync(file, 'utf8')); } catch { return; }
    const zones = data?.harita?.zones ?? data?.zones;
    const ids = Array.isArray(zones) ? zones.filter(z => typeof z === 'string') : [];
    for (const z of ids) attempt(dir, () => E.resolveZone(z, rel(file)));
  };
  for (const dir of includes) named(dir, 'include.yaml');
  for (const dir of pages) named(dir, 'page.yaml');
  for (const line of nameFaults(E.map)) lines.push(`${rel(storyDir)}: ${line}`);
  return lines;
}
