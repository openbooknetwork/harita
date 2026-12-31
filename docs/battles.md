# Battles

A battle is a folder that holds its card, its pages and its translations. A story includes the folder, so two stories
that cover one battle share it. The folder sits in `content/shared/battles/<id>/`, where every story can use it, or in
`content/<story>/shared/battles/<id>/` for one story. The folder name is the battle's id. End it with the year,
`kosovo-1389` and `kosovo-1448`, so that battles of one place stay apart.

```
content/shared/battles/ankara-1402/
  battle.yaml            the card, colours and zoom
  markers.yaml, routes/  optional, markers and routes for the battle's pages
  i18n/<lang>.yaml       the battle's catalogues
  pages/                 optional, the battle's pages, in the format of a story's pages/
```

The card shows as a crossed swords marker and opens on the map in the shape of a Wikipedia infobox: name, date,
result, one column per side with commanders, strength and casualties, photos stepped with arrows, and a source link.
An optional `front` line is drawn while a page shows the battle. On a map 700 px wide or more the card opens docked at
the map's end edge, and the page's frame fits the room beside it. Closing the card gives the frame the whole map, and
the marker opens the card again. A narrower map shows the card above the marker. On a phone the card stands at the top
of the page's text, under its title, the marker pulses faintly, and a tap on the marker opens the text at the card.

```yaml
# battle.yaml
lnglat: [32.95, 40.03]
name: Battle of Ankara
date: 20 July 1402
result: Timurid victory
source: https://en.wikipedia.org/wiki/Battle_of_Ankara
front: [[32.90, 40.05], [32.98, 40.00]]   # optional
default_language: en                      # the language this folder is written in, en by default
max_zoom: 14                              # optional, how close the battle's pages zoom, when closer than the story's
families:                                 # the colours the sides, battle plans and markers name
  ottoman: { color: "#b8333a", color_dark: "#e0646a" }
  timurid: { color: "#2f6a9f", color_dark: "#6fa3d6" }
images: [bayezid-captive-5c01d7]          # optional, stepped through with arrows on the card
sides:
  - name: Timurid Empire
    color: timurid                        # a family of the battle or a hex colour
    commanders: [Timur, Shah Rukh]
    strength: 140,000
  - name: Ottoman Empire
    color: ottoman
    commanders: [Bayezid I]
```

A side that several forces made up names them in `forces`, two or more, and the card shows each with its own colour,
commanders, strength and casualties. The side's own fields then tell what holds for the whole of it.

```yaml
sides:
  - name: Allies
    forces:
      - name: British Fourth Army
        color: britain                    # a force with no color takes its side's
        commanders: [Henry Rawlinson]
        strength: About 1,600 guns and 150 tanks
      - name: Australian Corps
        color: australia
        commanders: [John Monash]
  - name: German army
    color: germany
    casualties: About 5,100 taken prisoner on 29 September
```

A story shows a battle in one of two ways:

- A page with `battle: ankara-1402` shows the card. One battle per page keeps the map readable.
- A folder in the page tree that holds an `include.yaml` places the battle's pages there, under a header with the
  battle's name. The folder's number sets the place, and the `when` check runs over the battle's pages where they sit.

```yaml
# content/timur/pages/030-anatolia/040-ankara/include.yaml
battle: ankara-1402
zones: [timurid-1402, ottoman-1402]   # optional, story zones shown on every page of the battle
markers: [ankara]                     # optional, story markers shown on every page of the battle
```

A battle's page is a folder with `page.yaml` and `text/<lang>.md`, and optionally `markers.yaml` and `routes/`, as in
a story. Its zones come from the include, and `battle: true` opens the battle's card. Its markers and routes are the
battle's own. A battle shows the images of `content/shared/images/`, and a story's own battle those of the story as
well. In the story the page's id is `<battle>-<page>`, so its address is `/timur/en/ankara-1402-deployment/`.

A battle family takes the colours of the story family with the same id, so the battle's sides match the story's zones.
A story family with another id lists the battle's in `aliases`:

```yaml
families:
  timur: { priority: 1, color: "#2f6a9f", aliases: [timurid] }
```

A battle family that no story family matches keeps the battle's colours, and the build prints a warning.

The battle's other languages come from its `i18n/<lang>.yaml`, keyed like a story's catalogue with `battle.` in front
of the card's fields: `battle.name`, `battle.sides.0.name`, `battle.sides.0.forces.1.name`, `pages.deployment.title`.
`harita i18n <lang>` writes it.
A battle shows in every language of the story that uses it, and a string or a text it lacks shows in its
`default_language`. The build prints each battle's coverage, and `--strict` fails on a gap.

