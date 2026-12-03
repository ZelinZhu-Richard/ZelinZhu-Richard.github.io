# Aurora painting

The arctic painting behind `/static/` (one of the two that switch on each load), and its life on the page. The
northern lights hang in a curtain that sweeps down from the upper right to the horizon on the right: green at the hem,
a little violet at the top, a fainter curtain behind it. Under it, two ranges of low snow mountains (a paler one
behind, gullies running down the faces of the front one), then sea ice with pressure ridges and a lead of open water
that mirrors the green. On the far shore a small log cabin with lit windows and a woodpile; on the ice cracks, melt
pools and a few pieces of driftwood; by the lead a small pile of broken ice with one up-ended slab (the owl's perch).
The upper left is dark indigo sky with faint stars and the lower left plain snow, both kept calm for the text: on a
laptop the column of words covers about x < 46% and y < 88% of the picture, and no ridge stands there (only low
rubble along the very foot). On the phone the curtain rises in an arc from the horizon on the left to high on the
right, rubble lines the lead's near bank, and the cabin stands on the far shore at the left. No text, numerals,
logos or signatures anywhere.

The picture itself has no animal in it (the plate). On the page it is first drawn (a chalk sketch on an indigo ground,
then the paint brushed in stage by stage), and then it lives: a mother polar bear walks the near ice along the lead,
her two cubs follow her and they leave prints that fade; a ringed seal comes up in the open water now and then; an
arctic fox trots, listens, pounces into the snow and sits; a snowy owl glides across the sky and now and then lands on
its slab and turns its head to us; a herd of reindeer crosses the far ice every few minutes; rarely a whale's tail rises
in the lead and slaps down; the cabin's chimney smokes and its windows flicker; stars twinkle, a shooting star falls
now and then, the aurora shimmers and once in a while a curl of it becomes a dragon; a little snow drifts. Without
JavaScript the plate shows as it is; with reduced motion the page draws the animals once, at rest.

Everything is made by these scripts: no downloaded images, models, textures, fonts or photographs, and no Blender.

## Regenerate

From the repository root (needs Python 3 with numpy, Pillow with WebP, and scipy). In this order:

```sh
python3 workspace/static/tools/aurora/sprites.py    # the bears' and the seal's sheet (about a minute on 10 cores)
python3 workspace/static/tools/aurora/make.py       # the plates, sketches, stage maps and occluder masks (~2 min)
python3 workspace/static/tools/aurora/sprites2.py   # the second cast's sheet (fox, owl, reindeer, whale, effects)
python3 workspace/static/tools/aurora/life.py       # aurora.json, the scene the page's engine reads (seconds)
python3 workspace/static/tools/aurora/preview.py    # previews to judge it all without a browser (about 3 minutes)
```

`make.py --only phone` makes one form; `make.py --opening` only the sketches, stage maps, masks and life.py's data (no
painting); `make.py --reuse` takes the painting from the dev folder. `sprites.py --fresh` and `sprites2.py --fresh`
render every frame again (frames are otherwise cached in the dev folder, keyed by their pose and the code that draws
them); `sprites2.py --only fox|owl|deer|whale|fx` renders a group into the dev folder only. sprites2.py reads the
dragon's rects from life.py (`MORPHS`), so run life.py again after changing them.

