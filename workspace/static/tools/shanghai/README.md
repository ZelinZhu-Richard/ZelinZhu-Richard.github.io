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
Long broken reflections on the water, a few stars. No text, numerals, logos or signatures.

The page does not show it at once. It draws it: a chalk sketch on a deep indigo ground, then the paint brushed in
in five stages, and then the picture lives: boats cross the river, people stroll on the Bund's promenade, a grey
tabby cat sits on the river wall under a lamp, windows switch on and off, the Pearl Tower's lights pulse, stars twinkle,
night birds and an aircraft's light cross the sky. This folder makes the art and the data for that; the page's
engine (not here) plays it.

The picture is composed for the page. On a laptop the column of words covers about the left half of the window down
to nearly its foot (about x < 50% and y < 88% of the picture at 1280 x 800 and 1366 x 768; less on wider windows),
so that part is sky and dark rooftops, and every landmark is right of it: the dome at about 54%, the clock tower
55%, the Pearl Tower 75%. Only the Bund's nearest roofs reach into the box's lower right corner, under the short
last rows of links. On the phone file every landmark is in the right 80%, which a tall phone still shows. Nothing
moves where the words are: on the desktop picture nothing enters x < 55% and y < 60% together (nor, for the lights,
x < 50% and y < 88%), on the phone picture nothing enters the top 55% (`LIFE_BOX` in `life.py`; `preview.py`
checks 15 minutes of every actor against it).

Everything is made by these scripts: no downloaded images, models, textures, fonts, sprites or photographs.

## Regenerate

From the repository root (needs Python 3 with numpy, Pillow with WebP, and scipy; about 6 minutes):

```sh
python3 workspace/static/tools/shanghai/make.py              # everything, both forms
python3 workspace/static/tools/shanghai/make.py --only phone # one form's plate and maps (then the sprites and data)
python3 workspace/static/tools/shanghai/make.py --maps-only  # keep the plates; redo the stage maps and sketches
python3 workspace/static/tools/shanghai/life.py              # only the sprite sheet and shanghai.json (~30 s)
python3 workspace/static/tools/shanghai/preview.py           # previews, without a browser (~10 s)
```

It writes, in `workspace/static/art/`:

| File | What | Size, budget |
| --- | --- | --- |
| `shanghai-desktop.webp` | the finished painting without the moving actors (the plate; also the no-JavaScript picture) | 2400 x 1500, at most 420 KB |
| `shanghai-phone.webp` | the same for the phone | 1080 x 1920, at most 260 KB |
| `shanghai-desktop-sketch.webp`, `-phone-sketch.webp` | the chalk sketch, grey (white = chalk), half size | at most 60 KB |
| `shanghai-desktop-stages.webp`, `-phone-stages.webp` | the stage map, grey, lossless, quarter size | at most 40 KB |
| `shanghai-sprites.webp` | every actor's frames, with alpha, packed in rows (both forms) | at most 180 KB |
| `shanghai.json` | the scene data for both forms (the contract below) | |

The colour study, the painting before and after the boat came out, the decoded plate and a difference image go to
`workspace/home/_dev/static/shanghai/` (git-ignored); previews to `workspace/home/_dev/static/shanghai-life/preview/`.
Every random choice is seeded, so a rerun writes the same bytes. No script writes `__pycache__`.

`make.py` prints the text area's luma (mean, 99th percentile and maximum, Rec. 709 on the decoded WebP) and the
contrast of off-white text on it, and where the plate differs from the picture as it was painted before.

## How the plate is made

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
   where detail is wanted, a list of small light strokes (windows, lamps, stars, reflections, each with a `role`),
   the outlines for the sketch (`Canvas.line`), named anchors (the promenade's lamps, the Pearl Tower's spheres, the
   towers' crowns) and the object map. `build(name, actors=False)` leaves out what the page moves (the boat); every
   other random draw is the same, so the rest of the study is unchanged (checked: identical outside the boat).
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
     text area), and a fine soft grain of about 1.6/255 in the darks, which the encoder keeps.
3. `make.py` paints each form twice. First the study with the boat, exactly as before (it reproduces the earlier
   files byte for byte), recording every layer's strokes and order and the ripples' places. Then the study without
   the boat, replaying that record (`Painter(replay=...)`): the same strokes, the same random draws, so the two
   pictures differ only where the boat was (open water now continues there, with fresh ripples of its own seed) and
   at the windows the page now switches (a seeded 15% of the lit ones clear of the words: left dark in the plate,
   listed as window lights). Desktop: 0.4% of pixels differ by more than 3/255, the largest patch the boat's (x
   1986-2057, y 1198-1369); phone: 0.1%.

To change the composition, edit `LAYOUTS` and `BUND_ROW` in `scene.py`. To change the handling, edit `STYLES` and
`layers()` in `make.py`.

## The opening: sketch and stages