## Emblems

A page can draw a decorative emblem on the map as geometry, so it zooms with the map:

```yaml
emblem: { kind: crescent-star, center: [35.4, 39.1], width_km: 320, color: "#ffffff" }
```

The kind names `plugins/emblems/<kind>.mjs` in the content project, else an emblem harita ships, so a project file of
the same name replaces a built-in kind. A plugin exports a function `(params, { turf, families }) =>
FeatureCollection` of polygons. `families` is the story's families from `story.yaml`, or on a battle's page the
battle's from `battle.yaml`.

Each feature's properties set how it looks and what the reader can point at:

- `family`: filled with that family's colour, the light or the dark one to suit the theme.
- `color`: the fill when there is no `family`, a hex colour the same in every theme.
- `id`: features that share an id highlight together, so a shape drawn in several pieces acts as one.
- `hit`: true for a feature that is never drawn and only widens the area the reader can point at, such as the gaps
  between the pieces of a dotted line.
- `name`: shown beside the pointer when the reader points at the feature, or at the top of the map after a tap, while
  the rest of the emblem fades and the feature gains an outline. A named feature needs an `id`. Other languages come
  from the catalogue under `emblems.<page id>.<id>`.

## Battle plans

`battle-plan` ships with harita. It draws a battle at one moment: troops, movements, water and works, with sizes in
metres.

```yaml
emblem:
  kind: battle-plan
  land:    [{ area: [[lon, lat], ...] }]
  water:   [{ path: [[lon, lat], ...], width: 80 }, { area: [[lon, lat], ...] }]
  works:   [{ side: rome, path: [[lon, lat], ...], width: 40, style: trench }]
  units:   [{ side: carthage, type: infantry, at: [lon, lat], width: 1800, depth: 400, facing: 315, bow: 300 }]
  arrows:  [{ side: rome, path: [[lon, lat], ...], width: 160, style: dashed }]
  clashes: [[lon, lat], { at: [lon, lat], size: 250 }]
  blasts:
    - at: [lon, lat]
      name: Below the bomb
      rings: [{ radius: 1600, name: Total destruction }, { radius: 3000, name: Heavy damage }]
      burnt: [{ area: [[lon, lat], ...], name: The burnt city }]
```

- `side` is a family of the story, or of the battle on a battle's page, `neutral` for grey, or a hex colour. Water
  takes the `water` family when there is one, else a blue.
- `land` fills ground that the base map's coast misses at the scale of a battle, such as an island in an estuary, in
  the land colour of the nearest country in every theme. Water drawn after it cuts channels through it.
- `facing` is the compass bearing a unit faces. `width` runs along its front and `depth` from front to back. `bow`
  bends the front: a positive value pushes the centre towards the enemy, a negative one draws it back.
- `count` sets the number of pieces in a unit drawn as a row, and `rows` the lines of ships or wagons. A wagon fort
  spreads its `count` wagons round the ring, and `gaps: [0, { bearing: 135, wagons: 3 }]` leaves wagons out at those
  compass bearings from its centre, for a gate, an opening or a breach.
- Arrows curve through their points. `dashed` marks a retreat, and `fire` marks shooting, drawn as three thin arrows
  that spread towards the target. Each arrow has a thin edge in the paper colour, and a later arrow draws over an
  earlier one.
- A work is a straight wall `width` metres thick, a zigzag with `style: trench`, or a row of links `width` metres wide
  with `style: chain`, for a boom across a harbour.
- A blast marks the ground below a bomb with the atomic sign, `size` metres across, or no sign with `sign: none`. Each
  ring lies `radius` metres from that point, true to scale, and shows its name and distance on the map. Rings go from dark
  red inside to yellow outside unless a ring sets its own hex `color`. `burnt` outlines the land that really burnt, which is
  seldom a circle.
- Any unit, arrow, work or water can carry a `name`, shown when the reader points at it. Pieces with the same `id`
  highlight together, and other languages come from the catalogue as for any emblem.

