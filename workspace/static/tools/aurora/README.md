# Aurora painting

The arctic painting behind `/static/` (one of the two that switch on each load), and its life on the page. The
northern lights hang in a curtain that sweeps down from the upper right to the horizon on the right: green at the hem,
a little violet at the top, a fainter curtain behind it. Under it, low snow mountains, then sea ice with pressure
ridges and a lead of open water that mirrors the green. The upper left is dark indigo sky with faint stars and the
lower left plain snow, both kept calm for the text: on a laptop the column of words covers about x < 46% and y < 88%
of the picture, and no ridge stands there (only low rubble along the very foot). On the phone the curtain rises in an
arc from the horizon on the left to high on the right, and rubble lines the lead's near bank. No text, numerals, logos
or signatures anywhere.

The picture itself has no animal in it (the plate). On the page it is first drawn (a chalk sketch on an indigo ground,
then the paint brushed in stage by stage), and then it lives: a mother polar bear walks the near ice along the lead,
her two cubs follow her, a ringed seal comes up in the open water now and then, the stars twinkle, the aurora
shimmers and a little snow drifts. Without JavaScript the plate shows as it is; with reduced motion the page draws the
bears and the seal once, standing still.

Everything is made by these scripts: no downloaded images, models, textures, fonts or photographs, and no Blender.

## Regenerate

From the repository root (needs Python 3 with numpy, Pillow with WebP, and scipy). In this order:

```sh
python3 workspace/static/tools/aurora/sprites.py   # the actors' sprite sheet (about a minute on 10 cores)
python3 workspace/static/tools/aurora/make.py      # the plates, sketches and stage maps (about five minutes)
python3 workspace/static/tools/aurora/life.py      # aurora.json, the scene the page's engine reads (seconds)
python3 workspace/static/tools/aurora/preview.py   # previews to judge it all without a browser (seconds)
```

`make.py --only phone` makes one form; `make.py --opening` only the sketches, stage maps and life.py's data (no
painting); `make.py --reuse` takes the painting with the bear from the dev folder. `sprites.py --fresh` renders every
frame again (frames are otherwise cached in the dev folder, keyed by their pose and the code that draws them).

| File in `workspace/static/art/` | What | Size | Budget |
| --- | --- | --- | --- |
| `aurora-desktop.webp` | the plate, 2400 x 1500, opaque, q 92 | 189 kB | 420 kB |
| `aurora-phone.webp` | the plate, 1080 x 1920, opaque, q 92 | 118 kB | 260 kB |
| `aurora-desktop-sketch.webp` | chalk sketch, 1200 x 750, greyscale (white = line) | 30 kB | 60 kB |
| `aurora-phone-sketch.webp` | chalk sketch, 540 x 960 | 21 kB | 60 kB |
| `aurora-desktop-stages.webp` | stage map, 600 x 375, lossless greyscale | 10 kB | 40 kB |
| `aurora-phone-stages.webp` | stage map, 270 x 480 | 8 kB | 40 kB |
| `aurora-sprites.webp` | the actors, RGBA, 97 frames in a 2048 x 1297 sheet, q 74 | 180 kB | 180 kB |
| `aurora.json` | the scene: forms, actors' scripts, lights, shimmer, stills, sprite table, cycles, sweeps | 36 kB | |

Extra on top of the plate: about 255 kB on a laptop and 244 kB on a phone (budgets 450 and 300 kB); the sheet is at
its budget, so a frame more costs the sheet some quality (`encode_rgba` steps down from q 90). The plates fit at
the highest quality the painter allows (92). Every random choice is seeded, so a rerun writes the same bytes. No script
writes `__pycache__`. The studies, both paintings, the decoded WebPs, the frame cache, `sprites-meta.json`,
`scene-<form>.npz` and the previews go to `workspace/home/_dev/static/aurora-life/` (git-ignored).

