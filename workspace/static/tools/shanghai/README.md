# Shanghai painting

The night painting behind `/static/` (one of the two that switch on each load): Shanghai from high above the
Huangpu at the south end of the Bund, looking downriver to the bend. The Bund's old stone buildings run along the
near (left) bank from the foot of the picture towards the bend, pale stone lit from below, with a few warm windows:
rusticated ground floors, rows of pilasters and windows (arched on the top floor and at the street), cornices and
attics, mansard roofs with dormers, small cupolas and turrets, the domed bank (a dome with ribs and a lantern on a
drum ringed with columns) and beside it the Customs House's tall clock tower (a square shaft, a clock on each face,
stepped stages and a lantern), then the green pyramid roof of Sassoon House and the hipped roof of the Bank of
China. The bank curves gently right as it goes and turns hard right at the far end, as the river does at the creek,
so the far bank closes the view up the river. Across the water, right of centre, the Oriental Pearl Tower stands at
the tip of Lujiazui (rose spheres on three columns), with a stepped pagoda-like tower, a tower with an opening at the
top and a tall tapering, twisting tower beside it. Behind the Bund the old city's rooftops lie dark under a calm sky.
Long broken reflections on the water, one small lit boat, a few stars. No text, numerals, logos or signatures.

The picture is composed for the page. On a laptop the column of words covers about the left half of the window down
to nearly its foot (about x < 50% and y < 88% of the picture at 1280 x 800 and 1366 x 768; less on wider windows),
so that part is sky and dark rooftops, and every landmark is right of it: the dome at about 54%, the clock tower
55%, the Pearl Tower 75%. Only the Bund's nearest roofs reach into the box's lower right corner, under the short
last rows of links. On the phone file every landmark is in the right 80%, which a tall phone still shows.

Everything is made by these scripts: no downloaded images, models, textures, fonts or photographs.

## Regenerate

From the repository root (needs Python 3 with numpy, Pillow with WebP, and scipy; about 75 seconds):

```sh
python3 workspace/static/tools/shanghai/make.py              # both files
python3 workspace/static/tools/shanghai/make.py --only phone # one of them
```

It writes `workspace/static/art/shanghai-desktop.webp` (2400 x 1500, at most 420 KB) and
`workspace/static/art/shanghai-phone.webp` (1080 x 1920, at most 260 KB): opaque WebP at the highest quality up to
92 that fits the budget. The colour study, the painting before encoding and the decoded WebP go to
`workspace/home/_dev/static/shanghai/` (git-ignored). Every random choice is seeded, so a rerun writes the same
bytes. The script never writes `__pycache__`.

It prints the text area's luma (mean, 99th percentile and maximum, Rec. 709 on the decoded WebP) and the contrast
of off-white text on it. The text area is `LAYOUTS[...]['text']`: x < 50% and y < 88% on desktop, the top 55% on the
phone. (The page's wash and the night behind the column do the real work; `tests/static.test.mjs` checks them.)

## How it is made

1. `scene.py` draws a colour study at 2x and averages it down. It uses a level pinhole camera 150 m above the
   water (200 m for the phone), set up separately for each crop (`LAYOUTS`). Nothing in it is a flat fill: every
   face takes a gradient (floodlit from below on the Bund, lit from one side on the towers) and a little mottling.
   - The near bank (`Bank`) is a curve integrated from its heading: gently right, then hard right at the bend.
   - Each Bund building (`BUND_ROW`) is a footprint along it with a cornice height and a kind. `facade()` draws its
     river face (rustication, string course, pilasters, windows with sills, arched openings, a portico of columns
     on the two banks, the cornice, the attic) and, in shade, its face towards the camera. `roofline()` adds what
     stands on the cornice for each kind: mansards and dormers, cupolas (`dome_on`), turrets and pyramid roofs
     (`pyramid_on`), the domed bank's drum and dome, the clock tower's stages and clock faces, Sassoon House's tower
     and copper pyramid, the Bank of China's hipped roof with lifted eaves.
   - The far towers are upright flats at their depths, each shaped after the real one (`pearl_tower`, `jinmao`,
     `swfc`, `shanghai_tower`); the rest of Pudong is generic towers, each with its own pattern of lit floors.
   - Everything standing is drawn far to near in one list, the Bund among the rest, so nothing far covers
     anything near. The water carries a mirrored second drawing of the scene, smeared down and broken by ripples.
   Along with the colours it returns a region map and its soft coverage, a preferred stroke direction, a map of
   where detail is wanted and a list of small light strokes (windows, lamps, stars, reflections), each one varied
   in length, width, tilt and strength. Lights on anything hidden behind a nearer object are dropped.
2. `paint.py` repaints the study with strokes, from a 36 px brush radius down to 1.5 px (0.85x on the phone).
   - Each stroke runs along the study's edges, using the structure tensor blended with the preferred direction.
   - Its colour comes from the study, blurred to the brush size within its own region only, with a little jitter.
     It stops where the colour under it changes.
   - It carries bristle streaks (stronger on the Bund and the towers), ragged sides and a dry-brush tail.
   - Later, smaller layers paint only where the canvas still differs from the study or detail is wanted.
   - Strokes on the towers, the Bund, the boat and the city's boxes stay inside their region.
   - After the ripple touches on the water, `wobble()` shifts the paint by a small smooth random field (about
     0.7 px, less on the towers' long shafts), so no edge stays ruled. Then come the light strokes.
   - Last, a paint-thickness map is lit, a faint canvas weave and tooth are laid over the picture (damped in the
     text area), and a fine soft grain of about 1.6/255 in the darks, which the encoder keeps: no dark gradient
     shows stepped bands (under 2% of the sky's 8 x 8 blocks are flat, from about two thirds before).
3. `make.py` runs both crops, fits each file to its budget and reports the measurements.

To change the composition, edit `LAYOUTS` and `BUND_ROW` in `scene.py`. To change the handling, edit `STYLES` and
`layers()` in `make.py`.
