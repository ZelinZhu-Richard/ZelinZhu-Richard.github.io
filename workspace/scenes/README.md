# Scenes

Large illustrations for the inner pages, rendered from the homepage's own world (the room in
`workspace/home/ROOM.md`). Everything is made here from code: Blender geometry and shaders built by
script, textures painted with numpy and Pillow. No downloaded images, models, fonts, HDRIs or textures
(the plates' captions are set in the macOS system mono and rasterised into the image; no font ships).

| Published path | Size | What it is |
|---|---|---|
| `/scenes/research-hero.webp` | 1800 × 1500, alpha, ≤ 200 KB | Research's hero object: the brass loupe resting on a fanned stack of printed image plates (STORYBOARD.md §13), three-quarter from above. A cool violet-blue key from the upper left, a thin amber rim on the brass only. Every frame edge fades to transparent along a rounded curve, so it can bleed off the right edge of the page with no frame showing. |
| `/scenes/research-hero-sm.webp` | 900 × 750, ≤ 75 KB | The same, half size. |
| `/scenes/K-hero.webp`, `/scenes/K-hero-sm.webp` | 1800 × 1500 and 900 × 750, alpha, ≤ 200 KB and ≤ 75 KB | One hero for each page key K in `site/instrument.mjs` `HERO_KEYS`, made the same way as Research's (same lights, grade, edge fade and encoder), the object composed to bleed off the right edge with the upper-left third left empty for the title: `about`, `projects`, `work`, `art`, `fun` (set A, `tools/set-a/`), `blog`, `daily`, `skills`, `colophon`, `lost` (the 404 page; set B, `tools/set-b/`) and `camera` (Gym and Domain Expansion), `headphones` (Paper Piano), `cards` (Flash), `shelf` (every GitHub stars page) (set C, `tools/set-c/`). What each one shows is below. |
| `/scenes/footer.webp` | 2400 × 900, alpha, ≤ 350 KB | The view from the room's window: the far city across dark water under the aurora, warm windows and shore lights smeared down the water, a low violet glow behind the towers. The top 35% fades to transparent so the live sky shows through; the bottom is the page colour `#0c0b19`. |
| `/scenes/footer-sm.webp` | 1200 × 450, ≤ 120 KB | The same, half size. |

`build.mjs` exports `HERO_SCENES` (the fifteen heroes' keys), `SCENE_ASSETS` (the contract above: 32 files) and
`buildScenes(output)`, which copies `art/*.webp` to `<output>/scenes/`. `tests/scenes.test.mjs` (node:test, no
dependencies) checks that `art/` holds exactly those files, that every key in `HERO_KEYS` has its pair, that each
file is under budget and that its WebP header gives the contracted size, the alpha flag and an `ALPH` chunk.
`tests/site.test.mjs` checks that the pages name exactly these files at these sizes, and `tools/verify.mjs` reads
each shipped file's header against the `width` and `height` its tag declares.

## What is in each picture

**The plates.** Six 180 × 130 mm prints on 2.2 mm black mount board, each turned a few degrees and slid
towards the camera so every edge and margin shows. Each is a contact sheet of twelve small photographs of
simple solids on a floor (spheres, cubes, cylinders, cones: the kind of synthetic scene a vision model is
trained and evaluated on), some with a violet detection box and tag drawn round an object, a numbered
caption under each (`03.01` to `03.12`; Research is section 03), a millimetre scale and the plate number in
the header, and registration marks at the corners (the same marks as the page's publication plate). The
photographs are shaded in numpy, printed in one dark indigo ink on warm photo paper. On the top plate the
photograph under the lens is also printed 1.85× larger inside the lens circle, as the homepage sketch does,
so the loupe reads as magnifying; the circle's edge sits under the ring.

**The loupe.** The homepage sketch's ring and turned handle (`workspace/home/sketches/instrument/desk.js`)
as real geometry, built with the room's `room_lib` lathe and its brass and walnut shaders from
`room_materials`: an 89 mm brass ring with graduations engraved on its top face, a plano-convex lens, a
polished brass boss and ferrule, an ebonised walnut grip with turned grooves and a brass cap. Its tilt is
solved so the ring's far rim and the grip both rest on the top plate.

**The window view.** The room's own exterior (`build_outside()` in `room_parts_a.py`) and sky panorama,
seen level from the back window, with the changes listed at the top of `tools/render_footer.py` (no red
aviation lights, no cyan neon, no headland, fewer and warmer lit windows, the curtains lowered). The grade
in `tools/finish.py` moves the room's teal aurora to the page's `#39f0a6` and its cobalt sky to the page's
indigo, compresses the brightest curtains, adds the violet glow behind the city and takes the sea down to
the page colour at the bottom edge.

**The page heroes.** Each is one object from the room (`workspace/home/ROOM.md`), rebuilt at hero detail with
the Research hero's render settings, world, camera, shadow catcher and three lights (`render_hero.py`, imported
read-only; the lights' offsets scaled to the object's size and their energies by its square), then faded and
encoded by `finish.py`'s own functions. No lettering, numerals, logos or marks anywhere; every texture is painted
in code.

- `about`: the room's brass armillary sphere (`build_armillary()`, imported read-only) on its stand, seen from the
  front left with the pole leaning up to the right; seven blued-steel spheres and a small dark-glass core.
- `projects`: an open A5 notebook with a plan drawn on its spread (boxes and arrows, a rising v1-v2-v3 curve with
  three violet-ringed nodes; `paint_notebook.py`), a ribbon marker and a capped black fountain pen.
- `work`: three unmarked 19-inch rack units (compute, a switch with patch cables, storage), powder-coated grey.
- `art`: a white-enamel refractor on a single-arm alt-azimuth head and an aluminium tripod, pointing up and right.
- `fun`: a walnut-based Newton's cradle with its first ball drawn up, and a 3×3×3 puzzle in the page's own
  colours with its top layer turned.
- `blog`: four cloth-bound books stacked spine and fore-edge in turn, running off the right edge, and a candle in a
  glass; the flame is the picture's one amber thing (the rim is lavender here).
- `daily`: a stoneware mug on a round leather desk mat debossed with a dial (minute and hour ticks, no numerals),
  a thin curl of steam.
- `skills`: the room's large-diaphragm microphone in a shock mount, on a sprung boom arm reaching in from the right.
- `colophon`: a 200 mm desk globe of an invented map (seeded noise coastlines, a 15° graticule, no names) in an
  engraved brass meridian on a turned stand, tilted 23.4°.
- `lost` (404): one small rounded glass cube holding a faint violet haze, low and right of centre, the rest of the
  frame left empty on purpose (the one hero that does not bleed off the right edge). No amber.
- `camera` (Gym, Domain Expansion): the desk's compact system camera on its small tripod, its lens turned towards the
  title; pebbled leatherette, knurled dials with plain ticks, a ribbed zoom ring, a ball head. The thin amber rim falls
  on the camera only.
- `headphones` (Paper Piano): the desk's over-ear headphones on their stand; a brushed steel band over a stitched
  cushion, circular-brushed cups, pleated pads. The thin amber rim falls on the headphones only.
- `cards` (Flash): a fanned hand of five blank 5 × 3 in index cards with thin ruled lines (a violet header rule and
  eight pale rules, no writing), the top card lifted by its far end. Only a faint warm edge on the lifted card.
- `shelf` (every GitHub stars page): one walnut bay of the room's bookshelf seen nearly square-on, running off the
  right edge; plain-spined cloth books standing on the upper shelf, a short stack with a small glazed sphere and a row
  on the lower one. The warm strip light under the top board is the picture's one amber thing (the rim is lavender).

Set C uses set B's rig and finish unchanged (`tools/set-c/common.py` and `finish_c.py` load set B's scripts
read-only); its shaders reuse set B's (the Skills hero's knurl and rubber, the Blog hero's book cloth and page edges).

Set B adds two things to the Research rig, both visible only in reflections: tall strip cards, so round metal and
glass do not read as black, and a shadow catcher hidden from reflection and refraction rays, so it does not show as
a floor through glass. Each scene's camera, light and material choices are its script's `DEFAULTS` or its header.

## Regenerate

From the repository root, on a Mac with Blender 5.2 and a Python 3 with numpy and Pillow:

```sh
sh workspace/scenes/tools/regenerate.sh
```

or step by step (intermediate files go to `workspace/home/_dev/`, which is git-ignored):

```sh
# 0. only if workspace/home/_dev/room/tex/sky_pano.png is missing: the room's sky (needs scipy too)
/opt/anaconda3/bin/python3 workspace/home/assets-src/room/make_textures.py workspace/home/_dev/room/tex --only sky
# 1. the plates' textures -> workspace/home/_dev/scenes/tex/plate_top.png, plate_under.png
python3 workspace/scenes/tools/paint_plates.py
# 2. the hero, Cycles on the GPU, 2048 samples, denoised (about 3 minutes on an M4 Pro)
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P workspace/scenes/tools/render_hero.py
# 3. the window view, 512 samples (about 20 seconds)
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P workspace/scenes/tools/render_footer.py
# 4. grade, fade, encode the four WebPs into art/, and write previews over the page colour to _dev/scenes/
python3 workspace/scenes/tools/finish.py
node --test workspace/scenes/tests/*.test.mjs
```

The page heroes, one set at a time (each render is 1800 × 1500 at 2048 samples, one to ten minutes on an M4 Pro;
run one render at a time, two at once can exhaust memory; raw renders and previews go to
`workspace/home/_dev/scenes/set-a/`, `set-b/` and `set-c/`):

```sh
sh workspace/scenes/tools/set-a/regenerate.sh [about projects work art fun]
sh workspace/scenes/tools/set-b/regenerate_b.sh [blog daily skills colophon lost]
sh workspace/scenes/tools/set-c/regenerate_c.sh [camera headphones cards shelf]
```

After any hero changes, remake the maps the look test composites under the pages' titles (it refuses a map whose
SHA-256 is not the shipped file's):

```sh
python3 workspace/scenes/tools/hero_maps.py
```

| File in `tools/` | Runs in | Does |
|---|---|---|
| `hero_layout.json`, `hero_layout.py` | both | The plate and lens layout shared by the painter and the renderer (millimetres, plate-local) |
| `paint_plates.py` | Python + numpy + Pillow | Paints the two plate textures |
| `render_hero.py` | Blender | Builds the plates and loupe, lights, renders `hero-raw.png` / `.npy` (16-bit RGBA, film transparent, a shadow catcher for the contact shadow) |
| `render_footer.py` | Blender | Builds the room's exterior, renders `footer-raw.png` / `.npy` |
| `finish.py` | Python + numpy + Pillow | Grades, fades the edges, encodes the WebPs at quality 82 with lossless alpha (over a budget it steps the alpha's quality down to 70, then the colour's; the About hero's rings needed it), writes previews |
| `hero_maps.py` | Python + numpy + Pillow (macOS, for the system font) | Writes `../hero-maps.json`: each hero's alpha per cell, how far each cell of the phones' file can lift the sky, and the system sans's advances and ink boxes, for `tests/look.test.mjs` |
| `regenerate.sh` | sh | All of the above in order |
| `set-a/` | Blender, then Python | About, Projects, Work, Art, Fun: `render_set_a.py --key_name K` builds `scene_K.py` with the shared rig in `common.py` and the helpers in `shapes.py`; `paint_notebook.py` paints the notebook's spread; `finish_set_a.py` fades, encodes and previews; `regenerate.sh` runs them |
| `set-b/` | Blender, then Python | Blog, Daily, Skills, Colophon, Lost: `render_K.py` builds each scene through `common.py`; `finish_b.py` fades, encodes (the small file's frame kept exactly transparent) and previews; `regenerate_b.sh` runs them |
| `set-c/` | Blender, then Python | Camera, Headphones, Cards, Shelf: `render_K.py` builds each scene through `common.py` (set B's rig, loaded read-only) and the helpers and shaders in `parts.py`; `finish_c.py` runs `finish_b.py`'s finish; `regenerate_c.sh` runs them, then `hero_maps.py` |

Every random choice is seeded, so a rerun gives the same pictures (Cycles on the same GPU and Blender
version renders the same noise pattern; the denoised result can differ in the last bit between machines).
Every render imports the room's modules read-only with bytecode caching off; nothing in `workspace/home/`
outside its git-ignored `_dev/` is written.