`make.py` prints the text area's luma (mean, 99th percentile and maximum, Rec. 709 on the decoded WebP) and the
contrast of the page's off-white text on it. The text area is `LAYOUTS[...]['text']`: x < 46% and y < 88% on desktop,
the top 55% on the phone. It also prints how many pixels the plate changed against the painting with the bear, and
where: desktop 240,402 pixels, all inside (1232, 1038)-(2400, 1481); phone 215,712, all inside (0, 1373)-(928, 1805);
none outside the bear's feathered area.

## How it is made

1. `scene.py` draws a flat-shaded colour study. A level pinhole camera stands on the ice (`cam` in `LAYOUTS`:
   focal length, horizon row, eye height), so everything on the ice takes its size from its distance. Each crop
   has its own layout, composed for its shape.
   - Sky: an indigo-to-violet gradient. Stars are laid on later by the painter, dim inside the text area.
   - Aurora: each curtain is a curved hem (`curtains`: control points, ray length, brightness). Thousands of
     vertical rays are splatted up from it. A wobble across the hem (smooth noise, never a sine, so its folds are
     not evenly spaced) makes it fold back on itself in places, and a fold seen edge-on is brighter; where many
     rays stand in one column their height and glow are held down, so a fold never becomes a pillar. The emission
     is faded out inside the text area (gently on the phone).
   - Mountains: soft massifs with eroded, ridged crests (no triangles), shaded by the slope of their crest towards
     the aurora and by gullies running down them, and hazed at their foot.
   - Ice: a height field of drifts and sastrugi, shaded by the aurora and the sky. Each wave is faded out once a
     pixel row spans more ice than its wavelength, so it never aliases into stripes; the near drifts' crests are
     broken up, so none runs across the picture as one seam.
   - The lead: a band between two jagged banks that narrows to the horizon. It mirrors the sky, has a dark line
     under the far bank (the ice wall and its reflection) and a few plates of ice.
   - Pressure ridges: slabs of broken ice, thin plates with ragged five- to seven-sided outlines, a few big and
     many small, tilted and up-ended every way and resting on the pile (none floats), on a snow mound of uneven
     height. Fractured faces are blue-green ice; faces turned up carry snow.
   - The bear (`bear.py`) and its shadow: ellipsoids and round cones joined with a smooth minimum (a signed
     distance field), sphere-traced in numpy at 2x. Its legs are built joint by joint: shoulder, elbow, forearm,
     wrist and paw in front; ham, knee, shank, heel and the long flat foot behind; every paw with five toes and
     short dark claws. The head has a crown, a brow over the eye, deep cheeks, a long muzzle ending in a broad blunt
     nose, and the jaw under it. Key light from the aurora, a cool grey-blue fill and sky, snow's bounce from below;
     the light is softly posterised into a few planes, the way a painter blocks in a form. The fur's direction
     follows the form (back and down over the body, down the legs), so the strokes wrap round it.
   Along with the colours, the study returns a region label per pixel, a preferred stroke direction (vertical in
   the aurora, level on ice and water, along the fur on the bear), a map of where detail is wanted, and the stars.
2. `paint.py` repaints the study with strokes, from a 40 px brush down to 1.2 px (0.9x on the phone).
   - Each stroke is traced both ways along the flow field: the study's edges, from its colour structure tensor,
     blended with the preferred direction. It stops where the colour under it changes.
   - It is drawn as a curved band with round ends. Bristle streaks run along it, its sides are a little ragged,
     and on sky, ice and water it runs dry towards its end.
   - The colour comes from the study, blurred to the brush size within its own region, with a little jitter
     (less in the text area).
   - Later layers paint only where the canvas still differs from the study, or where detail is wanted.
   - The bear is blocked in with long strokes along its fur. Small brushes go only on its outline and its head,
     and the finest ones may break its outline a little.
   - Last come the stars and the aurora hem's brightest rays. Then a paint-thickness map is lit faintly, and a
     canvas weave and tooth show through, both damped in the text area, and a fine soft grain of about 1.6/255 in
     the darks, which the encoder keeps, so the dark sky shows no stepped bands.