- `sketch.py` draws the chalk sketch from the outlines the study recorded while drawing, not from the finished
  picture: the horizon, the river's edges, each Bund building's faces and roofs, the domes and the clock tower's
  stages, the four landmark towers and the tall Pudong towers, the far bank, construction lines (the river's edges
  running to the vanishing point, the Pearl Tower's and the Shanghai Tower's axes), quick ticks for a third of the
  near facades' windows, the undersides of the cloud banks, and level dashes on the water where the reflections will
  go. Each outline is kept only where its object shows (the object map). A line wobbles (smooth noise across it),
  its pressure swells and tapers, it overshoots its corners, a fifth of the long ones are gone over twice, and the
  chalk is broken by a fine grain. Two shaded areas get a quick hatch: the largest shaded Bund face and the Shanghai
  Tower's shaded side. It is faint inside the words. Saved at half size, grey.
- The stage map (`stage_map()` in `make.py`) says when each part is painted, 40 x the stage: 1 (40) the sky,
  2 (80) the far shores, the old city and Pudong's low blocks, 3 (120) the river with its reflections and the
  promenade, 4 (160) the Bund and the towers, 5 (200) the lights that sit on dark paint (stars, the darker towers'
  windows, lamps, the bright touches on the water) in small blocks. Later stages take the edge pixels (the painter
  paints round what comes later), and edges are softened a little. The lit towers' windows and the Bund's come with
  their buildings, so the bare ground never shows as a hole in a lit face. Quarter size, lossless.

## The life: actors, cycles, lights

`figures.py` builds every actor as a small jointed figure (`rig.py`): a skeleton in the figure's own 3D frame,
turned to face its way and seen by an orthographic camera tilted down 12 degrees, its parts (tapered capsules,
ellipses, polygons) drawn supersampled 8x, each with a round normal, lit by the scene's lights: on the promenade the
lamps along the river wall (warm, from the right and above), the floodlit Bund (pale, from the left), a cool pink
rim from Pudong. `life.py` crops each frame, repaints it with the picture's own stroke painter (small brushes cut at
colour edges and kept inside the figure, so the actors carry the plate's brushwork), and packs the sheet. The alpha
is the figure's own soft edge (premultiplied downsampling, colours spread outwards under it): no halo on a dark or a
light ground.

Scale 1 is a figure's size at the foot of the desktop picture. The people are drawn larger than the camera would
show them there (a person 790 m away is 6 px tall; these are 20 to 22): a storybook licence, without which no walk
would read. They keep their proportions to one another and shrink with distance along their routes. The phone's
figures are 1.25x larger again (its picture is shown smaller). The cat has a licence of its own (`CAT_K` 1.0): sitting,
ears up, it is about 75% of a walker's height beside it, far more than a real cat (about 17%) but the smallest at
which its ears and its tail still read; at a real cat's size it would be 3 px. This view is high over the river, so
nothing on the promenade has a face: the cat's character is its silhouette (tall ears, the tail up in an S behind it,
swishing) and what it does. Its route keeps it where a 1280px-wide window's column does not reach.

| Actor | Cycles (frames, fps) | What it does |
| --- | --- | --- |
| `lady` (camel coat, red scarf) | Away, Toward, Side (4, 4.5), Look (2, 0.8) | strolls up the promenade, crosses to the wall to look at Pudong, goes on, looks out, comes back down |
| `gent` (navy overcoat, flat cap, hands in pockets) | the same | a slower, heavier walk, no arm swing, the furthest up the promenade |
| `brolly` (older woman under a dusty-rose umbrella) | the same | small careful steps, tilts the umbrella back to look |
| `dogwalk` (green parka, mustard beanie) and a small white dog on a red leash | the same | the dog trots ahead, wags; it sits when they stop |
| `pair` (mother in plum, child in a yellow hooded raincoat with a red balloon) | the same; Look (4, 1.6) | they hold hands; the balloon floats behind and bobs late; at the rail the mother points and the child hops |
| `cat` (grey tabby, white bib and paws: dark in the night like the walkers, lit warm on the lamp's side and violet from Pudong, never a daylight orange) | catSit (10, 3), catLook (4, 1.6), catGroom (4, 3), catStretch (5, 2.5), catWalk (6, 6), catSettle (3, 3) | sits on the river wall beside a lamp facing the water, its tail up in an S behind it, swishing slowly from one side to the other (the tip about 7 px at scale 1), an ear twitching; turns its head to us and blinks slowly; washes a paw and an ear; stretches; walks into the lamp's pool, sits there, comes back |
| `ferry` (double-ended, two decks of warm windows) | ferryRun (2, 1.5), ferryIdle (2, 0.9) | crosses from the right edge to the Bund's pier, rocks there, goes back stern first, hides |
| `tour` (red-lacquered, roof with lifted ends, red lanterns) | tourRun (2, 1.2) | crosses the river nearer than the ferry (at 0.76 of its depth) from the right edge to the Bund's lower landing, waits there 10 to 22 s, goes back out, hides |
| `barge` (low sand barge, wheelhouse at the stern) | bargeRun (2, 1.0) | crosses very slowly far up the river (at 1.45 of the ferry's depth) to a mooring off the Bund, waits, goes back out. The boats are side views, so every boat crosses the river (across the picture, at one depth): one seen side on going along the river would slide sideways like a crab |
| `birds` (five night herons, out of step) | flock (4, 5) | on a laptop cross the sky rarely, right of the words and above every tower's top; on a phone, where the towers' tops are in the words' part of the picture, fly low over the near water instead |
| `plane` (a slow red light) | plane (2, 1.1) | crosses high up, above every tower, about once a minute; laptop only (on a phone there is no sky above the towers outside the words) |

Walks do not slide: each walk cycle carries its `stride` in the JSON (sprite px a frame at scale 1, along the
direction the sprite moves on screen), so the engine can turn frames by distance walked; and every walk step's
`speed` is that stride x fps x the step's mean scale, so at the cycle's own fps they agree too. A walker's foot is down for half its cycle and goes back one step meanwhile (`leg_target()`), so it covers
two steps a cycle: the lady 2 x 9.26 = 18.5 px a cycle side on (20.8 px/s at scale 1, 4 frames at 4.5 fps), 5.0
px a cycle going up or down the promenade (it runs away from the camera, so a step there is foreshortened to 0.27
of its length on screen; 5.6 px/s); the cat's foot is down for 60% of its cycle and goes back 7 px (11.7 px a cycle,
11.7 px/s at 6 frames and 6 fps).
Boats move at a steady speed on the water (ferry 4.5 m/s, tour boat 3.2, barge 2.0), each at its own depth.

The walkers keep to lanes spread across the promenade's width (5.5, 8, 10, 12 and 14.5 m from the water's edge), so
they do not queue in single file along the lamps.

