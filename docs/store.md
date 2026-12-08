# Asset store

Images and elevation tiles live in an object store that speaks the S3 API, such as a Cloudflare R2 bucket. Git holds
each image folder's `image.yaml`, and every object's key follows from it, so a fresh clone builds and shows every
image without the files. The store holds and serves the files, and harita computes every key and hash:

```
images/<sha256>/<id>.<ext>            the original, as added
images/<sha256>/s1/<id>-1280.webp     the original fitted inside 1280 × 1280
images/<sha256>/s1/<id>-320.webp      the original fitted inside 320 × 320
terrain/v1/<z>/<x>/<y>.png            an elevation tile
meta/<story>/<root hash>.json         the story's hash tree
meta/<story>/latest.json              the root hash of the story's newest tree
```

New bytes give new keys, and an uploaded key keeps its content, so objects are served as immutable for a year. `s1`
counts the versions of the WebP sizes and `v1` those of the tile cut, and a new version moves those objects to new
keys.

## harita upload

`harita upload [--story <id>] [--dry-run]` puts the objects a story needs into the bucket, or those of every story. It
lists the bucket once, a thousand keys a request, to find what the store lacks. For each image the store lacks it
takes the original from the folder, else from the store, else from `url`, checks it against `sha256` and the rules in
[Images](images.md), and makes the WebP sizes. It cuts the missing tiles into `.cache/harita/` and uploads each object
with `Content-MD5`, eight at a time, trying a failed request five more times over half a minute. The story's hash tree
goes last, then `latest.json`. A run cut short writes no tree, and the next run puts the rest. On a terminal a line
per story counts the objects as they go up, and at the end it prints a summary such as `uploaded 34 images (12.1 MB)
and 812 tiles (21.4 MB), 1,180 were in the store`.

The credentials come from `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, the S3 credentials of an API token for the
bucket. `--dry-run` lists what would go, reads through `assets.url` alone and needs no credentials.

## The strict check

A story's hash tree has a directory per image folder the story shows, with the image's three keys, and a directory
`terrain/<z>` per zoom level with the story's tiles at that zoom. A directory's hash is the sha256 of its sorted keys,
and the root hash the sha256 of the sorted lines `<directory hash> <directory>`.

`harita build --strict` fails when the store lacks an object a page links to, and names the image folders, the count
of missing tiles and `harita upload --story <id>`. `--strict --no-store` runs every other strict check and leaves the
store unasked, for a story whose images are not uploaded yet. For each story it requests the meta file of the tree's
root hash, which exists once the story is complete. Else it reads the tree `latest.json` names, and asks for the first
byte of each key of the directories that differ that the stored tree lacks. A story without `latest.json` fails at
once. An unchanged story costs one request, and every request goes through `assets.url`, so the check needs no
credentials. A build without `--strict` asks the store nothing.

## --local-assets

`harita build --local-assets` copies each original on this machine to `dist/assets/<key>`, which every use of the
image links, and the elevation tiles to `dist/assets/terrain/`. An image without its original here links its `url`,
else the original in the store. `harita dev` builds this way, so a story shows its new images before any upload, and a
reviewer sees a pull request's images through their `url`. A project without a store, such as `example/`, builds this
way too.

## Workflow for a story

1. Add images with `harita image`, by URL where the original has one, and write the story.
2. `harita dev` shows the story.
3. Before release, a maintainer runs `harita upload --story <id>`.
4. `harita build --strict --story <id>` passes once the store holds every object the story links to.
5. Merge, then release. CI builds with `--strict` and deploys.

A contributor adds each image by URL: a Commons thumbnail, or for their own file an attachment on their pull request.
Maintainers hold the bucket's write credentials, and before merging they run `harita upload --story <id>` on the
branch, which downloads each original from its `url`.

## A Cloudflare R2 bucket

- A custom domain for the bucket gives `assets.url`. Turn off the bucket's `r2.dev` URL, which skips the cache.
- CORS on the bucket: origins `*`, methods `GET` and `HEAD`, so the map fetches tiles from the store.
- A bucket lock rule on the prefix `images/` with no end date makes the store refuse to delete or overwrite an image
  object. The bucket holds the only copy of most originals.
- A cache rule for the domain: eligible for cache, edge lifetime from the object's `Cache-Control`, and 404 answers
  left uncached, so a strict build right after an upload sees the new keys.
- A response header rule for paths ending in `.svg`: `Content-Security-Policy: default-src 'none'; style-src
  'unsafe-inline'; img-src data:`, so an SVG opened on its own runs no script.
- An API token with Object Read and Write on the bucket alone. Its S3 credentials go to the maintainers who upload,
  and CI holds none.
