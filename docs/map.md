# Routes, markers, tally, relief and lakes

## Routes

A GeoJSON Feature with a LineString geometry and properties `id`, `name`, `style` (`solid` or `dashed`), `arrows` and
`color`. A route draws itself on when a page first shows it, with chevrons along it pointing the way it was travelled,
from its first point to its last. Set `"arrows": false` for a line that marks a front or a border rather than a
movement.

`color` names the family that travels the route, such as `"color": "ottomans"`, and the line, its chevrons and its
legend entry take that family's colour. A route without it takes the theme's `route` colour, the grey of `ink2` in the
themes harita ships, for a route that belongs to no one side, such as a trade route.

The routes of one colour on a page are the legs of one march. When a march has two legs or more, each leg shows its
number at its start, in the order the page lists them, on the map and in the legend. The last leg has the full colour,
and the ones before it are lighter or darker, the earlier the more, keeping their hue. A route with `"arrows": false`
is no leg and keeps the full colour.

Routes travelled at the same time, such as the columns of one army, go in a list of their own in the page's `routes`:
`routes: [[column-west, column-east], pursuit]`. They draw together and count as one leg, with one number and one
shade.

A journey out and back is two routes, so each leg keeps its own arrows. Give the return an `offset` in pixels, for
example `"offset": 5`, and it runs beside the way out instead of on top of it; positive values shift to the right of
the direction of travel. Routes that are new on a page draw one after another, in the order the page lists them, so
the reader sees the first move first.

## Markers

```yaml
samsun:
  lnglat: [36.33, 41.29]
  icon: star                        # any Lucide icon name, see https://lucide.dev/icons
  color: greek                      # a family, or leave out for the accent colour
  image: samsun-1919-4be2a0         # optional, shows a photo thumbnail on the map
  label: Samsun
  note: Mustafa Kemal lands, 19 May 1919
  rank: 1                           # optional, a whole number: which of two icons shows where they would overlap
```

A marker's label and note hang under its icon. On a wider screen, a label that would cover another marker, another
label or a box over the map stands aside, at the nearest clear spot around its icon that lies closer to that icon than
to any other, and a thin grey line joins the two. Labels claim their spots in the order of the page's `markers`. A
label with no room for its note shows alone.

Two icons that would stand on each other show one at a time. The viewer measures them on the screen, at every zoom and
every size of window, so a page can mark two places a few kilometres apart in a frame of a thousand. The one of the
higher `rank` shows, and of equal rank the one the page's `markers` lists first. A battle's swords outrank every
marker. The other keeps its place, unseen, and the first carries a count of what waits under it, such as `+1`. A
marker comes forward when the reader points at its name in the text, taps the count, or zooms in until the two stand
apart, and what it then covers fades behind it. A tap on the map, or Escape, puts the page's own order back. A marker
that waits at a page's opening view and that the text does not link is one a reader finds only by the count, so link
it, rank it higher or leave it off the page.

On a phone held upright the labels stand in bands above and below the page's area, each joined to its marker by a thin
grey line, and the camera frames the page with room for the bands. A tap on a label or a marker shows its note.

## Tally

A story that follows a figure from page to page, such as the deaths of an epidemic, the size of an army or the dead
of a war, names it under `tally` in story.yaml. Each page of the story gives the figure by its date, one number or a
range from low to high:

```yaml
tally: 12000000
tally: [12000000, 20000000]
```

A story of several figures, four at most, or of one that needs a field of the table below, lists them in story.yaml in the order the map shows them:

```yaml
tally:
  figures:
    - { id: population, label: Population, note: Census and estimates }
    - { id: income, label: Income per person, currency: USD, digits: 3, from: independence }
```

| Field | Meaning |
|---|---|
| `id`, `label` | the name the pages use, and the one the reader sees |
| `note` | optional, where the figure comes from or what it counts |
| `currency` | optional, an ISO 4217 code: the figure is money, always written in full |
| `digits` | how many significant digits show, 1 to 6, 2 by default |
| `from` | the id of the page the figure starts on, the first page by default |

Its pages give the figures by id. From the page a figure starts on every page of the story gives it, and none before:

```yaml
tally: { population: 2000000, income: 4500 }
```

`tally_year` on a page says which year its figures are from, and the box shows it over them. Give it where the reader
could take the figures for those of the page's date, such as a census of 1860 on a page of 1826 to 1867. It is one
year for all the figures of the page:

```yaml
tally: { population: 81734 }
tally_year: 1860
```

A battle's pages show the figures of the story page before them, and their year. The map shows the labels and the page's figures in a
box at its top corner, written for the page's language, such as 12–20 million in English and 12–20 milyon in Turkish.
The box keeps one width through the story, that of its widest figures. A figure under 10,000 is written in full. A figure at 0 is left out, and a page with none has no box. The notes are in
a panel under the box: pointing at the box, or reaching its sign with the Tab key, shows it, and on a phone a tap on
the box opens and closes it. A phone shows the first figure in the box and the others in the panel.

## Relief and 3D

The map shades the relief from elevation tiles: Terrarium PNGs from the [terrain tiles on
AWS](https://registry.opendata.aws/terrain-tiles/). A story needs the tiles of its `extent` down to zoom 7, then of
each page's `bbox`, with a tenth more on every side, at the zooms the page opens at, up to one past the page's max
zoom and at most 15. `harita upload` cuts them into `.cache/harita/` in the project and puts them in the [asset
store](store.md), and the map reads them from there. A `--local-assets` build copies them to
`dist/assets/terrain/`. The sea is flattened to 0 m and stays unshaded. A country sized story comes to about 25 MB, of
which a reader downloads only the tiles in view. The shading takes its colours from the theme.

The map opens flat and north up. A 2D | 3D switch at the top of the map tilts it over the 3D terrain, and the browser
remembers the choice for later pages. In 3D a page tilts with its own `camera`, else with the defaults:

```yaml
camera: { pitch: 55, bearing: 20, exaggeration: 2 }
```

`pitch` is the tilt in degrees from straight down, 10 to 60, 50 by default. `bearing` turns the view clockwise from
north, 0 by default. `exaggeration` multiplies the heights, 2 by default. In 3D the reader can turn and tilt the view
by dragging with the right mouse button or with Ctrl held, or with two fingers. The next page opens at its own view.

## Lakes

Natural lakes of 100 km2 and more show as water, cut out of the land and the zones. A page that shows a country as a
flag can have them as land:

```yaml
lakes: false
```

The land, the zones, the borders and the coast line lose the lakes together, on that page alone. A lake is filled where
one country surrounds it whole. A lake that a border crosses stays water, and so does a hole that several touching
lakes make. A zone fills the lakes it surrounds whole.

The "Map data" list names Natural Earth for borders, coasts and lakes and every elevation source whose area overlaps
the story's extent, each with the credit its licence asks for.
