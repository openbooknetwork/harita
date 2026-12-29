# Harita

The map engine of the Open Book Network. It draws zones, routes, markers, battles and relief on a MapLibre map.

Harita runs under [kitap](https://github.com/openbooknetwork/kitap). Kitap builds the book: its pages, texts,
images, translations and the site. Harita draws the map beside each page's text.

```yaml
# page.yaml
date: "1420"
title: "Plzeň and Nekmíř"
harita:
  bbox: [12.95, 49.55, 14.6, 50.2]
  zones: [prague-1420]
  routes: [zizka-1419-plzen]
  markers: [plzen-1419]
```

`example/` is a content project of one story that uses every kind of content file.

## Set up a content project

Content lives in its own project folder, which depends on harita. Node 22.12 or later.

```
mkdir my-history && cd my-history
npm init -y
npm install @openbooknetwork/harita
```

Add to `package.json`:

```json
"scripts": { "build": "harita build", "dev": "harita dev" }
```

And to `.gitignore`:

```
.cache/
content/**/images/**/image.*
!content/**/images/**/image.yaml
```

Then write `site.yaml` and a first story:

1. Create `content/<id>/story.yaml` and one page folder with a `page.yaml` and a text file per language.
   [Content layout](docs/content.md) has every file.
2. `npm run dev` builds the site, serves it at http://localhost:8080/ and rebuilds on each change.
3. `npx harita check <id>` prints every problem in the story's pages, or `ok`. It tests the zones as the build
   does: zones of two families that share a page and overlap by more than 1 km2 are a problem, each pair a line,
   so a story that checks `ok` is one whose zones build. The cleaned zones are kept in `.cache/`, so the check
   takes about a second while the zones stand as they were, and minutes after a zone, a page's list of zones or
   harita itself changed. It skips the elevation tiles. `--places` also lists the markers a text names without a link.
4. `npm run build` writes the static site to `dist/`.

A project without an asset store builds with `harita build --local-assets`.

## Commands

| Command | What it does |
|---|---|
| `harita build` | writes the site to `dist/`; `--strict` fails on a gap, `--only` and `--story` build one story |
| `harita dev` | watches, rebuilds and serves |
| `harita check <story>` | checks a story's pages in about a second |
| `harita check collections` | checks the files of `collections/`, each a set of stories under a title |
| `harita i18n <lang>` | writes or refreshes a language's catalogues |
| `harita image <file or url> <name>` | adds an image |
| `harita rehash` | writes each image's hash again after an original changed |
| `harita upload` | puts a story's images and elevation tiles in the asset store |
| `harita deploy` | puts `dist/` in the site's bucket |
| `harita worktree <story>` | makes a git worktree for the story's branch and sets it up |
| `harita zones` | finds zones of different stories that cover the same land |
| `harita zones --check --story <story>` | checks a story's zones as the build reads them, before any page is drawn |
| `harita patterns` | finds zone families whose colours look alike |
| `harita coast` | prints the coast inside a box, for a battle plan |
| `harita countries` | prints the country names of the map, or the countries of a box |

The first ten are kitap's commands, run with the map engine. The last five are harita's own.

## Reference

| Read | For |
|---|---|
| [Content layout](docs/content.md) | the folders, `site.yaml`, `story.yaml`, `page.yaml`, texts, languages, themes |
| [Zones](docs/zones.md) | drawing zones, sharing them between stories, `harita zones` |
| [Routes, markers, tally, relief and lakes](docs/map.md) | the rest of what a page puts on the map, and 3D |
| [Battles](docs/battles.md) | battle cards, battle pages, emblems and battle plans |
| [Images](docs/images.md) | image folders, `harita image`, the sizes |
| [Building and the site](docs/site.md) | what a build writes, the URLs, the watcher |
| [Asset store](docs/store.md) | the bucket for images and tiles, `harita upload`, the strict check |
| [Deploy](docs/deploy.md) | the site's bucket, the Worker, the Cloudflare setup |
| [Use as a library](docs/library.md) | the commands as functions |

## Develop harita

```
npm test                                                    # builds a copy of example/ and checks the errors
cd example && node ../bin/harita.mjs build --local-assets   # the example as a reader sees it, in example/dist/
```