3. `make.py` runs both crops, fits each file to its budget and reports the measurements.
4. The plate. The painting with the bear is painted exactly as before (same study, same seeds), and so is the same
   study without the bear (`scene.build(name, actors=False)`: no bear, no shadow, no prints). The plate is the first
   with the bear's area (its coverage, its shadow and its prints, grown 22 px and feathered 6 px) taken from the
   second: the lead, its floes and the ice continue under where she stood, and every other pixel is unchanged.

## The opening (`opening.py`)

- The sketch (half size) is drawn from what the study knows, not traced from the picture: a long horizon construction
  line (gone over twice in places), two light guides from the lead's far point, the mountains' crests in overlapping
  strokes, each curtain's folded hem with many quick rays rising from it and a few broken touches for its top, the
  lead's two banks (the near one firmer), the floes as quick loops, each ridge's top edge and its bigger slabs'
  outlines, a few drift lines on the near ice, and, very lightly, an oval and a back where the mother stands in the
  still. Every line wobbles (slow and fast), presses in and lifts out, may overshoot; the chalk breaks up on the
  ground's tooth. Quick hatching on the shaded faces of the two biggest mountains, under the lead's far bank (the dark
  ice wall) and on the shaded faces of the big near slabs. Lines are kept faint where the words are.
- The stage map (quarter size): 40 sky wash; 80 the mountains, the ice by the horizon and the aurora's glow and dim
  curtains (running into the start of stage 3); 120 the ice plain, the open water and its floes; 160 the pressure
  ridges and the near ice (from about the middle of the ice down); 200 the lights: the curtains' bright cores (glow
  above `CORE`, 0.4: 4,507 quarter pixels on the desktop map, 2,594 on the phone's) and the brighter stars. A light's
  quarter-size block is whole (no in-between values round it). The page lays a light in at 45% with what surrounds it
  (here the glow, in stage 2), so a core is never a dark cut-out of the ground, and brings it up to full in stage 5:
  the curtains blaze up last. The ice's stages follow its distance smoothly. `aurora.json`'s `sweeps` brush the near
  ice (4) from the bottom up in level strokes and the lights (5) in upright strokes, along the rays.
  `preview.py` shows six moments of the opening with a brushy stand-in for the page's reveal.

## The actors (`rig.py`, `sprites.py`)

Each actor is a jointed figure of ellipsoids and round cones joined with a smooth minimum (as `bear.py`), posed per
frame, sphere-traced in numpy at 2x, then repainted with the painting's own stroke painter (`paint.Painter`): strokes
along the fur, at the size and with the colour variation of the painting's own bear's (brush 2.0 px for the mother,
1.15 for a cub: strokes of radius 4.4, 2.8 and 1.7 px; 5% colour jitter per stroke, 15% along it), random choices
fixed per brush position so a stroke stays put from frame to frame where the fur does, the figure's own colours carried
past its outline so its soft edge has no fringe on a dark or a light ground. Eyes (with a catch-light) and noses are
laid on last, crisp, the darkest accents. Lit to sit in the painting as its own bear did: a lavender grey in the night
(body luma about 85 to 90 against the ice's 65, where the first sheet glowed at 140), the aurora's green as a key from
above and behind (nearly level across, so a frame flipped to face left is lit the same way) and as a rim only where
the form turns up towards it, a cool sky and fill, the snow's bounce. The bears' frames carry their own soft shadow on the ice (cast and occlusion from the same figure, kept to a
few smooth steps); the seal's carry the ring of water round its neck.

- The mother: `bear.py`'s bear made to move, scaled to a 1.7 m female (289 px long at the sprites' 170 px per metre).
  Legs by two-bone IK from shoulder or hip to wrist or heel; paws and feet turn about the wrist or roll over the toes;
  the shoulder blades ride up as a foreleg pushes; neck and head pitch, turn and tilt. `bearWalk` (12 frames, 8 fps):
  a four-beat lateral-sequence walk (near hind, near fore, far hind, far fore), each foot on the ice 70% of the cycle,
  the foreleg's paw flipping back in the swing, the body riding up over each planted leg, the head nodding a beat after
  the shoulders and swinging a little. Stride 104.9 px per cycle at scale 1 (0.627 m, seen at the sprites' slight
  turn; `stride` 8.742 per frame in the JSON), so 69.9 px/s at scale 1. A planted toe keeps its place across the
  frames (exactly in the rig; on screen to within a pixel).
  `bearStand` (breathing, an ear flick), `bearLookUp` (lifts her head to the sky, holds, sniffs the air) and
  `bearLookDown`, `bearSniff` (nose down to the ice, a step forward, sniffing along) and `bearSniffUp`, `bearTurn`
  (round to face us, lifting her head and tipping her muzzle down as she comes round, so face on her muzzle stands out
  below her eyes and her ears are up) and `bearTurnEnd` (the same frames backwards: play `bearTurn`, `face` the other
  way, play `bearTurnEnd`).
