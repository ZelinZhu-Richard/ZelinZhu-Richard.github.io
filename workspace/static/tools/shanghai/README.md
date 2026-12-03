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
Long broken reflections on the water, a few stars, a thin crescent moon over Lujiazui. On a small plaza that opens
off the promenade near the foot of the picture stands the bronze Bund Bull, charging towards the river, with a skewer
seller's cart beside it; strings of small red lanterns hang between the promenade's lamps; flags stir on a few of the
Bund's roofs. Two of Lujiazui's waterfront towers carry a dark media facade (the page draws a candlestick chart on
the one and a ticker band round the other). No text, numerals, logos, currency signs or signatures.

The page does not show it at once. It draws it: a chalk sketch on a deep indigo ground, then the paint brushed in
in five stages, and then the picture lives: boats cross the river, people stroll on the Bund's promenade (one with a
small tan dog), a grey tabby cat sits on the river wall under a lamp and now and then goes to sit on the bronze bull's
back, a cream cat sleeps in a loaf further up, pigeons peck on the wall and circle out over the water, the skewer
seller fans his grill under a thread of smoke, sky lanterns rise from the plaza and drift away towards Pudong, two
finless porpoises surface beside the boats (now and then a mother and calf together), and every minute or two a
jade-and-gold Chinese dragon comes out of the clouds, swims behind the towers, loops round the Pearl Tower's upper
sphere and slips away into cloud again. Windows switch on and off, the Pearl Tower's lights pulse, a candlestick chart
draws itself on a tower's facade and a ticker runs round another, stars twinkle, slow clouds drift, night birds and an
aircraft's light cross the sky, and every few minutes a short burst of soft fireworks blooms over Lujiazui. This
folder makes the art and the data for that; the page's engine (`life.js`, not here) plays it.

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
python3 workspace/static/tools/shanghai/life.py              # only the sprite sheets, the masks, shanghai.json (~1 min)
python3 workspace/static/tools/shanghai/preview.py           # previews, without a browser (~15 min, all of them)
python3 workspace/static/tools/shanghai/preview.py --only moments --form desktop --which dragon-a,porp-leap
```

It writes, in `workspace/static/art/`:

| File | What | Size, budget |
| --- | --- | --- |
| `shanghai-desktop.webp` | the finished painting without the moving actors (the plate; also the no-JavaScript picture) | 2400 x 1500, at most 420 KB |
| `shanghai-phone.webp` | the same for the phone | 1080 x 1920, at most 260 KB |
| `shanghai-desktop-sketch.webp`, `-phone-sketch.webp` | the chalk sketch, grey (white = chalk), half size | at most 60 KB |
| `shanghai-desktop-stages.webp`, `-phone-stages.webp` | the stage map, grey, lossless, quarter size | at most 40 KB |
| `shanghai-sprites.webp` | the first sheet: the walkers, the cats, the boats, the birds, the pigeons, the lanterns, the seller and his smoke (lossless) | at most 200 KB |
| `shanghai-sprites2.webp` | the second sheet: the dragon's head, body segments and tail, the porpoises, the clouds, the still dragons (lossy, exact alpha) | at most 200 KB |
| `shanghai-desktop-occ.webp`, `-phone-occ.webp` | the occluders' mask, grey, lossless, half size: white where the plate covers what passes behind it | at most 80 KB |
| `shanghai.json` | the scene data for both forms (the contract below) | at most 150 KB |

The colour study, the painting before and after the boat came out, the decoded plate and a difference image go to
`workspace/home/_dev/static/shanghai/` (git-ignored); previews to `workspace/home/_dev/static/shanghai-life2/preview/`.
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

What this pass added to the plate (`props.py`, and a few lines in `scene.py`), each with its own seeded generator so
the rest of the study keeps every random choice it had (the painter's strokes are re-laid all the same, so the
brushwork moves a little everywhere):

- **The moon**: a thin pale crescent (desktop at 1560, 372, r 15, in the open sky left of the Pearl Tower; phone 330,
  1106, r 11.5), a faint earthshine on the rest of its disc, a soft halo in the haze; never gold, never a coin. It is
  painted in stage 5 with the stars. Placed where it shows: a laptop's usual window is wider than the picture's 16:10
  and the page crops the picture's top (about 180 px at 1440 x 790, 290 at 1920 x 970); a narrow phone crops the phone
  picture's left (about 190 px at 390 x 844).
- **The plaza and the Bund Bull**: the promenade widens inland into a small paved plaza with a rounded kerb (desktop t
  -218 to -122 m, to 40 m inland; the trees and the road's lights give way to it). On it, at 28 m inland, the bull:
  a lit 3D figure (rig.py) in profile facing the river and Pudong, head down, horns forward, the near foreleg lifted,
  the hind legs driving, the tail whipped up in an S; dark bronze lit warm by the lamps, its nose and horns rubbed
  bright; on a low granite plinth. 62 px from the plinth's back to the horns at scale 1 (58 px on the desktop plate,
  50 px on the phone's). It is laid into the study with the Bund's label, so the painter strokes it with the small
  brushes, and its traced silhouette goes into the sketch. The walkers' lanes (5.5 to 14.5 m) pass it on the river
  side. Its anchor gives the dip of its back, where the tabby sits.
- **The skewer stall**: a small red cart on two wheels with a red-and-cream striped awning, a grill of glowing coals and
  a row of skewers, a bare bulb (a light), on the plaza beside the bull, in a pool of warm light.
- **Red lanterns**: a thin dark cord sagging between each pair of lamp heads along part of the promenade (desktop t
  -60 to 125 m; a catenary), five to nine little lanterns hanging from it (red ovals about 2 x 3 px with a dark cap
  and a warm heart, laid as light touches after the brushwork so they stay crisp), a faint red spill on the paving
  under each string; every third lantern is a dim red light the page twinkles.
- **The Bund's fronts**: a red flag on a pole on some of the nearer roofs (7 on the desktop picture); on the grander
  fronts' middle bays, engaged columns two floors tall with capitals; awnings over some ground-floor arches; more
  variety in the windows (a television's blue, a drawn orange curtain, a green lampshade, a few more lit, dark panes
  catching a little of the city's light). The river faces are seen nearly edge on, so this pass also gives the
  nearer buildings' faces towards us (the large faces in shade): a thin string course at every floor, engaged columns
  on the nearest ones, warm shop canopies at street level with their light on the pavement, and more lit windows,
  warm and a few cool (all with the new details' own random draws).
- **Lujiazui**: a few more lit windows on the generic towers and the far bank's low blocks; on the two nearest
  waterfront towers (0.965 and 0.905 of the width) a dark glass media facade, part of the face (no frame), kept clear
  of windows (the windows drawn there are dropped after the tower's own random draws). The chart's tower is wide
  (half-width 30 m: its panel about 94 x 83 px on the laptop's picture), and its panel carries a dim finished chart at
  rest (`props.chart_walk`), so the picture without JavaScript shows a chart, not a blank screen; the page covers it
  with the glass (`bg`, sampled from the plate by `life.py`) before it draws its own. Their corners are the chart's and
  the ticker's quads. (The wider tower changed the scene's later random draws: the plate's windows and brushwork moved
  a little everywhere, as for every pass.)
- `sky_fn` also returns the cloud banks' density alone (`f.dens`), for the occluder mask.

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
| `corgi` (young man in a short burgundy jacket, a small tan dog with a white chest on a red leash) | the same | new: a brisk walk up the promenade on the lane 7 m from the wall and back; the dog trots ahead |
| `cat` (grey tabby, white bib and paws: dark in the night like the walkers, lit warm on the lamp's side and violet from Pudong, never a daylight orange) | catSit (10, 3), catLook (4, 1.6), catGroom (4, 3), catStretch (5, 2.5), catWalk (6, 6), catSettle (3, 3), new: catJump (5, 8), catJumpDown (4, 8) | sits on the river wall beside a lamp facing the water, its tail up in an S behind it, swishing slowly from one side to the other (the tip about 7 px at scale 1), an ear twitching; turns its head to us and blinks slowly; washes a paw and an ear; stretches; walks into the lamp's pool, sits there, comes back; new: once a loop it walks across the promenade to the bronze bull, gathers itself, jumps up onto its back (the jump's frames carry the height, 35 px at scale 1; then it is moved to the back's anchor), settles, sits there facing the river, looks round at us, washes, stretches, hops down and walks back to its wall |
| `cat2` (cream, asleep in a loaf) | loafSleep (6, 1.6), loafLook (7, 1.4), cat2Stretch (5, 2.5), cat2Walk (6, 6), cat2Settle (3, 3) | new: asleep on the wall under the next lamp up, breathing, the tip of her tail twitching; now and then she lifts her head, turns it to us, opens her eyes, blinks slowly and goes back to sleep; twice a loop she gets up, stretches, walks 7 m along the wall and settles again |
| `pigeon0` to `pigeon3` | pigeonSit (6, 3), pigeonFly (4, 10), pigeonLand (3, 5) | new: four on the river wall, 8 to 12 px apart, pecking and bobbing; every 46.7 s they take off one after another (0 to 0.7 s apart), circle out over the water and back (8 s, every flight the same time, so they stay together: one `sync`, `loop` 46.7) and land |
| `vendor`, `smoke` | vendor (4, 3), smoke (8, 5) | new: the skewer seller at the end of his cart fanning the coals, resting a moment now and then; a thin thread of smoke off the grill, warm at its foot, curling downwind |
| `lantern1` to `lantern3` | lantern (4, 5) | new: paper sky lanterns, each let go from its own place on the plaza and along the promenade, rising steeply, then leaning over the river towards x 1400 to 1560 (well left of the Pearl Tower, where the dragon loops and the fireworks are), each with its own sway, speed and drift, smaller as they go (scale 0.95 to 0.4 of a walker's), fading out at the top; about one a minute between them, the first two of a visit together |
| `porpA`, `porpB` | porpRoll (10, 8), porpLeap (14, 11) | new: Yangtze finless porpoises (about 22 px long on the laptop's picture, a quarter of the tour boat; drawn at that size: matte slate grey, a pale belly band, a big round head with no beak, a small eye, a gentle smile, no fin, bowed in every airborne frame, a pixel of light on the forehead): each surfaces every 20 to 50 s at one of four places on the near water in front of the tour boat's lane, either rolling (the round head first with a puff of breath, the smooth finless back rolling over) or leaping clear in an arc (a small splash, and soft broken ripple arcs where it comes out and where it goes in) |
| `porpPair` | porpPair (14, 11) | new: a mother and her calf leaping together, the calf a beat behind and lower, every 60 to 140 s |
| `dragon` (a chain, below) | dragonHead (4), dragonBody (20, one a segment), dragonTail (4); the chain's fps 4 | new: see "The dragon" |
| `cloudA`, `cloudB` | one frame each | new: two long soft night clouds at the painted cloud bank's own value (darker than a lamp-lit cloud would be), lit rose-violet from below, their feet torn into wisps, drifting slowly across the sky right of the words (3 to 4 px/s, about five minutes a crossing), fading in and out |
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
The corgi's walker strides like the lady (2 x 8.4 = 16.8 px a cycle side on, 18.9 px/s at scale 1; 4.5 px a cycle up
or down the promenade, 5.1 px/s). The cream cat walks as the tabby does (11.7 px a cycle, 11.7 px/s at scale 1); the
tabby's walk to the bull and back uses the same stride at the mean scale of its two ends.
Boats move at a steady speed on the water (ferry 4.5 m/s, tour boat 3.2, barge 2.0), each at its own depth.

The walkers keep to lanes spread across the promenade's width (5.5, 8, 10, 12 and 14.5 m from the water's edge), so
they do not queue in single file along the lamps.

Lights (`lights()`): the switched windows (70 desktop, 32 phone) as `window` lights, each a little larger than the
dab the plate left out (2.4 to 3.2 px a side) and at least 0.6 bright, so that a window going on or off registers; the promenade's and the far
bank's lamps as a faint `twinkle`; the stars clear of the words as `twinkle` (depth 0.4: behind the dragon and the
clouds); the Pearl Tower's spheres, its shaft's
up-lights and spire lights as one slow `pulse` through muted rose, violet and pale gold that climbs the tower
(`phase` by height); the three towers' crowns as slow `pulse` glows; a red aircraft beacon `blink` at each tall top.
One faint `shimmer` on the Pearl Tower's long reflection. New: the red lanterns as a faint red `twinkle` each, the
grill's coals (an orange `twinkle`, 0.7 to 1.8 s) and the stall's bulb. The Pearl Tower's lights have depth 0.5, so the
dragon covers their glow where its loop passes in front of the tower.

## The dragon

A Chinese dragon (龙), jade green and gold, swimming through the sky over Lujiazui. `dragon.py` paints it and models
how the engine bends it; `more.py` gives its routes.

- **Drawn as a chain** (the contract's `kind: "chain"`, as `life.js` `chainPlace` and `chainSegs` place it): 22
  pieces 24 px apart along the trail the head leaves (the head, 20 body segments of which the last six are the thin
  tail, the tuft), each turned to the trail's direction plus the slope of a sideways wave that travels from the head
  to the tail (amp 13 px, length 250 px, 95 px/s, its amplitude growing over the first 0.3 wavelength), and flipped top
  to bottom where the trail heads left so its back stays up. The body is about 600 px from the nose to the tip of the
  tuft at scale 1 (desktop), 27 px deep at its fullest; on the phone the whole chain is at 0.72.
- **The head** (4 frames, a cycle at 4 fps; its anchor is the neck joint): a long snout with a pale gold nose and a
  nostril, an open mouth (the jaw drops a little and closes) with fangs, a small fierce eye (a gold iris, no white, a
  dark slit pupil, a tiny glint) under a gold brow, deer's antlers swept back, a beard of flame tufts, a flowing gold
  and red mane of seven locks that wave, two long whiskers from the upper lip that curl forward and down in front of
  the chin and stream back below the jaw, waving, and the front legs, each with a flame tuft at the elbow and four
  spread talons, paddling. The head's features are 1.5x the body's scale (a dragon's head is big).
- **The body** (20 frames, one for each segment, front to back, as `life.js` hands them out): jade scales in
  overlapping rows, gold belly plates, a row of gold and red flame spines along the back. The depth follows the body:
  a little slimmer at the neck, fullest behind the shoulders, easing off past the hips, then tapering steeply over the
  last six segments (the tail, so it bends with the trail as the body does) to a thin tip; the 13th segment carries
  the hind legs, swept back as it glides. Each segment is 2.1 spacings long and its back two fifths fade, so the joints do not
  show; the scales, plates and spines repeat in steps that divide the spacing, so neighbours agree.
- **The tail** (4 frames, a cycle): the flame tuft at the tip, flickering.
- **Light**: the city's rose glow from below, the night sky's cool light from above, a thin gold rim; the jade and gold
  keep a little of their own colour (a faint glow), so that at night it still reads green and gold. Every frame is
  then toned into the painting (`_finish`): about a fifth less saturated and 15% darker, a warm pink-violet uplight on
  its belly side and a cooler, darker back, a faint violet rim along its lower edge, a fine mottle. Lightly repainted
  with the picture's stroke painter.
- **Its routes** (desktop; the phone's the same shape in its band between the words and the horizon), every via point
  keeping the whole dragon right of the words: hidden 6 to 12 s, then route A: out of the lower cloud bank at the right
  edge (fading in), behind the Shanghai Tower, the SWFC and Jinmao's crown, then once and a third round the Pearl
  Tower's upper sphere (radius 61 px: clockwise on the screen, so it passes in front of the columns under the sphere
  going left and behind the shaft above it going right), up and right into the upper cloud bank, where it fades out;
  hidden 40 to 75 s; route B: out of the upper cloud bank, down round the sphere the other way and away to the right
  through the lower bank; hidden 35 to 70 s. A pass lasts about 35 s at 82 px/s (62 on the phone), so it appears every
  75 to 115 s. The line in touches the circle and the line out leaves it along a tangent (`_touch`), and every route
  is resampled to evenly spaced places (`_even`: a centripetal Catmull-Rom through the designed points, which never
  overshoots, at 24 px, 18 on the phone): the page draws a plain Catmull-Rom through a path's places, which overshoots
  where they are unevenly spaced, and the body, which turns right way up as it passes a vertical tangent, would flip
  and flip back on such a wiggle.
- **Behind the painting**: `dragon` has depth 1; the form's occluder (depth 2) covers the Lujiazui part of the picture
  through `shanghai-<form>-occ.webp`: white over the far bank's towers and blocks (the study's labels, a pixel wider),
  the cloud banks at up to 0.55 of their density, black over the moon and over the Pearl Tower's sphere's lower half
  and the columns under it (so the loop's lower arc passes in front). The drifting clouds (depth 3) pass in front of it.
- **Still painting**: one composed frame per form (`dragonStill`, `dragonStillPhone`) of the chain on route A as its
  head comes level under the sphere's left side (a level head, the body stretched back up behind Jinmao and the
  SWFC), the mask baked in.

## Finance on the far bank

- **The chart** (`charts`): the quad of the dark media facade on the waterfront tower at 0.965 of the width (desktop
  94 x 83 px, corners clockwise from the top left; phone 68 x 60), 10 candles (8 on the phone, so a candle's body is
  about 5 px wide) drawn over 40 s, then scrolling; about a third fall, in pullbacks of one or two. Rising candles red
  (`#c4525c`), falling green (`#4c9c7a`), as markets in China colour them; glow 0.45; `bg` the panel's glass.
