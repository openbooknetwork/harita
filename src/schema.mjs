// Shapes of the map's content files: the harita fields of story.yaml and page.yaml, and the files under shared/ and
// in the page folders. The book's own fields are kitap's. Cross references between files are checked in engine.mjs.
import { z } from 'zod';
import { schema } from '@openbooknetwork/kitap';

const { Translatable, Id, Lang, Hex, StoryCore, check } = schema;
export { Translatable, check };
const Lon = z.number().min(-180).max(180);
const Lat = z.number().min(-90).max(90);
export const Bbox = z.tuple([Lon, Lat, Lon, Lat]).refine(([w, s, e, n]) => w < e && s < n, 'bbox is [west, south, east, north]');

// Reads a value by the one of two shapes it means to have: a union would answer a slip in either with "Invalid input".
const either = (isFirst, first, second) => z.unknown().transform((v, c) => {
  const r = (isFirst(v) ? first : second).safeParse(v);
  if (r.success) return r.data;
  for (const i of r.error.issues) c.addIssue({ code: 'custom', message: i.message, path: i.path });
  return z.NEVER;
});
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);

// One figure, or several with an id each. A story of one figure keeps the short form, so its strings keep their keys.
const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));
const OneFigure = z.object({ label: Translatable, note: Translatable.optional() }).strict();
const Figure = z.object({ id: Id, label: Translatable, note: Translatable.optional(),
  currency: z.string().refine(c => CURRENCIES.has(c), 'a currency is an ISO 4217 code, such as USD').optional(),
  digits: z.number().int().min(1, 'digits runs from 1 to 6').max(6, 'digits runs from 1 to 6').default(2), // significant digits
  from: Id.optional() }).strict(); // the page the figure starts on, the first when left out
const BOTH = 'a tally has a label and a note of its own or a list of figures, not both';
const Figures = z.strictObject({ figures: z.array(Figure).min(1).max(4, 'a tally holds four figures at most')
  .refine(fs => new Set(fs.map(f => f.id)).size === fs.length, 'two figures have the same id') },
  { error: i => i.code === 'unrecognized_keys' && i.keys.some(k => k in OneFigure.shape) ? BOTH : undefined });
const StoryTally = either(v => isMap(v) && 'figures' in v, Figures, OneFigure);

// The map's fields of story.yaml, under harita:
export const StoryMap = z.object({
  extent: Bbox,
  land: z.array(z.string()).min(1),
  countries: z.array(z.string()).min(1),
  hillshade: z.string().optional(), // read by harita 0.2.4 and earlier; the build asks for its removal
  // aliases: battle family ids that take this family's colours, for a battle that names the side another way
  // opacity: how strongly the family's zones tint the land, 0.38 when left out
  families: z.record(Id, z.object({ priority: z.number().int(), color: Hex, color_dark: Hex.optional(), pattern: z.enum(['hatch', 'cross', 'dots']).optional(),
    opacity: z.number().min(0.1, 'opacity runs from 0.1 to 1').max(1, 'opacity runs from 0.1 to 1').optional(), aliases: z.array(Id).optional() }).strict()),
  smoothing: z.number().int().min(0).max(10).default(4),
  max_zoom: z.number().min(11).max(16).default(11), // a battle's pages may zoom closer, and the relief tiles follow to zoom 15
  // country names on the map; names overrides the Natural Earth name, hide leaves a country unlabelled
  labels: z.object({ countries: z.boolean().default(false), names: z.record(z.string(), Translatable).default({}), hide: z.array(z.string()).default([]) }).strict().optional(),
  // the figures the map shows in a box, such as the deaths so far, which each page of the story gives
  tally: StoryTally.optional(),
}).strict();
// story.yaml whole, as harita's own commands read it: the book's fields and the map's
export const Story = z.object({ ...StoryCore, harita: StoryMap }).strict();
// a story.yaml from before the split writes the map's fields at the top level; they read as if under harita:
export function liftStory(data) {
  if (!data || typeof data !== 'object') return data;
  for (const k of Object.keys(StoryMap.shape)) if (k in data && !(k in (data.harita ?? {}))) { (data.harita ??= {})[k] = data[k]; delete data[k]; }
  return data;
}

// A tilted 3D view over the terrain: pitch from straight down, bearing clockwise from north, heights times exaggeration.
export const Camera = z.object({ pitch: z.number().min(10).max(60).default(50), bearing: z.number().min(-180).max(180).default(0), exaggeration: z.number().min(0.5).max(5).default(2) }).strict();

// The story's tally by a page's date: a figure, or a range from low to high.
const Count = z.number().min(0, 'a figure is 0 or more');
const Amount = z.union([Count, z.tuple([Count, Count]).refine(([low, high]) => low <= high, 'a range is [low, high], write the low figure first')],
  { error: 'write a figure, tally: 12000000, or a range from low to high, tally: [12000000, 20000000]' });