- The cubs: a new build a third of her length (0.57 m), rounder and fluffier: a big head on a short neck, a short
  muzzle, round ears set high, bigger eyes, short thick legs, and a spine that curls (`curl`: chest and rump bent
  down about the belly). `cubTrot` (8 frames, 12 fps): diagonal pairs, a bouncy
  body, the head bobbing a beat behind, the ears flopping; stride 62.2 px per cycle at scale 1 (7.775 per frame;
  93.3 px/s). `cubIdle`, `cubLook` (turns to look at us, head tilted), `cubSit`/`cubSitIdle`/`cubSitUp`, `cubStandUp` (up on its
  hind legs, wobbling, forepaws hanging), `cubTumble` (20 frames at 8 fps: trips, tucks into a ball, head in and back
  round, and rolls over forwards, lies on its back a moment waving its paws in the air, rocks forward and rolls up
  onto its rump, lands sitting with a wobble and shakes its head; it carries the cub 94.2 px forward at scale 1, `dx`
  in the cycle, after which the script teleports it there).
- The seal: a ringed seal's round head on a thick neck, cut at the water: big shiny eyes, a short snout with whisker
  pads, pale whiskers. `sealRise`, `sealLook` (left, a blink, right), `sealSink`, and `ripple` (two rings spreading).

## The life (`life.py` writes `art/aurora.json`)

The scene contract is the one in `workspace/static/README.md` ("The scene contract"), which the page's engine
(`workspace/static/life.js`) and `sceneProblems()` in `build.mjs` read. As it says: a walk or teleport step may set
`scale` (a walk reaches it by its end); a walking cycle's `stride` is sheet pixels walked per frame at scale 1 (so
`bearWalk` 8.742 = 104.9 px per 12-frame cycle, `cubTrot` 7.775 = 62.2 px per 8 frames); `play` holds its last frame,
and so does `wait`. Each actor's `loop` (its script's length in seconds) and the family's `sync: "family"` let the page
start the family at one random point of its loop on each visit (the seal at its own). Fields of ours the engine does not
need, and ignores: each form's `loop`, `cubTumble`'s `dx` (94.2 px at scale 1: how far its
frames carry the cub; the script then teleports it exactly that far, level and at the same scale, so the cub does not
jump; its next trot starts from there, and life.py times that trot from there), and the top level's `ppm` (the
sprites' pixels per metre). The bears have `shadow: false` because their frames carry their own soft shadow; the seal has `reflect: true`.

- Scale follows the camera: px per metre at row y is (y - horizon) / eye height (desktop horizon 960, eye 1.75 m;
  phone 1205, 2.24 m), so an actor's scale is that over 170 (the seal's over 240). Every walk is split at the path's
  corners, each step with its scale and the speed that makes the feet stick at that step's mean scale.
