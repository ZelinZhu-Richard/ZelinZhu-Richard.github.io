# Scenes

Large illustrations for the inner pages, rendered from the homepage's own world (the room in
`workspace/home/ROOM.md`). Everything is made here from code: Blender geometry and shaders built by
script, textures painted with numpy and Pillow. No downloaded images, models, fonts, HDRIs or textures
(the plates' captions are set in the macOS system mono and rasterised into the image; no font ships).

| Published path | Size | What it is |
|---|---|---|
| `/scenes/research-hero.webp` | 1800 × 1500, alpha, ≤ 450 KB | Research's hero object: the brass loupe resting on a fanned stack of printed image plates (STORYBOARD.md §13), three-quarter from above. A cool violet-blue key from the upper left, a thin amber rim on the brass only. Every frame edge fades to transparent along a rounded curve, so it can bleed off the right edge of the page with no frame showing. |
| `/scenes/research-hero-sm.webp` | 900 × 750 | The same, half size. |
| `/scenes/footer.webp` | 2400 × 900, alpha, ≤ 350 KB | The view from the room's window: the far city across dark water under the aurora, warm windows and shore lights smeared down the water, a low violet glow behind the towers. The top 35% fades to transparent so the live sky shows through; the bottom is the page colour `#0c0b19`. |
| `/scenes/footer-sm.webp` | 1200 × 450 | The same, half size. |

`build.mjs` exports `SCENE_ASSETS` (the contract above) and `buildScenes(output)`, which copies
`art/*.webp` to `<output>/scenes/`. `tests/scenes.test.mjs` (node:test, no dependencies) checks the four
files exist, are under budget, and that their WebP headers give the contracted size, the alpha flag and an
`ALPH` chunk.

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

| File in `tools/` | Runs in | Does |
|---|---|---|
| `hero_layout.json`, `hero_layout.py` | both | The plate and lens layout shared by the painter and the renderer (millimetres, plate-local) |
| `paint_plates.py` | Python + numpy + Pillow | Paints the two plate textures |
| `render_hero.py` | Blender | Builds the plates and loupe, lights, renders `hero-raw.png` / `.npy` (16-bit RGBA, film transparent, a shadow catcher for the contact shadow) |
| `render_footer.py` | Blender | Builds the room's exterior, renders `footer-raw.png` / `.npy` |
| `finish.py` | Python + numpy + Pillow | Grades, fades the edges, encodes the WebPs at quality 82 (it steps down only if a budget is exceeded), writes previews |
| `regenerate.sh` | sh | All of the above in order |

Every random choice is seeded, so a rerun gives the same pictures (Cycles on the same GPU and Blender
version renders the same noise pattern; the denoised result can differ in the last bit between machines).
Both renders import the room's modules read-only with bytecode caching off; nothing in `workspace/home/`
outside its git-ignored `_dev/` is written.