// a story of several figures gives them by id
export const Tally = either(isMap, z.record(Id, Amount), Amount);

// The map's fields of page.yaml, under harita:
export const PageMap = z.object({
  bbox: Bbox,
  zones: z.array(Id).default([]),
  routes: z.array(z.union([Id, z.array(Id).min(2)])).default([]), // a list in the list: routes travelled at once, one leg
  markers: z.array(Id).default([]),
  battle: z.union([Id, z.literal(true)]).optional(), // one battle per page keeps the map readable, and a battle's own page writes true
  camera: z.union([z.literal(false), Camera]).optional()
    .refine(c => c !== false, 'pages open flat until the reader picks 3D, so camera: false has no use: remove it'),
  // an emblem drawn on the map while the page is open: plugins/emblems/<kind>.mjs, else one harita ships
  emblem: z.object({ kind: Id }).passthrough().optional(),
  // the lakes as land while the page is open, for a country drawn as a flag
  lakes: z.literal(false, 'lakes show as water unless a page has lakes: false, so write false or leave it out').optional(),
  // map data the page draws beyond the base map, credited in an "Other sources" popup on the map
  map_sources: z.array(z.object({ text: Translatable, url: z.string().url().optional() }).strict()).default([]),
  tally: Tally.optional(),
  // the year the page's figures are from, shown over them: often not the page's own date, as a census is not
  tally_year: z.number({ error: 'the year of the figures is a whole number, such as tally_year: 1860' }).int().min(1).max(9999).optional(),
}).strict();

// The battle-plan emblem: troops, movements, water and works at one moment of a battle. Sizes are in metres.
export const UNIT_TYPES = ['infantry', 'cavalry', 'knights', 'pikes', 'light', 'archers', 'irregular', 'elephants', 'chariots', 'siege', 'artillery',
  'armour', 'aircraft', 'ships', 'submarines', 'camp', 'square', 'fort', 'wagons', 'wagon-fort', 'handguns', 'pavises',
  'fighter', 'dive-bomber', 'heavy-bomber', 'transport-plane', 'carrier', 'battleship', 'cruiser', 'destroyer', 'merchant', 'landing-craft',
  'v1', 'v2', 'paratroops', 'rocket-launcher'];
