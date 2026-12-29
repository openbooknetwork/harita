# Content layout

```
site.yaml                   main page title and intro, languages, story order; optional
content/
  shared/battles/<id>/      a battle any story can include, see Battles
  shared/images/<id>/       an image any story or battle can show, see Images
  shared/zones/<id>/        a zone any story can show, see Shared zones
  <story>/
    story.yaml              title, languages, map extent, countries, land, zone families
    shared/
      zones/*.geojson       zones used by more than one page
      routes/*.geojson
      markers.yaml
      battles/<id>/         a battle of this story alone
      images/<id>/          an image of this story and its own battles
    pages/
      010-1919/             a folder without page.yaml is a header in the left nav
        group.yaml          its title per language, optional, else the folder name
        010-may/            headers nest to any depth
          010-occupation/   a folder with page.yaml is a page
            page.yaml       date, when, title, bbox, which zones, routes, markers are on, sources
            text/<lang>.md  one file per language in story.yaml
            zones/, routes/, markers.yaml   same formats as shared/, scoped by convention only
        020-congresses/
        030-sakarya/        a folder with include.yaml places a battle's pages, see Battles
      020-1920/
.cache/harita/              elevation tiles harita cut and each story's cleaned zones, kept between runs
```

The number prefix on every folder sets the order, at each level. Nothing else does, so three pages on one day, a page
for a month and a page for a span of years sit side by side with no special casing. Leave gaps in the numbers, 010,
020, so a page can be inserted later.

Ids are global within a story and come from the folder name without its prefix. A zone, route or marker defined in any
page is visible to every page. The ids in a battle folder belong to the battle.

Story, battle, image and zone folders can sit in groups, folders that only order a library, at any depth:
`content/ottoman/ottoman-mehmed-ii/` or `content/shared/battles/ottoman/1402/ankara-1402/`. A folder that holds its
`story.yaml`, `battle.yaml`, `image.yaml` or `zone.geojson` is the item and gives the name, and a name stays unique
across the groups of a library. Commands name a story by its folder name, as in `--story ottoman-mehmed-ii`. A group
of stories holds other files too, such as notes. A story's `zones/` folders take subfolders for their zone files the
same way.

Every file is checked against a schema in `src/schema.mjs` before use. The build stops on the first bad file and lists
each problem with its field path, for example `bbox: Too small: expected array to have >=4 items` or `(root):
Unrecognized key: "markres"`. A misspelt key is an error. On top of the schema the build checks what spans files:
duplicate ids, references to zones, routes, markers or images that do not exist, missing translations, and the page
order against `when`.

## site.yaml

```yaml
title: Histories
intro: Pick a story.
languages: [en, tr]
default_language: en
stories: [turkiye-1919-1923]        # order on the main page, else alphabetical
theme: cool                         # cool, mono, navy, parchment, sepia; readers can switch
url: https://example.org/           # optional: where the site is published
repository: https://github.com/openbooknetwork/history   # optional: Contribute link on the main page,
branch: main                                            # and a "Source on GitHub" link on every story
assets:                                                 # the asset store, see Asset store
  url: https://assets.example.org/                      # where readers and builds read objects, ends in /
  bucket: example-assets                                # where harita upload writes them
  endpoint: https://<account id>.r2.cloudflarestorage.com   # the bucket's S3 API
pages:                                                  # the site's bucket, see Deploy
  bucket: example-site                                  # where harita deploy writes dist/, in the account of the endpoint
```

`harita build` needs `assets`, or `--local-assets` for a project without a store. `harita deploy` needs `pages`.

Without the file the main page takes the project folder name as its title and lists the stories alphabetically. The
story page's backlink shows the same title.

With `url`, every page carries a canonical link, hreflang links to its other languages, Open Graph tags for link
previews and JSON-LD for search engines. The build then also writes `sitemap.xml`, `robots.txt` and `llms.txt` for the
stories the main page lists. A story id names a folder beside the language folders of the main page, so it differs
from every language code.

## Languages

Content strings are English inline. Every other language lives in one catalogue per story,
`content/<story>/i18n/<lang>.yaml`, one per battle, image and zone folder, and one for the site, `i18n/<lang>.yaml`,
keyed by the stable ids the content already has:

```yaml
# Occupation, and the landing at Samsun
pages.occupation.title: "İşgal ve Samsun’a çıkış"
markers.samsun.note: "Mustafa Kemal karaya çıkar, 19 Mayıs 1919"
zones.british.name: "İtilaf (İngiliz) işgali, İstanbul ve Boğazlar"
```

Keys follow the content's ids:

| Where the English is | Key |
|---|---|
| `site.yaml` title, intro | `site.title`, `site.intro` (site catalogue) |
| `story.yaml` title, summary, span | `story.title`, `story.summary`, `story.span` |
| `story.yaml` labels names, a country's name on the map | `labels.<Natural Earth name>` |
| `story.yaml` tally label, note | `tally.label`, `tally.note`, or `tally.<id>.label`, `tally.<id>.note` for one of several figures |
| `group.yaml` title | `groups.<folder id>.title` |
| `page.yaml` date, title, sources, map_sources | `pages.<id>.date`, `pages.<id>.title`, `pages.<id>.sources.<n>`, `pages.<id>.map_sources.<n>` |
| an image or battle folder | the folder's own catalogue, see [Images](images.md) and [Battles](battles.md) |
| markers | `markers.<id>.label`, `markers.<id>.note` |
| zones, routes | `zones.<id>.name`, `routes.<id>.name` |
| emblem feature names | `emblems.<page id>.<feature id>` |

Long texts stay in `text/<lang>.md`. To add a language: list it in `story.yaml`, write the markdown files, then run

```
harita i18n <lang>
```

which writes or refreshes the catalogues with every key, the English source as a comment above each, and existing
translations kept. `harita i18n <lang> --story <id>` refreshes the catalogues of that story and of the battle, image
and zone folders it uses, and builds only that story to collect its strings, so a half edited story elsewhere leaves
it working. Keys that no longer exist move to a commented block at the end. A missing value falls back to English; the
build prints the coverage per language, and `harita build --strict` fails on any gap. Names (marker labels and battle
commanders), citations and photo credits show as written in the source. A catalogue lists one only when it has another
form in the language, such as a place name with its own spelling. These sit in a section at the end and never count as
missing. Interface strings, buttons, labels, messages and theme names, ship with harita in `src/i18n/<lang>.yaml`. For
a language harita does not ship in full, `harita i18n <lang>` also writes `i18n/ui/<lang>.yaml` in the project with
every interface key, the English above each, and whatever harita already has filled in; the project file wins key by
key. Interface gaps count in the coverage line and in `--strict` like content gaps, and a missing key shows in
English.

## Themes

A theme is a set of colour tokens with a light and a dark variant, following the reader's system setting. A variant's
optional `land` list holds up to eight tints for the countries, atlas style. The build picks one per country so that
no two neighbours match. Without the list every country is `paper2`, which is how `mono` stays grey. Harita ships
cool, mono, navy, parchment and sepia in `src/themes.yaml`. The site picks a default with `theme`, a story can
override it with its own `theme` key, and a dropdown on every page lets the reader switch. The choice is remembered
per browser.

A project adds its own under `themes:` in `site.yaml`, same shape as the built in file:

```yaml
themes:
  olive:
    name: Olive                     # other languages: themes.olive in i18n/ui/<lang>.yaml
    light: { paper: "#f2f3ea", paper2: "#e4e7d6", sea: "#d3dbd0", ink: "#242a1f", ink2: "#5f6a55", rule: "#bcc3ad", accent: "#a3362b", panel: "#fafbf3", route: "#5f6a55", border: "#75806a" }
    dark:  { paper: "#1d2119", paper2: "#2c3226", sea: "#141811", ink: "#e7e9df", ink2: "#a3aa97", rule: "#414838", accent: "#e2685b", panel: "#242a1f", route: "#a3aa97", border: "#8d9681" }
```

Zone colours belong to the families in `story.yaml`, not to the theme, so a story keeps its zone colours across
themes. A family can add a `pattern`, hatch, cross or dots, drawn in the family colour over the tint, for stories with
more families than distinct colours. The build warns when two families that share a page have the same pattern and
colours closer than 30 in CIELAB, in either the light or the dark variant. A family is one state, so a page shows each
family in one zone: two states of one family read as one state divided. `harita check` reports a family with two zones
on a page, the build warns about it, and `--strict` stops on it. Give each state a family of its own, and draw a state
that shows as two zones as one zone.

```
harita patterns          # list the pairs that look alike, per story
harita patterns --fix    # write a pattern into story.yaml for one family of each pair
```

The fix goes to the family of the pair that appears on fewer pages, with a pattern free on every page it appears on.
It edits the family's `{ ... }` line in place and repeats until no pair is left.

## story.yaml

```yaml
id: turkiye-1919-1923
title: Türkiye, 1919 to 1923
summary: From the occupation to the Republic.   # card text on the main page, optional
cover: izmir-quay-5b2e07            # card image on the main page, an image the story can show, optional
span: 1919 to 1923                  # card date line, optional, else the years from the pages' when
theme: navy                         # override the site theme for this story, optional
labels:                             # country names on the map, optional
  countries: true
  names: { Turkey: Anatolia, Syria: Ottoman Syria }   # in place of the country's own name
  hide: [N. Cyprus]                 # countries drawn without a name
languages: [en, tr]
default_language: en
extent: [25, 35.6, 44, 42.6]        # west, south, east, north
land: [Turkey]                      # zones are clipped to these countries
countries: [Turkey, Greece, ...]    # Natural Earth names, drawn with borders; lakes of 100 km2 and more show as water
families:
  british: { priority: 0, color: "#a06b1f", color_dark: "#d19b4a" }
  greek:   { priority: 3, color: "#2f6a9f", color_dark: "#6fa3d6" }
  held:    { priority: 0, color: "#c62828", pattern: cross }   # hatch, cross or dots over the tint
  reached: { priority: 0, color: "#111111", opacity: 0.7 }     # how strongly the zones tint the land, 0.1 to 1, 0.38 by default
  ottoman: { priority: 1, color: "#b8333a", aliases: [ottomans] }   # battle families that take these colours, see Battles
smoothing: 4                        # corner rounding passes before the clip
max_zoom: 14                        # how close a page and a reader can zoom, 11 to 16, 11 by default; relief tiles follow to 15
tally:                              # a figure shown on the map of every page, or several, optional, see Tally
  label: Estimated deaths
  note: Reconstructed from regional death rates (Benedictow 2021)   # optional
```