Lights (`lights()`): the switched windows (70 desktop, 32 phone) as `window` lights, each a little larger than the
dab the plate left out (2.4 to 3.2 px a side) and at least 0.6 bright, so that a window going on or off registers; the promenade's and the far
bank's lamps as a faint `twinkle`; the stars clear of the words as `twinkle`; the Pearl Tower's spheres, its shaft's
up-lights and spire lights as one slow `pulse` through muted rose, violet and pale gold that climbs the tower
(`phase` by height); the three towers' crowns as slow `pulse` glows; a red aircraft beacon `blink` at each tall top.
One faint `shimmer` on the Pearl Tower's long reflection.

## The scene data (`shanghai.json`)

The contract the engine reads, as written here, with the additions marked new:

```
{ "key": "shanghai",
  "forms": { "desktop" | "phone": {
      "size": [W, H], "plate", "sketch", "stages",
      "actors": [ { "id", "script": [steps], "scale", "layer": "back"|"front", "shadow", "reflect" } ],
      "lights": [ ... ], "shimmer": [ {"rect": [x,y,w,h], "bands", "speed", "strength", "sway"} ],
      "stillActors": [ {"sprite", "x", "y", "scale", "flip", new: "shadow", "reflect"} ] } },
  "sprites": { "src": "shanghai-sprites.webp", "frames": { "<cycle>_<i>": [x, y, w, h, anchorX, anchorY] } },
  "cycles": { "<cycle>": { "frames": [...], "fps", new for walk cycles: "stride" (sprite px a frame at scale 1) } } }
```

- Frames face right; anchorX, anchorY are in the frame's own pixels: the figure's ground point (between the feet,
  under the hips) or a boat's waterline centre. A frame flipped for a leftward move flips about its anchor.
- Steps: `walk` (cycle, to, speed px/s, and new: optional `scale`, the scale the actor reaches at the step's end; the
  engine eases the scale linearly from its value at the step's start, by distance covered), `play` (cycle, times),
  `wait` (seconds [min, max]; the actor holds the frame it showed last), `face`, `hide` (invisible for [min, max]
  s), `teleport` (to, and new: optional `scale`, set at once). A script loops for ever; each one is begun at its
  own place in its loop, so that two or three people are out when the picture is finished.
- Actors in the same layer should be drawn in order of their ground point's y (nearer last): the boats' lanes
  and the walkers' lanes can cross.
- Lights: `window` lights are soft rectangles {x, y, w, h, color, period [min, max] s each state lasts, min, max};
  the plate has them dark, so each should start on or off at random. The others are soft additive dots {x, y, r,
  color, kind, period, min, max}. New, for `pulse`: `color` may be a list (the colour moves through it in order, one
  step a period) and an optional `phase` (0..1, where in its cycle the light starts; the Pearl Tower's lights use it
  so the colour climbs the tower).

## Files

| File | What it does |
| --- | --- |
| `scene.py` | the colour study, its labels, its lights (with roles), the sketch's outlines and the anchors |
| `paint.py` | the stroke painter, with record and replay |
| `make.py` | both plates, the stage maps and the sketches; then runs `life.py` |
| `sketch.py` | the chalk sketch from the recorded outlines |
| `rig.py` | the figure renderer: posed 3D skeletons, lit parts, supersampled frames |
| `figures.py` | the walkers, the dog, the balloon, the cat, the birds, the aircraft light, the three boats |
| `life.py` | the sprite sheet and `shanghai.json`: routes, scripts, lights, still actors |
| `preview.py` | a small model of the engine: contact sheets, the opening, the life loop, a GIF of each cycle, the words' area check |
