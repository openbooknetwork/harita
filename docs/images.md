# Images

Every image is a folder of its own, so a story, its pages and its battles store one image however often they show it.
Git holds the folder's text files, and the original stays on the machine that added it. The [asset
store](store.md) holds the original and its sizes.

```
content/shared/images/hastings-knights-3f9a1c/      any story or battle can show it
content/<story>/shared/images/<id>/                 that story and its own battles can show it
  image.yaml           caption, credit, source, url, file, sha256
  i18n/<lang>.yaml     the caption in other languages, keys image.caption and image.credit
  image.jpg            the original, image.<ext>, ignored by git
```

```yaml
# image.yaml
caption: Norman knights and archers on the Bayeux Tapestry
credit: Wikimedia Commons, public domain        # optional
source: https://commons.wikimedia.org/wiki/File:Bayeux_Tapestry_scene51_Battle_of_Hastings_Norman_knights_and_archers.jpg
url: https://upload.wikimedia.org/wikipedia/commons/thumb/…/1280px-Bayeux….jpg   # optional, the download
file: image.jpg                                  # the original's name in the folder
sha256: 9c1e…                                    # of the original, harita image and harita rehash write it
default_language: en                             # the language of the caption, en by default
```

The folder name is the image's id: a name and six hex digits, so two images added at the same time on different
branches get different folders. A text shows the image with `@image hastings-knights-3f9a1c`, a marker with `image:`,
a battle card in its `images` list and a story's `cover` names it as well.

`harita image <file or url> <name> --caption <text> [--credit <text>] [--source <url>] [--story <id>]` adds an image
and prints its id. Given a URL, such as a Commons thumbnail or an attachment on a GitHub pull request, it downloads
the original into the folder and writes `url`. It first looks through every image folder for the same `source` page,
then for the same bytes, whether the folder's original is on this machine or not. A folder that holds the image
already is used again, and one of another story moves to `content/shared/images/` so that both stories show it. Else
it makes a folder with a fresh suffix, in `content/shared/images/` or with `--story` in the story's, with the default
language of the story or of `site.yaml`. `findImage` in the library runs the same lookup, so a download script can
skip what the content holds.

An original is at most 20 MB, holds bytes of the format its extension names, and carries no location in its EXIF or
XMP metadata. An SVG may not hold a script, an event attribute such as `onload` or a reference to another file.
`harita image` and `harita upload` refuse any other original, and harita leaves an original's bytes as they are.

`harita upload` makes two WebP sizes of every original, fitted inside 1280 × 1280 and 320 × 320 pixels. A JPEG, PNG,
GIF or WebP keeps its size where it is smaller, an SVG is drawn at each size, and an animated GIF stays animated. The
quality is 80, and 90 for a PNG or SVG, so the lettering of maps and diagrams stays sharp.

| Use | Object |
|---|---|
| marker photos | the 320 px size |
| text images, battle card slides, the lightbox, covers on the main page | the 1280 px size |
| `og:image` and the Markdown export | the original, and for `og:image` of an SVG the 1280 px size |

`harita build --strict` holds every original on this machine to the `sha256` its `image.yaml` records. After an
original changes, `harita rehash` writes its `file` and `sha256`, and removes `url`, which downloads the old bytes.

Moving an image folder from a story's `shared/images/` to `content/shared/images/` keeps every reference to it
working, and its objects in the store.