- The family's path runs along the lead's near bank, on the ice, right of the words (desktop x 1430 to 2330, the
  mother's round 1520 to 1880, 253 to 329 px long; phone x 200 to 960, her round 630 to 800, 336 to 364 px, the cubs
  kept right of x 193, where a 390 x 844 phone's crop begins). `life.py` checks every point a bear stands on is ice and
  outside the words (desktop: not x < 55% and y < 60% together; phone: below the top 55%).
- The mother's loop (desktop 77.3 s, phone 64.8 s) is two rounds that differ: she stands, walks, looks up at the
  aurora, walks, sniffs, walks to the far end, turns round, comes back sniffing on the way and turns again; then rests
  longer, looks up longer, sniffs further on, goes to the far end and round, and on the way back turns round once more
  to look at the aurora before she goes home. She looks up only while she faces it (the aurora is to the upper right).
- The cubs come from a small simulation: each keeps to one side of her (her right on a laptop, where there is room to
  the right of her round; her left on a phone), at its own distance and on its own line (desktop 1.6 and 2.55 m, phone
  1.3 and 1.95 m, ground point to ground point; the further one keeps 0.85 m, on a phone 0.62 m, beyond the nearer).
  It leads when she walks its way and follows when she walks away, trotting when she comes nearer than `near` or goes
  further than `far`, so it is never under her: when she sets off towards it, it moves on to where it will keep its
  distance a few seconds later. While it waits it sits, looks at us, stands up on its hind legs or tumbles, away from
  her and only onto ice, and only what she will stay clear of meanwhile (a tumble it had no room for waits for its
  chance): 4 tumbles a loop on a laptop, 3 on a phone. Their loops are exactly as long as hers, so the three stay
  together. Run through the page's own `stepActor` for an hour, a cub's frame overlaps hers by more than a tenth of
  the cub less than 0.4% of the time (the frames' boxes include their shadows); the two cubs overlap each other more
  often (on a laptop about 16% of the time, mostly trotting side by side, the nearer one in front).
- The seal comes up on its own timing (a wait of 7 to 18 s between visits, seeded per visit), in turn at the spots
  where no bear ever stands in front of it: the seal with its ring and its reflection clear by 12 px of every box the
  family covers over its whole loop, on open water (desktop (2290, 1165), (2140, 1120), (2380, 1150); phone
  (1045, 1565), (1040, 1495), at the right edge, where the family never goes).
- Lights: the brighter stars right of the words (desktop: 40, x > 55%) or below the top 55% (phone: 7), outside the
  aurora, as soft twinkling dots at their exact places in the study, tinted half way from their own colour to a cool
  white. Shimmer: one rectangle round the curtains, from where the glow shows down to the horizon (desktop
  [1596, 0, 804, 962], phone [0, 530, 1080, 677]: the whole curtain, on the phone too), `mask: "green"` (so the
  mountains and the sky in it never move), 3 bands, 22 px/s, strength 0.16, sway 3 px, feather 24 px.
- Stills (no motion): the mother looking up at the aurora, the cubs on their side of her, one sitting and facing her,
  the other looking at us, the seal looking out of the water at its first spot.

## Previews (`preview.py`)

It reads what the page reads and writes to `workspace/home/_dev/static/aurora-life/preview/`: every sprite frame at
4x on a dark and a light ground (`sheet-*`), six moments of the opening per form, twelve moments across 60 s of the
loop at full size cropped to the lower right 60% (`life-*`), the still pose, a GIF of every cycle 480 px wide, and a
foot-slide strip for each walk. Its small engine follows the contract as above.

To change the composition, edit `LAYOUTS` in `scene.py`. For the plate's handling, edit `STYLES` and `layers()` in
`make.py`. For the actors' build and gaits, `rig.py`; their poses per frame, light and painting, `sprites.py`; their
paths, routines, lights and shimmer, `life.py`.