| File in `workspace/static/art/` | What | Size | Budget |
| --- | --- | --- | --- |
| `aurora-desktop.webp` | the plate, 2400 x 1500, opaque, q 92 | 195 kB | 420 kB |
| `aurora-phone.webp` | the plate, 1080 x 1920, opaque, q 92 | 125 kB | 260 kB |
| `aurora-desktop-sketch.webp` | chalk sketch, 1200 x 750, greyscale (white = line) | 34 kB | 60 kB |
| `aurora-phone-sketch.webp` | chalk sketch, 540 x 960 | 24 kB | 60 kB |
| `aurora-desktop-stages.webp` | stage map, 600 x 375, lossless greyscale | 10 kB | 40 kB |
| `aurora-phone-stages.webp` | stage map, 270 x 480 | 8 kB | 40 kB |
| `aurora-desktop-occ.webp` | occluder mask, 1200 x 750, lossless greyscale | 5 kB | 80 kB |
| `aurora-phone-occ.webp` | occluder mask, 540 x 960 | 3 kB | 80 kB |
| `aurora-sprites.webp` | the bears and the seal, RGBA, 101 frames in a 2048 x 1297 sheet, q 50 | 180 kB | 200 kB |
| `aurora-sprites2.webp` | the second cast and the effects, RGBA, 130 frames in a 2048 x 684 sheet, q 86 | 168 kB | 200 kB (175 kept) |
| `aurora.json` | the scene: forms, actors' scripts, lights, shimmer, occluders, trails, morphs, stills, sprite tables, cycles, sweeps | 69 kB | 150 kB |

Extra on top of the plate: about 466 kB on a laptop and 452 kB on a phone (budgets 700 and 480 kB). The second
sheet is held to 175 kB (not the 200 kB the contract allows) so the phone keeps about 28 kB of room. Every random
choice is seeded, so a rerun writes the same bytes. No script writes `__pycache__`. The studies, the paintings, the
decoded WebPs, the frame caches, `sprites-meta.json`, `sprites2-meta.json`, `scene-<form>.npz` and the previews go to
`workspace/home/_dev/static/aurora-life2/` (git-ignored).