| type         | drawn as                              | for                                     |
| ------------ | ------------------------------------- | --------------------------------------- |
| `infantry`   | a block with an X                     | foot soldiers, the default              |
| `cavalry`    | a block with one diagonal             | horsemen                                |
| `knights`    | a block with two diagonals            | knights, cataphracts, heavy cavalry     |
| `pikes`      | files ending in points                | a phalanx, pikemen, hoplites            |
| `light`      | a loose row of squares                | skirmishers, slingers, javelin men      |
| `archers`    | a loose row of chevrons               | archers, crossbowmen                    |
| `irregular`  | the outline in dashes                 | militia, tribesmen, guerrillas          |
| `elephants`  | a row of discs                        | war elephants                           |
| `chariots`   | cars between two wheels, with a pole  | chariots                                |
| `siege`      | wedges on a base                      | siege engines, towers, rams             |
| `artillery`  | wheels with a barrel to the front     | guns                                    |
| `armour`     | a block with a track cut into it      | tanks, armoured vehicles                |
| `aircraft`   | planes in a V                         | air units                               |
| `ships`      | a line of hulls                       | fleets                                  |
| `submarines` | hull outlines                         | submarines                              |
| `camp`       | a square ring                         | a camp                                  |
| `square`     | a square ring                         | an infantry square                      |
| `fort`       | walls round a court, corner bastions  | forts and castles, `width` across       |
| `wagons`     | carts end to end, chained, a board to the front | war wagons in a line, `rows` lines on the march |
| `wagon-fort` | carts chained in an oval ring, boards outwards | a wagon fort, `depth` 0.6 of `width` unless set |
| `handguns`   | a loose row of squares with a barrel each | handgunners, arquebusiers, musketeers  |
| `pavises`    | a row of tall shields                 | pavise bearers, a shield wall           |
| `fighter` | planes in a V | fighters |
| `dive-bomber` | cranked wings, fixed wheels | dive bombers |
| `heavy-bomber` | four engines, twin tail | heavy bombers |
| `transport-plane` | two engines, a wide body | transport planes |
| `carrier` | a flat deck with a bridge at its edge | aircraft carriers |
| `battleship` | a hull with three big turrets | battleships |
| `cruiser` | a slimmer hull with two turrets | cruisers |
| `destroyer` | a small narrow hull, two funnels | destroyers, escorts |
| `merchant` | a blunt hull with holds | merchant ships, troopships |
| `landing-craft` | an open box, ramp down | landing craft |
| `v1` | a small body with short wings | V-1 flying bombs |
| `v2` | a rocket with fins | V-2 rockets |
| `paratroops` | parachutes, upright on the map | airborne troops |
| `rocket-launcher` | rockets on a rack | Katyusha, Nebelwerfer |

The types from `fighter` down are silhouettes seen from above. In the same `width` and `depth` a destroyer draws
smaller than a battleship and a fighter smaller than a heavy bomber. `count` sets how many a unit shows, and `rows` the
lines of ships. A single carrier or battleship is the default, so give it `width` alone or set `depth` to its length.

A battle plan of one or two kilometres needs a closer zoom than the default, so a battle with battle plans sets
`max_zoom` in `battle.yaml`. The example's battle draws one.

A battle with several phase pages is easier to lay out from a script than by hand. The script works in a local frame,
metres along and across the battle line, and writes each phase into its page:

```js
import { frame, planWriter } from '@openbooknetwork/harita/plans';

const writePlan = planWriter('content/punic-wars');    // the story folder, or a battle folder
const f = frame([16.133, 41.297], 330);   // origin [lon, lat]; u runs along bearing 330, w along 330 + 90
f.p(1800, -500)                           // [lon, lat] of the point u = 1800 m, w = -500 m
f.path([[0, 0], [1800, -500]])            // the same for a list of points
f.face(90)                                // the compass bearing of +w, for a unit's facing
f.box([[-3000, -2000], [3000, 2000]])     // a bbox around local points, padded by 400 m
writePlan('pages/040-second-war/010-invasion/050-cannae/020-cannae-deployment', { emblem, markers, show, routes, bbox });
```

`writePlan` sets the page's `emblem` and `bbox`, writes its own markers to `markers.yaml` and its routes to `routes/`,
and sets the `markers` and `routes` lists. `show` adds markers defined elsewhere. Routes next to each other with the
same `group`, such as `group: 'columns'`, go in the `routes` list as one group. The page keeps every other key and its
comments.

`harita coast <country> <w> <s> <e> <n>` prints the coast the map draws inside a box, as `[lon,lat]` points, so a
plan's water and walls can follow it. The same list comes from `coast(country, [w, s, e, n])` in
`@openbooknetwork/harita/plans`. The country is a name of harita's atlas, see
[Country names](content.md#country-names).
