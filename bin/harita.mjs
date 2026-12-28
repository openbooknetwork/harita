#!/usr/bin/env node
// harita build | check | dev | i18n | image | image-candidates | rehash | upload | deploy | zones | patterns | coast
// | countries, run from a content project folder. The book's commands are kitap's, run with the map engine; zones,
// patterns, coast and countries are the map's.
import { fileURLToPath } from 'url';

// countries is asked by other programs, once for each install and before any story stands, so it answers from the
// atlas alone: the engine and the book's commands load below, for the commands that need them. It reads its numbers
// as coast does.
if (process.argv[2] === 'countries') {
  const { countryNames, joinedNames, countriesIn } = await import('../src/countries.mjs');
  const args = process.argv.slice(3), json = args.includes('--json');
  const nums = args.filter(a => a !== '--json').map(Number), [w, s, e, n] = nums;
  const box = nums.length === 4 && nums.every(Number.isFinite)
    && -180 <= w && w < e && e <= 180 && -90 <= s && s < n && n <= 90;
  if (nums.length && !box) { console.error('usage: harita countries [<w> <s> <e> <n>] [--json]'); process.exit(2); }
  if (!box) {
    const names = countryNames(), joined = joinedNames();
    const said = Object.entries(joined)
      .map(([part, host]) => `${part}: no country of the map, its ground is part of ${host}`);
    console.log(json ? JSON.stringify({ names, joined }) : [...names, ...said].join('\n'));
    process.exit(0);
  }
  // a country the atlas draws as a line, or a rock at the edge, has ground and no whole km2 of it
  const found = countriesIn(nums);
  const line = c => `  ${c.name}  ${c.km2 >= 1 ? Math.round(c.km2).toLocaleString('en') : '<1'} km2`;
  const round = list => list.map(c => ({ name: c.name, km2: Math.round(c.km2 * 1e3) / 1e3 }));
  if (json) console.log(JSON.stringify({ box: nums, within: round(found.within), near: round(found.near) }));
  else console.log([`with ground in the box: ${found.within.length}`, ...found.within.map(line),
    `with ground only in the margin round it, which the build still draws: ${found.near.length}`,
    ...found.near.map(line)].join('\n'));
  process.exit(0);
}
const { run } = await import('@openbooknetwork/kitap/cli');
const { check } = await import('@openbooknetwork/kitap');
const { default: engine, patterns, zones, zoneOverlaps, zoneFaults, coast } = await import('../src/index.mjs');

const ENGINE_PATH = fileURLToPath(new URL('../src/index.mjs', import.meta.url));
const USAGE = ' | harita zones --check --story <id> | harita zones [--json] [--story <id>] [--like <file>] [--same-story] [--share <story>/<id> [--replace <story>/<id>]...] [--apart <zone> <zone> --why <text>] | harita patterns [--fix] | harita coast <country> <w> <s> <e> <n> | harita countries [<w> <s> <e> <n>] [--json]';
// coast reads its numbers as they are, since parseArgs takes a western longitude such as -5.2 for a flag
if (process.argv[2] === 'coast') {
  const [country, ...box] = process.argv.slice(3), nums = box.map(Number);
  if (!country || nums.length !== 4 || !nums.every(Number.isFinite)) { console.error(`usage: harita coast <country> <w> <s> <e> <n>`); process.exit(2); }
  try { for (const pts of coast(country, nums)) console.log(pts.map(([x, y]) => `[${x.toFixed(3)},${y.toFixed(3)}]`).join(' ')); }
  catch (err) { console.error(`error: ${err.message}`); process.exit(1); }
  process.exit(0);
}
await run(process.argv.slice(2), {
  name: 'harita', engine, enginePath: ENGINE_PATH, usage: USAGE,
  options: { fix: { type: 'boolean' }, like: { type: 'string' }, share: { type: 'string' }, replace: { type: 'string', multiple: true }, 'same-story': { type: 'boolean' }, json: { type: 'boolean' }, apart: { type: 'boolean' }, why: { type: 'string' } },
  own: (cmd, [lang, ...rest], opt) => {
    // the book's check, then the build's test of the zones: a story that checks ok is one whose zones build. The
    // zones are tested only once the files read, since a problem of the book's check stops the reading.
    if (cmd === 'check' && lang) {
      const problems = check({ story: lang, pages: rest, places: opt.places, engine });
      if (!problems.length) problems.push(...zoneOverlaps({ story: lang }));
      for (const m of problems) console.log(m);
      console.log(problems.length ? `${problems.length} problem${problems.length === 1 ? '' : 's'}` : 'ok');
      process.exitCode = problems.length ? 1 : 0;
      return true;
    }
    // the zones of one story as the build reads them, with nothing cut: a line a fault, and nothing where there is none
    if (cmd === 'zones' && opt.check) {
      if (!opt.story || lang) { console.error('usage: harita zones --check --story <id>'); process.exit(2); }
      const faults = zoneFaults({ story: opt.story });
      for (const m of faults) console.log(m);
      process.exitCode = faults.length ? 1 : 0;
      return true;
    }
    if (cmd === 'zones' && (opt.apart ? rest.length > 1 : lang)) { console.error(`${opt.apart ? 'harita zones --apart takes two zones' : 'harita zones takes no zone ids here: write --replace before each one'}`); process.exit(2); }
    if (cmd === 'zones') { zones({ like: opt.like, share: opt.share, replace: opt.replace ?? [], sameStory: opt['same-story'], json: opt.json, story: opt.story, apart: opt.apart ? [lang, rest[0]] : null, why: opt.why }); return true; }
    if (cmd === 'patterns') {
      const left = patterns({ fix: opt.fix, engine });
      if (left.length && !opt.fix) { console.log('run harita patterns --fix to write the suggested patterns into story.yaml'); process.exit(1); }
      return true;
    }
    return false;
  },
});