`make.py` prints the text area's luma (mean, 99th percentile and maximum, Rec. 709 on the decoded WebP) and the
contrast of the page's off-white text on it (desktop: mean 25.6, p99 61.4, 8.9:1 on the p99 before the page's wash;
phone: mean 20.6, p99 96.1, 5.2:1). The text area is `LAYOUTS[...]['text']`: x < 46% and y < 88% on desktop, the top
55% on the phone.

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
   - Mountains, in two layers: a broader back range between and behind the peaks, hazed well into the sky; and the
     front range, soft massifs with eroded, ridged crests (no triangles), shaded by the slope of their crest towards
     the aurora, cut by gullies that run down the faces (streaks along the fall line: dark rock ribs between pale snow
     chutes, from a little under the crest down to where the haze takes them), a thin lit snow line along the crest,
     and hazed at their foot.
   - Ice: a height field of drifts and sastrugi, shaded by the aurora and the sky. Each wave is faded out once a
     pixel row spans more ice than its wavelength, so it never aliases into stripes; the near drifts' crests are
     broken up, so none runs across the picture as one seam.
   - The lead: a band between two jagged banks that narrows to the horizon. It mirrors the sky, has a dark line
     under the far bank (the ice wall and its reflection) and a few plates of ice.
   - On the ice (`cracks`, `pools`, `logs`, laid out in ground metres and projected): cracks that zigzag a little,
     thinner with distance, a thin dark line with a pale lit lip (three more on the right-hand ice in this pass); melt
     pools, shallow mirrors of the sky over the ice's own colour (a little darker and cooler than the snow, never
     darker than the open water, a faint green of the aurora in them, irregular outlines), with a slushy rim and a pale
     wet rim along the far edge; driftwood, weathered grey logs with snow along their tops (and on the far shore by the
     cabin).
   - The cabin (`cabin`): a projected box of dark logs (the seams drawn across the walls) under a steep roof of snow
     with an overhang, a stone chimney with a cap of snow, two lit windows and a door on its long side and one window
     on its end (crossed by their bars), a woodpile against the end wall, the windows' warm light spilled on the snow
     in front as soft-edged blocks as wide as the windows, with only a tight glow round the panes. Its own region in
     the label map (`CABIN`), painted with small careful strokes; after the painting the windows are laid on crisply
     (`make.crisp_windows`): a dark frame and four warm panes split by a dark cross, one window dimmer, so they read
     as windows and not as glowing dots.
   - Pressure ridges: slabs of broken ice, thin plates with ragged five- to seven-sided outlines, a few big and
     many small, tilted and up-ended every way and resting on the pile (none floats), on a snow mound of uneven
     height. Fractured faces are blue-green ice; faces turned up carry snow. The far rubble on the laptop's right
     leaves a gap on its left; low rubble lines the far bank by the cabin; a small new ridge lies on the near ice in
     front of the family's end of the lead. The owl's perch
     (`perch`): one up-ended slab, its top nearly level, in the small pile by the lead; `build()` returns where its
     top is (life.py lands the owl there).
   Along with the colours, the study returns a region label per pixel, a preferred stroke direction (vertical in
   the aurora, level on ice and water and on the cabin's logs), a map of where detail is wanted, the stars and the
   windows, and what the opening, the mask and the life need (the cabin's faces, windows and chimney top, the perch,
   the cracks, pools and logs, the back range's crest). `bear.py`'s bear and its prints are still in the study
   (`actors=True`), but the plate is painted without them.
2. `paint.py` repaints the study with strokes, from a 40 px brush down to 1.2 px (0.9x on the phone).
   - Each stroke is traced both ways along the flow field: the study's edges, from its colour structure tensor,
     blended with the preferred direction. It stops where the colour under it changes.
   - It is drawn as a curved band with round ends. Bristle streaks run along it, its sides are a little ragged,
     and on sky, ice and water it runs dry towards its end.
   - The colour comes from the study, blurred to the brush size within its own region, with a little jitter
     (less in the text area).
   - Later layers paint only where the canvas still differs from the study, or where detail is wanted. The ridges
     and the cabin get a 2.1 px layer, the cabin one more at 1.3 px.
   - Last come the stars, the cabin's windows and the aurora hem's brightest rays. Then a paint-thickness map is lit
     faintly, and a canvas weave and tooth show through, both damped in the text area, and a fine soft grain of about
     1.6/255 in the darks, which the encoder keeps, so the dark sky shows no stepped bands.
3. `make.py` paints each crop from its study without the bear, fits each file to its budget, writes the opening's
   files and the occluder mask, and reports the measurements.

## The opening (`opening.py`)

- The sketch (half size) is drawn from what the study knows, not traced from the picture: a long horizon construction
  line (gone over twice in places), two light guides from the lead's far point, the mountains' crests in overlapping
  strokes, the back range's crest lightly where it shows, quick strokes down the big faces for the gullies, each
  curtain's folded hem with many quick rays rising from it and a few broken touches for its top, the lead's two banks
  (the near one firmer), the floes as quick loops, each ridge's top edge and its bigger slabs' outlines (the perch
  among them), the cabin's walls, roof and chimney (firm) and its windows as small boxes, the cracks (light), the
  pools as loops, the driftwood as two quick lines, a few drift lines on the near ice, and, very lightly, an oval and
  a back where the mother stands in the still. Every line wobbles (slow and fast), presses in and lifts out, may
  overshoot; the chalk breaks up on the ground's tooth. Quick hatching on the shaded faces of the two biggest
  mountains, under the lead's far bank (the dark ice wall) and on the shaded faces of the big near slabs. Lines are
  kept faint where the words are.
- The stage map (quarter size): 40 sky wash; 80 the mountains (both ranges), the ice by the horizon and the aurora's
  glow and dim curtains (running into the start of stage 3); 120 the ice plain, the open water and its floes, the
  melt pools and the cabin; 160 the pressure ridges (the perch, the driftwood) and the near ice (from about the middle
  of the ice down); 200 the lights: the curtains' bright cores (glow above `CORE`, 0.4), the brighter stars and the
  cabin's windows. A light's quarter-size block is whole (no in-between values round it). The page lays a light in at
  45% with what surrounds it, so a core is never a dark cut-out of the ground, and brings it up to full in stage 5: the
  curtains and the windows blaze up last. `aurora.json`'s `sweeps` brush the near ice (4) from the bottom up in level
  strokes and the lights (5) in upright strokes, along the rays.
- The occluder mask (`make.py`, half size, lossless): the ridges and the perch, the cabin, the driftwood, the
  mountains, white; everything else black. (Only the parts under a form's occluders' rects hide anything.)

## The actors

### The bears and the seal (`rig.py`, `sprites.py`; unchanged in this pass)

Each actor is a jointed figure of ellipsoids and round cones joined with a smooth minimum (as `bear.py`), posed per
frame, sphere-traced in numpy at 2x, then repainted with the painting's own stroke painter (`paint.Painter`): strokes
along the fur, at the size and with the colour variation of the painting's own bear's, random choices fixed per brush
position so a stroke stays put from frame to frame where the fur does, the figure's own colours carried past its
outline so its soft edge has no fringe on a dark or a light ground. Eyes (with a catch-light) and noses are laid on
last. Lit to sit in the painting: a lavender grey in the night, the aurora's green as a key from above and behind
(nearly level across, so a frame flipped to face left is lit the same way) and as a rim only where the form turns up
towards it, a cool sky and fill, the snow's bounce. The bears' frames carry their own soft shadow on the ice.

- The mother: `bearWalk` (12 frames, 8 fps; stride 104.9 px per cycle at scale 1, `stride` 8.742 per frame),
  `bearStand`, `bearLookUp`/`bearLookDown`, `bearSniff`/`bearSniffUp`, `bearTurn`/`bearTurnEnd`.
- The cubs: `cubTrot` (8 frames, 12 fps; 62.2 px per cycle, 7.775 per frame), `cubIdle`, `cubLook`,
  `cubSit`/`cubSitIdle`/`cubSitUp`, `cubStandUp`, `cubTumble` (carries the cub 94.2 px forward, `dx`).
- The seal: `sealRise`, `sealLook`, `sealSink`, and `ripple`.

### The second cast (`animals.py`, `sprites2.py`)

Built and drawn the same way (`sprites2.render` is the bears' tracer with each part's own colour, blended softly into
its neighbours' where they meet, and an optional pattern), painted with the same painter at their own brush, eyes
laid on last, and on the ice their own soft contact shadow. Each is drawn at a native size near its size on the page.

- The arctic fox (120 px per metre at scale 1; on a laptop it walks at about 1.07 on the near ice, 0.6 of its size
  at that distance, so it stands a little over half a young cub's height; on a phone, on the far ridge, at 0.6, larger
  than its distance, so it reads at a phone's scale): round and fluffy in its winter coat, a short pointed muzzle, small rounded ears,
  big dark eyes, thin legs set by their toes (two-bone IK to the wrist or hock, then the short last segment), and a
  huge bushy tail (a chain of four segments that floats behind it). `foxTrot` (8 frames, 10 fps): diagonal pairs with
  a moment of suspension, the body floating level, the head steady and low, the tail a beat behind; stride 0.56 m =
  65.9 px per cycle at scale 1 (`stride` 8.233 per frame), so 79 px/s at its laptop scale, and a planted toe keeps its
  place exactly in the rig. `foxStand` (breathing, the tail swaying, an ear flick), `foxSniff` (nose down to the snow,
  sniffing along), `foxListen` (head low, its face turned to us, cocked one way and the other, ears forward),
  `foxPounce` (20 frames, 10 fps: crouch, up onto its hind legs, a high arc with the forelegs tucked, nose first into
  the snow with a burst of snow, buried to the shoulders with its hind legs braced and its tail waving, pulls out with
  snow on its face and shakes it off; it carries the fox 0.78 m = 92 px forward at scale 1, `dx`, and the script
  then moves it exactly that far), `foxSit`/`foxSitIdle`/`foxSitUp` (the tail comes round its feet; it looks at us),
  `foxTurn`/`foxTurnEnd` (round to face us).
- The snowy owl (100 px per metre perched, 95 in flight; perched on a laptop at 0.72 of its distance's size): a broad
  head, flatter than round, set low on broad shoulders that run into it (a hunched, rounded bird, no neck: not a ball
  on an egg), a flat face, yellow eyes with big pupils and a catch-light, sparse short dark bars across the wings, the
  flanks and the lower breast and a few flecks on the back (the face and the upper breast clean), feathered feet; in flight broad wings of arm, coverts, hand and five splayed primaries, seen a
  three-quarter turn towards us so the face shows. Its flying frames are anchored where its feet would be, so it
  lands on its slab and takes off without a jump. `owlGlide` (4 frames, 3 fps: the wings in a shallow V, the primaries
  rising and falling), `owlFlap` (6 frames, 10 fps: downstroke wide and splayed, upstroke with the hands folded),
  `owlLand` (a flare, wings up and feet reaching, then the wings settling), `owlPerch` (breathing, a blink),
  `owlTurn` (the head turns right round to us, holds, blinks, tilts, turns back), `owlTakeoff`.
- The reindeer (44 px per metre; on the far ice at scale 0.45 to 0.56, about 45 px long): a grey-brown cow with a pale
  neck and bib, a white rump and tail, dark legs with pale socks and dark hooves, and antlers (two long thin beams
  sweeping back and up into a C, tines off their upper parts, a brow tine forward). `deerWalk` (8 frames, 6 fps): a
  lateral-sequence walk, each hoof down two thirds of the cycle, the head bobbing with the forelegs; stride 1.5 m =
  65.7 px per cycle at scale 1 (`stride` 8.209 per frame), so 22 to 27 px/s on the far ice. `deerLook`, `deerGraze`
  (frames for the stills; grazing, the neck stretches down and the muzzle reaches the snow).
- The whale (62 px per metre, scale 1.06 to 1.1): a bowhead's tail stock and crescent flukes (a broad inner and a
  narrowing outer part on each side, tips swept back, a notch between them), dark and wet, the undersides face on to
  us a little paler and mottled, a sheen of the aurora on it. `whaleTail` (20 frames, 7 fps, 2.9 s): a swell, the back's
  arch, the stock rising with water running down the flukes and dropping off their edges in short broken streams and
  drops, high and face on (never still: while the water pours off, the flukes tilt a little and sink, `WHALE_HOLD`),
  then tipping towards us and slapping flat on the water: white water thrown up in a crown
  of streaked drops that fall back, the surface churned white, two rings spreading. (The spray is a pale cyan white;
  colours are clipped before they are stored, so a drop lit a shade over white cannot wrap round to magenta, and the
  sheet's encoder gets the nearest painted colour under clear pixels, so a small speck keeps its hue.)
- The effects (drawn directly): `smoke` (16 frames, 8 fps, a seamless loop: puffs leave the chimney, rise, grow, drift
  a little right and thin out, warm just above the chimney and cool higher up), `meteor` (12 frames at 24 fps, half a
  second: a thin streak whose head runs 260 px at 22 degrees and brightens, its trail lengthening, then fading), the
  trails' stamps `printBear` and `printCub` (one print each: a dark hollow with four toes in front and a faint lit
  lip, foreshortened as the near ice is), and the dragons for the morphs (`dragon_desktop`, `dragon_phone`: the aurora
  gathered into a Chinese dragon whose silhouette reads as one: a slender body in a slow S (`DRAGON_SPINE`), a long
  head with a raised brow, a blunt nose and a jaw, branched deer's antlers swept back, two long whiskers from the snout
  trailing back below the head, a mane of long strands streaming back (no saw-teeth), soft wisps along the back, four
  slender legs with three claws each, a tufted tail, a pearl before its nose; then lit as the curtains are: striped
  with their vertical rays, brightest along its lower edge, short rays rising from that edge and turning violet at
  their tops, its outline soft; at its brightest about half the curtain's own light; drawn at its rect's size and kept
  at half of it, since the page stretches it to the rect; RGB is the light's colour and alpha its strength).

## The life (`life.py` writes `art/aurora.json`)

The scene contract is the one in `workspace/static/README.md` ("The scene contract"), with this pass's additions
(two sprite sheets, `depth`, the form's `mask` and `occluders`, `path` steps with `via`, `alpha` on steps, `fade`,
`trails`, `morphs`). As it says: a walk or teleport step may set `scale` (a walk reaches it by its end); a walking
cycle's `stride` is sheet pixels walked per frame at scale 1; `play` holds its last frame, and so does `wait`. Each
actor's `loop` and a shared `sync` let the page start actors at one random point of their loop on each visit. Fields
of ours the engine does not need, and ignores: `cubTumble`'s and `foxPounce`'s `dx`.

- Scale follows the camera: px per metre at row y is (y - horizon) / eye height (desktop horizon 960, eye 1.75 m;
  phone 1205, 2.24 m), so an actor's scale is that over its sheet's px per metre. Every walk is split at the path's
  corners, each step with its scale and the speed that makes the feet stick at that step's mean scale.
- The family (unchanged): its path along the lead's near bank, the mother's two rounds (desktop 77.3 s, phone
  64.8 s), the cubs' small simulation (on her right on a laptop, her left on a phone), the seal on its own timing at
  the spots no bear ever stands in front of. `life.py` checks every point a bear or the fox stands on is ice (the
  phone's fox: the far ridge's snow) and that no place any actor goes is in the words (desktop: not x < 55% and
  y < 60% together; phone: below the top 55%).
- Drawing order (`depth`): the shooting star 1, the reindeer 6, the occluders 8, the whale 9, the seal 10,
  the smoke 12, the fox 26, the owl 28, the cubs and the mother 41 to 43 (cubB behind her, cubA in front, as before).
- The fox (`sync: "ridge"` with the owl; desktop loop 79.4 s, phone 93.7 s): its beat on a laptop is the open near
  ice in front of the family's end of the lead, x 1290 to 1470 at y 1328 to 1336: right of where the words' column
  reaches on a window as narrow as 1280 px (picture x 1257), clear of the driftwood and the pools, so its pounces land
  in open snow; on a phone the snow along the top of the far ridge (a line a little under the ridge's top edge, x 700
  to 1040, right of the owl's block). Two rounds that differ: out, listening and pouncing on the way, a sniff at the end, round,
  back with a listen and a sniff, round, sitting and looking at us; then a longer listen and a second pounce, a rest
  sitting at the far end, a third pounce on the way home. Three pounces a loop.
- The owl (loop = the fox's): once a loop it glides in from the right across the aurora and away into the night
  (getting smaller, flapping, fading out); then it comes down from the right in a long curve (`path`, Catmull-Rom),
  lands on its slab, settles, turns its head to us twice, and takes off to the right. It is timed to be on its slab
  while the fox sits (`land_at`), so the two share the moment on a laptop.
- The reindeer (six actors, `sync: "herd"`, loop 205 s): one crossing every 205 s, in a line about four metres apart
  (two calves smaller), at the speed their own stride wants at their own scale. On a laptop they come in from beyond
  the right edge along the far shore's snow among its low rocks (in front of them: nothing there hides a deer, so no
  antlers float over a rock), walk along the far bank away from us, pass behind the cabin (the occluder) and fade into
  the distance (`alpha` 0 over the last stretch) by x 1268. On a phone they walk the far ice above the near ridge
  (whole), pass behind its tall blocks where those stand in the way (legs and bodies hidden by a solid block, as a
  block hides them) and behind the cabin at the end.
- The whale: hidden 150 to 300 s, then its tail at the next spot (desktop (2262, 1076) and (2118, 1062), phone
  (905, 1352)), clear of the family, the seal's spots and the words; `reflect: true`.
- The smoke: at the chimney's top (desktop (1437.6, 922.1), scale 0.85; phone (358.1, 1167.5), 0.62, so it stays
  below the phone's words), looping. The cabin's windows are lights: `window` lights over their panes (`#ffb25a`, a
  firelight that rises and falls softly every 1.2 to 3.6 s between 0.1 and 0.32, the dim window 0.04 to 0.16), lit
  rects, not round glows; the plate has them at their dimmest.
- The shooting star: hidden 60 to 100 s, then at the next of five places in the sky right of the words on a laptop
  (three in the band under the words on a phone), some running down to the left (`face`). On a laptop none starts
  above y 300: a laptop's usual window is wider than the picture's 16:10, so the page crops the picture's top (about
  180 px at 1440 x 790, 290 at 1920 x 970) and a star up there would fall unseen.
- Trails: the mother's prints every 52 px (63 on a phone), the cubs' every 31 (37), fading over 28 s (20 s for the
  cubs); the page puts them on alternate sides of the way they walk.
- Morphs: the dragon over `[1500, 150, 800, 680]` on a laptop, over the main curtain's curl: its head at the curl's
  foot (low enough to show under that crop), its body along under the curtain's hem, its tail thinning into the
  curtain, so it gathers out of it; and `[290, 1060, 780, 140]` on a phone (under the words, its head to the left; the
  page hides its feet behind the far mountains, which the occluder mask covers), every 240 to 360 s, held 8 s.
  sprites2.py draws each frame for its rect's size and its spine, so after moving a rect run sprites2.py and life.py.
- Occluders: one each, over the cabin on a laptop (`[1340, 900, 150, 100]`) and over the far mountains, the near
  ridge and the cabin on a phone (`[230, 1150, 850, 176]`), depth 8, through `aurora-<form>-occ.webp`.
- Lights: the brighter stars right of the words (desktop: 40) or below the top 55% (phone: 7), as before, and the
  cabin's three windows. Shimmer: unchanged.
- Stills (no motion): the mother looking up, the cubs, the seal (as before); the fox sitting and looking at us, the
  owl on its slab with its face to us, three reindeer on the far ice, one grazing (on a phone on open far ice
  between the ridge's blocks, right of the cabin, so its lit windows show and no block stands in front of them), the
  smoke.

## Previews (`preview.py`)

It reads what the page reads and writes to `workspace/home/_dev/static/aurora-life2/preview/`: contact sheets of every
frame at 4x on a dark and a light ground (`sheet-*`, the dragons at 1x), six moments of the opening per form and the
same moments cropped at full size round the cabin and the fox's ridge (`opening-*-detail`), twelve moments across 60 s
of the family's loop (`life-*`), twelve moments across three minutes of the whole life at full plate size
(`strip-*`, each actor started where a visit might start it, chosen so the rare moments fall in the strip), the still
pose, a GIF of every cycle 480 px wide over the plate where it is used (`gifs/`), a GIF and a contact strip of each
new moment as the page shows it, cropped round it with the plate, the occluders, the trails and the morphs applied
(`moments/`: the fox's routine and its pounce, the owl's pass and its landing, the herd behind the rubble and past the
cabin, the whale, the shooting star, the smoke, the prints, the dragon; and on the phone the fox on the ridge, the
herd behind it, the owl's landing, the whale and the dragon), and a foot-slide strip for each walk (`strip-bearWalk`,
`strip-cubTrot`, `strip-foxTrot`, `strip-deerWalk`). Its small engine follows the contract as above.

To change the composition, edit `LAYOUTS` in `scene.py`. For the plate's handling, edit `STYLES` and `layers()` in
`make.py`. For the bears' build and gaits, `rig.py`, their poses, light and painting `sprites.py`; for the second
cast's, `animals.py` and `sprites2.py`; for everyone's paths, routines, lights, occluders, trails and morphs,
`life.py`.