const LngLat = z.tuple([Lon, Lat]);
const Piece = { name: Translatable.optional(), id: z.string().min(1).optional() }; // a named piece shows on pointing
const PlanSide = z.string().min(1); // a family of the story, neutral or a hex colour, checked when drawing
const Size = z.number().positive();
export const BattlePlan = z.object({
  kind: z.literal('battle-plan'),
  land: z.array(z.object({ area: z.array(LngLat).min(3) }).strict()).default([]),
  water: z.array(z.union([
    z.object({ path: z.array(LngLat).min(2), width: Size.optional(), ...Piece }).strict(),
    z.object({ area: z.array(LngLat).min(3), ...Piece }).strict(),
  ])).default([]),
  works: z.array(z.object({ side: PlanSide.optional(), path: z.array(LngLat).min(2), width: Size.optional(), style: z.enum(['wall', 'trench', 'chain']).optional(), ...Piece }).strict()).default([]),
  units: z.array(z.object({
    side: PlanSide, type: z.enum(UNIT_TYPES).default('infantry'), at: LngLat, width: Size, depth: Size.optional(),
    facing: z.number().optional(), bow: z.number().optional(), count: z.number().int().positive().optional(), rows: z.number().int().positive().optional(),
    // wagon-fort only: openings at compass bearings from the centre, one wagon wide unless `wagons` says more
    gaps: z.array(z.union([z.number(), z.object({ bearing: z.number(), wagons: z.number().int().positive().optional() }).strict()])).optional(), ...Piece,
  }).strict()).default([]),
  arrows: z.array(z.object({ side: PlanSide, path: z.array(LngLat).min(2), width: Size.optional(), style: z.enum(['solid', 'dashed', 'fire']).optional(), ...Piece }).strict()).default([]),
  clashes: z.array(z.union([LngLat, z.object({ at: LngLat, size: Size.optional() }).strict()])).default([]),
  // a bomb's reach: rings in metres round the point below it, the land that burnt, and the sign at its centre
  blasts: z.array(z.object({
    at: LngLat, sign: z.enum(['atomic', 'none']).optional(), size: Size.optional(),
    rings: z.array(z.object({ radius: Size, color: z.string().regex(/^#[0-9a-f]{6}$/i, 'a hex colour').optional(), ...Piece }).strict()).default([]),
    burnt: z.array(z.object({ area: z.array(LngLat).min(3), ...Piece }).strict()).default([]), ...Piece,
  }).strict()).default([]),
}).strict().refine(p => p.water.length + p.works.length + p.units.length + p.arrows.length + p.clashes.length + p.blasts.length > 0, 'a battle plan needs water, works, units, arrows, clashes or blasts');

export const Markers = z.record(Id, z.object({
  lnglat: z.tuple([Lon, Lat]),
  icon: z.string().default('flag'), // a Lucide icon name, checked in the build
  color: Id.optional(),
  image: Id.optional(),
  label: Translatable,
  note: Translatable.default(''),
  // which of two markers shows where their icons would stand on each other: the higher, and the other comes
  // forward when the reader points at its name in the text, taps the count on the first, or zooms in
  rank: z.number().int().default(0),
}).strict());

// A battle in the shape of a Wikipedia infobox, shown as a card on the map.
const Force = z.object({
  name: Translatable,
  color: z.string().optional(), // a family id or a hex colour
  commanders: z.array(Translatable).default([]),
  strength: Translatable.optional(),
  casualties: Translatable.optional(),
}).strict();
// a side may name the forces that fought together in it, each with a side's fields
const Side = Force.extend({
  forces: z.array(Force).min(2, 'a side names two forces or more, one alone is a plain side').optional(),
});
// battle.yaml in a battle folder, content/shared/battles/<id>/ or content/<story>/shared/battles/<id>/
export const Battle = z.object({
  lnglat: z.tuple([Lon, Lat]),
  name: Translatable,
  date: Translatable,
  result: Translatable.optional(),
  sides: z.array(Side).min(1),
  images: z.array(Id).default([]), // shown in the card in this order, one at a time with arrows
  source: z.string().url().optional(),
  front: z.array(z.tuple([Lon, Lat])).min(2).optional(), // a line drawn while the battle is on the page
  default_language: Lang.default('en'), // the language of the inline strings
  max_zoom: z.number().min(11).max(16).optional(), // for the battle's pages, when it is closer than the story's
  // the colours the battle names, which a story family with the same id or alias replaces
  families: z.record(Id, z.object({ color: Hex, color_dark: Hex.optional() }).strict()).default({}),
}).strict();

// include.yaml: a folder in a story's page tree that places a battle's pages there
export const Include = z.object({
  battle: Id,
  zones: z.array(Id).default([]),   // story zones shown on every page of the battle
  markers: z.array(Id).default([]), // story markers shown on every page of the battle
}).strict();

// The cleaning takes a ring's last point for its first one again, so a ring left open would lose a corner without a
// word. Every outline of a zone is read through Zone or SharedZone, so none comes in past this.
const Ring = z.array(z.tuple([Lon, Lat])).min(4).refine(r => !r.length || (r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1]),
  { error: ({ input: r }) => `the ring is not closed: it starts at [${r[0]}] and ends at [${r.at(-1)}], so add its first point again at the end` });
const ZoneProperties = { family: Id, name: Translatable, clip: z.array(z.string()).optional() }; // clip: countries, else the story's land
// a MultiPolygon holds a state whose land lies in parts, such as a town cut off inland, as one zone
const ZoneGeometry = z.discriminatedUnion('type', [z.object({ type: z.literal('Polygon'), coordinates: z.array(Ring).min(1) }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(Ring).min(1)).min(1) })]);
export const Zone = z.object({ type: z.literal('Feature'), properties: z.object({ id: Id.optional(), ...ZoneProperties }).strict(), geometry: ZoneGeometry });
// zone.geojson in a shared zone folder, content/shared/zones/<id>/: the folder name is its id
export const SharedZone = z.object({ type: z.literal('Feature'), properties: z.object({ ...ZoneProperties, default_language: Lang.default('en') }).strict(), geometry: ZoneGeometry });
// zones.yaml: zones that take their outline from another zone, of the story or shared, with their own name or family
export const ZoneUses = z.record(Id, z.object({ zone: Id, name: Translatable.optional(), family: Id.optional(), clip: z.array(z.string()).optional() }).strict());
// content/shared/zones/apart.yaml: pairs that cover the same land and stay apart, with the drawings as they were checked
const ZoneRef = z.string().regex(/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/, '<story>/<zone id>, or shared/<zone id>');
const Drawing = z.string().regex(/^[0-9a-f]{64}$/, 'a drawing hash, harita zones --apart writes it');
export const Apart = z.array(z.object({ zones: z.tuple([ZoneRef, ZoneRef]), why: z.string().min(1), drawings: z.tuple([Drawing, Drawing]) }).strict());
export const Route = z.object({
  type: z.literal('Feature'),
  properties: z.object({ id: Id.optional(), name: Translatable, style: z.enum(['solid', 'dashed']).default('solid'), arrows: z.boolean().default(true), offset: z.number().min(-20).max(20).default(0), color: Id.optional() }).strict(),
  geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(z.tuple([Lon, Lat])).min(2) }),
});