### Country names

`countries`, `land`, the names under `labels` and a zone's `clip` take the names of harita's atlas: Natural Earth at
1:10m, with one change. Natural Earth draws the Baikonur cosmodrome as a country of its own, a hole in Kazakhstan.
Harita joins it to Kazakhstan, so "Baikonur" is no name of the map and its ground is Kazakhstan's. A name the atlas
lacks stops the build, and a joined name is told the country to write in its place.

```
harita countries                      # every name, a line each
harita countries --json               # { "names": [...], "joined": { "Baikonur": "Kazakhstan" } }
harita countries 25 35.6 44 42.6      # the countries of a box: west, south, east, north
harita countries 25 35.6 44 42.6 --json
```

With a box it lists the countries with ground in it, each with that ground in km2, so that a base is told from a
state. Then it lists those with ground only within five degrees of the box. The build still draws such a country
where a story lists it, and stops on a listed country that lies beyond. `--json` gives `within` and `near`, each a
list of `{ name, km2 }`. A box runs from west to east inside -180 to 180, as a story's `extent` does: one that
crosses the date line is refused with the usage line and status 2.

A script takes the same atlas from `@openbooknetwork/harita/world`, which loads no engine. It never opens the
files of `world-atlas` itself: there Baikonur is still a country.

| Export | Gives |
|---|---|
| `countryNames()` | every name, sorted |
| `world()` | the countries as GeoJSON features; a ring that crosses the 180th meridian runs on past it |
| `atlas()` | the countries as a TopoJSON topology, for the border two countries share, with `topojson.mesh` |
| `countriesIn([w, s, e, n])` | `{ within, near }`, as the command gives them |
| `noCountry(name)` | `null` for a country, else one line that says what to write |
| `clipFault(names, countries)` | `null`, else the build's line for the first clip name that is not in `countries` |
| `joinedNames()` | each joined name with its host |

A labelled country shows its name in the reader's language: in English the Natural Earth name, in other languages the
short name that Unicode CLDR, in Node's ICU data, gives its ISO code. A country without an ISO code, such as N.
Cyprus, shows the Natural Earth name. The story's catalogue may give a country another name in one language, under
`labels.<Natural Earth name>`, and counts it as a name, see [Languages](#languages). `names` renames a country in
every language, translated like any other text. The browser lays out the names, so every script joins, reorders and
stacks its letters as it is written. A name in a script with capitals shows in spaced capitals.

## page.yaml

```yaml
date: 15 to 19 May 1919                       # display text, any wording
when: { from: 1919-05-15, to: 1919-05-19 }    # optional, for the order check; a year BC takes a minus,
                                              # as historians count it: -0335-03 is March 335 BC
title: Occupation, and the landing at Samsun
bbox: [25.5, 35.6, 43.5, 42.6]
camera: { pitch: 55, bearing: 20 }  # optional, the view in 3D, see Relief and 3D
zones: [british, greek1919]
routes: []
markers: [istanbul, izmir]
lakes: false                        # optional, the lakes as land, for a country drawn as a flag, see Lakes
tally: [12000000, 20000000]         # the story's tally by this page, see Tally
tally_year: 1919                    # optional, the year its figures are from
sources:
  - "Andrew Mango, Atatürk (1999), ch. 10."
map_sources:                        # optional, map data the page draws beyond the base map
  - text: "Lake Van: © OpenStreetMap contributors, ODbL"
    url: https://www.openstreetmap.org/copyright
```

A translatable field is written once, in the story's default language. Other languages come from catalogues, see
Languages below.

`when` is machine readable: a year, a year-month, or a full date, with `to` optional. The build fails when a page
starts before the page preceding it in folder order, naming both folders. Pages that share a `when` are fine. A page
without `when` is skipped by the check.

## text/<lang>.md

Markdown. A line of the form `@image <id>` places that image, see [Images](images.md), as a figure at that point in the
text. A line that opens with a number and a full stop stays text, as Turkish ordinals do ("21. yüzyılda"), so a text
has no numbered lists. Clicking a figure, or a marker's photo on the map, opens it large over the map.

A link to a marker id names a place the page marks: `[Gelibolu’ya](@gallipoli)`. The link text is free, so a Turkish
suffix stays in it. Pointing at the place, or reaching it with the Tab key, grows its marker and rings it in its
colour, and pointing at the marker tints the place in the text. On a phone, where the text and the map take turns, the
place reads as plain text. The id is one of the page's `markers`.
