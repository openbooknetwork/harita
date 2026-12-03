// Writes src/lakes-10m.json, the lakes the base map draws as water, from Natural Earth's 1:10m lakes (public domain):
//   node scripts/lakes.mjs <ne_10m_lakes.geojson> <ne_10m_lakes_historic.geojson>
// Kept: the natural lakes of 100 km2 or more. Reservoirs go, since most are dams of the last hundred years. The
// historic outlines of the Aral Sea, Lake Chad, Lake Texcoco and Lop Nur stand in for the modern lakes inside them,
// since the stories take place before those lakes shrank.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as turf from '@turf/turf';
import * as ts from 'topojson-server';
import * as tc from 'topojson-client';

const MIN_KM2 = 100;
const [lakesFile, historicFile] = process.argv.slice(2);
if (!lakesFile || !historicFile) { console.error('usage: node scripts/lakes.mjs <ne_10m_lakes.geojson> <ne_10m_lakes_historic.geojson>'); process.exit(2); }
const read = f => JSON.parse(fs.readFileSync(f, 'utf8')).features;
const historic = read(historicFile);
const lakes = read(lakesFile).filter(f => f.properties.featurecla !== 'Reservoir' && turf.area(f) / 1e6 >= MIN_KM2
  && !historic.some(h => turf.booleanIntersects(h, f)));
const features = [...historic, ...lakes].map(f => ({ type: 'Feature', properties: { name: f.properties.name_en ?? f.properties.name ?? null }, geometry: f.geometry }));
const topo = tc.quantize(ts.topology({ lakes: { type: 'FeatureCollection', features } }), 1e5);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lakes-10m.json');
fs.writeFileSync(out, JSON.stringify(topo));
console.log(`${features.length} lakes, ${(fs.statSync(out).size / 1024).toFixed(0)} KB in ${path.relative(process.cwd(), out)}`);