- **The ticker** (`tickers`): the band round the tower at 0.905 (desktop 62 x 12 px), 6 px/s (4.5 on the phone), small
  up and down marks in the same colours. No text, no numbers, no currency signs anywhere.
- **Fireworks** (`fireworks`): every 180 to 300 s three to five soft blooms in muted rose, pale gold, soft teal and
  lilac over the Shanghai Tower and the SWFC, right of the Pearl Tower (whose sky is the dragon's: the page also holds
  a show back while the dragon is out) (desktop area 1960, 400, 440 x 300; phone 440, 1060, 620 x 220, taller than
  before so its sparks are larger), depth 2.5, in front of the towers and the cloud bank, reflected about the far
  bank's water line (y 1165; phone 1600). The colours (`FIREWORKS` in `more.py`) are soft but light enough that a spark of a few
  pixels shows against the night at a laptop's scale; the page adds them from nothing and fades them, so nothing
  flashes.

## How often

| Moment | How often |
| --- | --- |
| the dragon | a pass of about 35 s every 75 to 115 s (the first 6 to 12 s after the life starts) |
| a porpoise surfacing | each of the two every 20 to 50 s; the mother and calf every 60 to 140 s |
| sky lanterns | three, about one a minute between them; the first two of a visit go up together |
| pigeons taking off | every 46.7 s |
| the tabby on the bull | once a loop of the cat's script (about every 3 minutes) |
| fireworks | every 3 to 5 minutes (held back while the dragon is out) |
| clouds | each crossing about 5 minutes, then hidden 20 to 160 s |

