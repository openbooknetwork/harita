# Zones

A zone is a GeoJSON Feature with a Polygon geometry, or a MultiPolygon for a state whose land lies in parts, such as a
town cut off inland, and these properties:

```json
{ "id": "greek1920", "family": "greek", "name": { "en": "...", "tr": "..." }, "clip": ["Turkey"] }
```

Draw zones rough. The build first subtracts from every zone the zones of families with a lower priority number that
share a page with it, so neighbours of different families meet along one edge. It then treats all zones as one
coverage: every boundary splits into arcs between nodes, the points where three or more zones meet or two part ways,
and each arc is rounded once with its nodes held in place. Neighbours keep a common edge however many zones meet at a
point, so rounding opens no gaps. Last, each zone is clipped to the land polygon, or to the countries in its own
`clip` list when given, which keeps coasts exact. Zones in the same family never cut each other, so one family holds
several dated shapes. The story ships all zones as one TopoJSON topology, which stores an edge that several zones
share once. Each edge keeps the detail that the closest page showing it needs, plus one zoom level.

The clipping is slow, so the build trims and clips a zone in groups of polygons that touch, and does the same work
once. For every story of the history book this gave the same shapes, byte for byte, as cutting each zone whole. On
another drawing a zone may differ from that by one needless point on a straight line, or by the last digit of a number.
Two zones that the build trimmed apart are checked in full for an overlap when their polygons, one by one, overlap by
more than 0.5 km² in all. That is half of the 1 km² that stops a build: a wide margin in practice, and not a proof.

Drawing rules that follow from this:

- Close every ring: its last point is its first one again. The build refuses a zone with an open ring and names the
  file.
- Extend a zone into the sea freely. The coast comes from the clip.
- Overlap a neighbour of higher priority on purpose, and only on the side where that neighbour is. The build trims the
  overlap along the neighbour's edge.
- A page shows each family in one zone, see [Themes](content.md#themes).
- The build fails when a zone is left with land outside the clip or overlaps another family by more than 1 km². It
  lists pieces under 50 km² so a stray sliver is visible next to the real islands.
- A `clip` names countries of the story's `countries` list, by the names of harita's atlas, see
  [Country names](content.md#country-names). Any other name stops the build. The build never reads one name as
  another: a clip by "Baikonur" read as Kazakhstan would cut the zone to a country 400 times the size.

## Check the zones before the pages

`harita check <story>` needs a story with pages, and it cuts the zones, which takes minutes for a story of the whole
world. `harita zones --check --story <id>` reads the zones alone, with the code the build reads them with:

- `story.yaml`: its form, the family aliases, each name of `countries`, `land` and `labels`.
- Each zone file in `shared/zones/` and in the page folders: its form, its family, its `clip` names, its id.
- Each entry of a `zones.yaml`: the zone it names, its family, its `clip` names.
- Each zone that a `page.yaml` or an `include.yaml` of the story names: that it exists, and, for a zone of
  `content/shared/zones/`, its form, its family and its `clip` names. Nothing else of those two files is read.

It prints a line for each fault and exits 1. It prints nothing and exits 0 where there is none. It cuts nothing, so it
takes under a second, and it passes a story that has no page yet. A shared zone that no page, include or entry of
the story names is not read. Overlaps, and land left outside a clip, are found only by `harita check`, which cuts.
The same lines come from `zoneFaults({ root, story })`.

## Shared zones

A zone several stories show, such as the Ottoman lands of 1402 in the stories of Bayezid I and of Timur, lives in
`content/shared/zones/<id>/` and is drawn once:

```
content/shared/zones/ottoman-1402/
  zone.geojson         the zone as above, without an id: the folder name is the id
  i18n/<lang>.yaml     the name in other languages, key zone.name
```

A page or an `include.yaml` names it by id, as a zone of the story. Its `family` is the story's family of that id or
alias, see [Battles](battles.md), and its `clip` countries are the story's. The story trims and rounds it with its own
zones, so each story draws it to fit. `default_language` in its properties gives the language of its name, en by
default. End the id with the year, as for battles.

A story that shows the outline of a zone under its own name or in its own family writes a `zones.yaml`, in `shared/`
or a page folder, as it writes a `markers.yaml`:

```yaml
# content/viking-age/shared/zones.yaml
sicily-970:  { zone: sicily, name: Emirate of Sicily, family: islam }
sicily-1066: { zone: sicily-970, name: Norman Sicily }   # the outline of a zone of the story, its family too
```

Each entry is a zone of the story with its own id. `zone` names the zone whose outline it takes, of the story or
shared. `name` and `family` replace that zone's where they are given, so the colour and the pattern come from the
family the story chose. The name is the story's text, translated in its catalogue as `zones.<id>.name`. The entry is
cut to the countries of its own `clip`, else to the story's land, whatever the clip of the zone it names.

`harita zones` finds the zones of different stories that look like one region. Names can mislead, and two hands draw
one border with different points, so it compares land: each zone cut to the Natural Earth land it covers, at 1:50m and
without the large lakes, then the land both cover over the land either covers. It prints the pairs at 90% or more, the
same land from 98%, a copy of the same drawing found by a hash of its points, the widest gap between the two borders
in km and where it is. It writes `.cache/kitap/zones.html` to look at them, the two zones over the land with the gap
marked.

```
harita zones                            # every pair of zones of two stories, or of a story and content/shared/zones/
harita zones --same-story               # pairs within one story too, where dated shapes of a family overlap on purpose
harita zones --like new.geojson         # the zones a zone about to be added looks like
harita zones --story timur              # the pairs of one story's zones alone
harita zones --json                     # the same pairs for a script, see below
harita zones --share timur/ottoman-1402 --replace rise-of-the-ottomans/ottoman-lands-1402
harita zones --apart napoleonic-wars/sicily-1799 viking-age/sicily-970 --why "the Bourbon kingdom, the emirate"
```

`--json` prints one object in place of the lines: `pairs`, the pairs that stand, `kept`, the pairs kept apart, and
`stale`, the entries of `apart.yaml` that name a zone that is gone. A pair has `zones` (`<story>/<id>`, `shared` for a
zone of the book), `families`, `overlap` from 0 to 1, `same_land`, `same_drawing`, `rings` (the outlines each drawing
is made of, holes too), `gap_km`, `gap_at` and, where it is kept, `why`. It goes with `--like`, `--same-story` and
`--story`, and it writes no `zones.html`: a script reads the object.

`--story <id>` compares that story's zones with every other zone and leaves the pairs of two other stories out. It
measures only the zones whose box meets one of the story's, so it is the one to run for a story in its own worktree:
the whole book is measured where the whole book is built.

`--share` moves a story's zone into `content/shared/zones/` with its translated name, and the story's pages name it as
before. Each `--replace` zone of another story takes the shared outline through a `zones.yaml` entry beside it that
keeps its id, name and family, so its pages and catalogue stay as they were.

Two zones that cover the same land and stay apart, two states on one island, go into `content/shared/zones/apart.yaml`
with `--apart` and the reason. The list keeps both drawings' hashes, so a pair comes back when either zone is redrawn,
and an entry whose zone is gone is reported. A copy cannot be kept apart: one outline under two names is `--share`
with `zones.yaml`.

Every build runs the same comparison: it warns about the pairs, the pairs kept apart left out, and writes
`.cache/kitap/zones.html`. `harita build --strict` stops on a zone that copies another one. The land cuts and the
overlaps are kept in `.cache/kitap/` by the drawings they come from, so a build measures only the zones that changed.
A linked git worktree also reads what its main checkout has measured, and writes its own file alone.