## The scene data (`shanghai.json`)

The contract the engine reads, as written here (the page's README has the whole of it), with this pass's additions
marked new:

```
{ "key": "shanghai",
  "forms": { "desktop" | "phone": {
      "size": [W, H], "plate", "sketch", "stages",
      "actors": [ { "id", "script": [steps], "scale", "layer": "back"|"front", "shadow", "reflect",
                    new: "depth", "loop", "sync" },
                  new: { "id": "dragon", "kind": "chain", "segments": 22, "spacing", "fps": 4,
                         "frames": { "head": [4], "body": [20, one a segment], "tail": [4] },
                         "wave": { "amp", "length", "speed" }, "script", "scale", "layer", "depth": 1 } ],
      "lights": [ ... ], "shimmer": [ {"rect": [x,y,w,h], "bands", "speed", "strength", "sway"} ],
      new: "occluders": [ { "rect": [x, y, w, h], "depth": 2 } ], "mask": "shanghai-<form>-occ.webp",
      new: "charts": [ { "quad": [tl, tr, br, bl], "candles", "period", "up", "down", "glow", "bg" } ],
      new: "tickers": [ { "quad", "speed", "up", "down" } ],
      new: "fireworks": [ { "area": [x, y, w, h], "every": [min, max], "blooms": [min, max], "colors", "reflect",
                           "depth": 2.5 } ],
      "stillActors": [ {"sprite", "x", "y", "scale", "flip", "shadow", "reflect"} ] } },
  new: "sprites": [ { "src": "shanghai-sprites.webp", "frames": {...} }, { "src": "shanghai-sprites2.webp", "frames": {...} } ],
  "cycles": { "<cycle>": { "frames": [...], "fps", for walk cycles: "stride" (sprite px a frame at scale 1) } } }
```

- New steps used here: `path` ({via: [[x, y], ...], speed, cycle, scale?, alpha?}: the dragon's swims, the pigeons'
  circles, the lanterns' rise), and `alpha` on a step (the dragon, the lanterns and the clouds fade in and out; a
  teleport's alpha is set at once).
- Depths: the stars 0.4, the dragon 1, the occluder 2 (lights, the chart and the ticker 2 by default; the Pearl Tower's
  lights 0.5), the fireworks 2.5,
  the clouds 3, the boats and the porpoises 5, the promenade's people, cats, pigeons and seller 6, the smoke 7, the
  lanterns, the birds and the aircraft 8.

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
| `figures.py` | the walkers (and the corgi), the dogs, the balloon, the cat, the birds, the aircraft light, the three boats |
| `props.py` | new: what this pass paints into the plate: the moon, the plaza, the bull, the stall, the red lanterns, the screens |
| `dragon.py` | new: the dragon's head, body and tail frames, and the chain model (where the engine puts each piece) |
| `critters.py` | new: the porpoises, the pigeons, the sky lanterns, the cream cat, the tabby's jump, the seller and his smoke, the clouds |
| `more.py` | new: this pass's actors, routes and lights, the occluder mask, the chart, ticker and fireworks, the still dragon |
| `engine.py` | new: a model of life.js's actors (walk, play, wait, hide, face, teleport, path, alpha, chains) for the previews and the still dragon |
| `life.py` | the two sprite sheets, the masks and `shanghai.json`: routes, scripts, lights, still actors |
| `preview.py` | a model of the page: contact sheets, the opening, the life loop, a 12-frame strip over 3 minutes at full size, a GIF of each new cycle and of each new moment as the page shows it (occluders applied), the words' area check |
