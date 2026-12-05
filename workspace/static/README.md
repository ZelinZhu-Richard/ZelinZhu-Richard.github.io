# The static page (`/static/`)

The site on one plain page. One narrow column of text sits in the upper left over a full-bleed painting:

- the name, "Richard Zhu";
- three short paragraphs, with a few phrases as bold links to their pages;
- one row of the seven sections, in lower case;
- one row of ways to reach me (email, GitHub, LinkedIn, X);
- "Switch to full site", back to `/`.

The structure follows a common pattern for personal pages: a short text column over a painting. The painting draws
itself when the page opens and then lives: small animals and boats move, lights twinkle, the aurora shimmers
([The drawing and the life](#the-drawing-and-the-life)). Nothing was copied from any other site: not its words, its
picture, its animals, its code or its styles.

Every page on the instrument look links here from a corner of the window: "Switch to static page" (`STATIC_SWITCH` in
`site/pages.mjs`, `site/DESIGN.md` "The corner").

## Files

| File | What it is |
| --- | --- |
| `page.mjs` | The page: its words, its links, the two paintings' markup, the switch (`pickScene()`) and the life's mode (`lifeMode()`), both run inline in the head. |
| `static.css` | Its one stylesheet. It shares nothing with `public/portfolio.css`. |
| `life.js` | The drawing and the life: one module, no dependency, at most 44 KB. Its pure parts are exported for `tests/static.test.mjs`. |
| `build.mjs` | `buildStatic(output)`: writes `static/index.html`, `static.css` and `life.js`, copies the contract's files from `art/` (`contractFiles()`: the fixed ones and those each scene's JSON names), and returns what is wrong with the art (`checkArt()`, `checkLife()`, `sceneProblems()`). |
| `art/*.webp` | The plates (the finished paintings without their animals and boats) and the life files, made only by the scripts in `tools/`: nothing downloaded. |
| `art/<scene>.json` | The scene contract: what life.js draws and moves ([The scene contract](#the-scene-contract)). |
| `tools/shanghai/` | The Shanghai painter (numpy, Pillow, scipy). How to regenerate both files: [tools/shanghai/README.md](tools/shanghai/README.md). |
| `tools/aurora/` | The aurora painter, with the polar bear (numpy, Pillow, scipy). How to regenerate both files: [tools/aurora/README.md](tools/aurora/README.md). |

`tools/build.mjs` runs `buildStatic()` after the sharks' pass, so the page gets none of their files. It runs before
`workspace/og`, which points the page's `og:image` at its card (`workspace/og/cards/static.png`). A missing painting,
a wrong size or one over budget does not stop the build early. The build reports it at the very end and then fails.
`tools/verify.mjs` checks the built page. `tests/static.test.mjs` checks the source.

## Light on purpose

- One HTML file of about 7 KB (the limit is 14 KB), one stylesheet (`/static/static.css`), one inline script in the
  head and one module (`/static/life.js`, deferred, at most 44 KB). No sky, no sharks, no web font, and nothing from
  another host.
- The life costs little: on top of the plate a visitor downloads the scene's JSON, its one or two sprite sheets, (only
  for the drawing) its sketch and stage map, and (once the life starts, for a form with occluders) the occluders' mask:
  at most 700 kB on a laptop and 480 kB on a phone. A visitor who asks for less motion gets the JSON and the sheets,
  and the plate (both scenes have a shimmer, which a later "Play animation" needs; the `<img>` has already fetched
  it), but no sketch, stage map or mask. One canvas, at most 30 frames a second, the pixel ratio capped at 1.5, paused while the tab is hidden. After
  the drawing the canvas is clear over the `<img>` (which shows the painting at the screen's full sharpness) and holds
  only what moves, and only what moves is redrawn: about 1 to 2% of the canvas in a median frame.
- The system sans of the instrument look (`--font-body` in `public/portfolio.css`). The look's night (`#0c0b19`), ink
  (`#ece9e1`) and aurora (`#39f0a6`, for hover and the focus ring).
- It works without JavaScript. The HTML names Shanghai (`<html data-scene="shanghai">`), so that painting shows, as a
  still picture (its plate, without the animals and boats). The canvas and the two buttons are never displayed.

## The paintings: one per load, and a different one each time

Two paintings, each in two sizes. This is the asset contract (`STATIC_ART` in `build.mjs`, checked by the build,
the test and `tools/verify.mjs`):

| File | Size | Budget |
| --- | --- | --- |
| `art/shanghai-desktop.webp` | 2400 x 1500 | 420 kB |
| `art/shanghai-phone.webp` | 1080 x 1920 | 260 kB |
| `art/aurora-desktop.webp` | 2400 x 1500 | 420 kB |
| `art/aurora-phone.webp` | 1080 x 1920 | 260 kB |

They are served at `/static/art/<the same names>`. A budget is in decimal kB (420 kB = 420,000 bytes), as in
`workspace/scenes`. Each is the finished painting without what moves (the plate): it is the picture the page shows
without JavaScript and what life.js draws on. Shanghai: the skyline at night across the Huangpu, with the Oriental
Pearl Tower and the Lujiazui towers on the far bank and the old stone buildings of the Bund on the near bank. Aurora:
the northern lights over arctic sea ice, along a strip of open water. What moves is life.js's, drawn on the plate:
in Shanghai the dragon round the towers, boats and porpoises on the river, people, cats, pigeons and sky lanterns on
the promenade, a chart and a ticker on two towers, fireworks now and then; in the aurora a polar bear and her two cubs
on the ice (with their footprints), a seal and a whale in the water, a fox, an owl and reindeer, a shooting star, and
now and then a dragon in the aurora. The `alt` text in `page.mjs` (`STATIC_SCENES`) describes the painting as the page
shows it, animals included (the canvas is hidden from assistive technology, and almost every visitor who hears the
`alt` text runs JavaScript). If a painting changes what it shows, change its `alt` text too.

Each painting is a `<figure>` with a `<picture>`. The phone file is used for tall windows: under 700px wide, or no
wider than 4:5 (a tablet held upright, where the wide file would be cropped to its right 40% and its towers would
stand behind the words). Every other window gets the wide one. The choice is by shape (`PHONE` and `WIDE` in
`page.mjs`); the type keeps its 700px step. On a tall window from 700px the column keeps the wide type, and there is
room below it (48vh) to scroll the words away and see the painting's lower part. The painting covers the window
(`object-fit: cover`) and is anchored to the bottom right. Both paintings keep their detail in the lower and right
parts: on a laptop the column covers about the left half of the picture down to nearly its foot, so that part is
calm sky, dark land or water. The phone files keep every landmark in their right 80%, which a tall phone still shows.

The switch is a few lines inline in the head, so it runs before the first paint:

1. It reads the last painting this tab showed from `history.state`, which a reload keeps even where site data is
   blocked; failing that, the last one this browser showed, from `localStorage` (`static-scene`).
2. `pickScene(last)` returns the other one. On a first visit, or for a key it does not know, it picks one at random.
3. It keeps the choice in both places and sets `html[data-scene]`.
4. It preloads the chosen file for the window's shape.
5. If the choice is not the default (Shanghai), it adds that painting from its `<template>` once the document is
   parsed.

Every storage and history access is wrapped in `try`/`catch`: a private window or blocked site data still gives a
painting, and a reload still switches it. `static.css` shows only the painting and caption whose key is on `<html>`.
Shanghai is live markup and `loading="lazy"`: when the aurora is chosen it is `display:none` and never fetched. The
aurora is in a `<template>`, whose content the browser never fetches. So a visitor downloads one painting, with or
without JavaScript (without it, Shanghai). `pickScene()` is written so that its own source runs in the page
(`String(pickScene)`). The test runs that inline script as shipped, in a sandbox.

## The drawing and the life

What the page does when it opens, and afterwards (`life.js`):

1. **The head decides, before the first paint** (`lifeMode()` in `page.mjs`, inline in the switch):
   - `opening`: the drawing, then the life. The default.
   - `still`: the finished painting with its animals and lights at rest (`stillActors`), no motion. For a visitor whose
     system asks for reduced motion, or who pressed "Still picture" (kept in `localStorage`, `static-life` = `still`).
   - `live`: the life without the drawing. For a visitor who asks for reduced motion but pressed "Play animation"
     (`static-life` = `play`), and for a browser without modules (it never runs `life.js`, so it is never asked to wait).

   It sets `html[data-life]`. For `opening`, `static.css` holds the painting back (`visibility:hidden`) and shows its
   deep indigo ground (`#12112a`) instead, while the text keeps its night behind it and its contrast. If `life.js` has
   not taken over within 6 seconds, the head sets `late` and the painting shows as it is.
2. **`life.js` loads** `art/<scene>.json`, then, for the form the `<picture>` shows (it asks the same media query as
   the `<source>`): for the drawing the plate, the sketch and the stage map; the plate also when the form has a
   shimmer (else the `<img>` has it, and life.js never decodes it); and the sprite sheets, alongside (the drawing does
   not wait for them: its last frame holds until they are there). The occluders' mask comes once the life starts, so
   the drawing never waits for it. It counts an image as there once it is decoded
   (`decode()`, where the browser has it). Then it takes over: it shows the canvas in the painting's `<figure>` (over
   the picture, under the night wash) and the two buttons, and sets `data-life` to `drawing`, `live` or `still`. If a
   file fails it sets `late` at once (the painting shows as it is); with no 2D canvas, too. If the files come after the
   head stopped waiting (`late`), the life starts all the same, without the drawing: the canvas is clear over the
   painting the visitor already sees, and the animals fade in. An error later hides the canvas again (`off`).
3. **The view.** The canvas covers the window. Picture pixels map to it as `static.css` maps the `<img>`: `object-fit:
   cover`, anchored at the bottom right (`cover()`: scale `max(w / W, h / H)`, the picture's top left at
   `(w - W s, h - H s)`). The canvas is at the device's pixel ratio, capped at 1.5 and never finer than the picture
   itself. A resize redraws; a resize that makes the `<picture>` switch files (a tablet turned) shows the plain
   painting while the other form loads, then the life comes back without the drawing (and if the `<picture>` switched
   back meanwhile, it loads that form instead; a "Replay drawing" whose files arrive after the form changed is
   dropped).
4. **The drawing** (about 13 s, `TIMING`): the ground; the chalk sketch (`#cfc8e8` at 55%) drawn on over 2.2 s through
   soft dabs that travel in four broad passes, top to bottom, each left to right; then five paint stages, each brushed
   in over 2.35 s and overlapping the next by 0.35 s: 1 sky, 2 far, 3 middle, 4 subject, 5 lights and finish. From the
   stage map each stage gets its share of every pixel (a tent around its value, so the five add up to one) and about
   600 stroke points inside it in a sweeping order with scatter (`stageAreas()`). By default (`SWEEPS`) sky, far and
   middle are brushed left to right with flat strokes, the subject from the bottom up with upright ones, the lights
   anywhere; a scene may give its own `sweeps` (the aurora brushes its near ice in level strokes and its curtains'
   cores in upright ones, along the rays). A light (a pixel of stage 5) is laid in at 45% (`UNDER`) with what surrounds
   it (the nearest value of 160 or less) and brought up to full in stage 5, so a bright curtain or a lit window is
   never a dark hole in a painted place, and the lights still blaze up last. The paint mask is one canvas at the
   sketch's half size; each frame stamps the next strokes (four flat brush marks with firm edges and bristle streaks,
   at their angle and size) into that stage's layer (made when the stage begins, freed when it ends), which is cut to
   the stage's share and added to the mask; near the end of its time a stage closes its holes (by time, so alike at
   any frame rate) and is then filled whole. The plate is drawn through the mask over the ground and the sketch, which
   fades a little as the paint comes. At the end the mask is whole, the canvas shows exactly the plate, and the
   drawing's buffers are freed.
5. **The life**, drawn on the clear canvas over the `<img>` (lights added light on light; on the canvas that shows as
   nearly the same). The actors run their looping scripts (below); an actor with a `loop` starts at a random point of
   it on each visit (actors with the same `sync` at the same point, so a family stays together), so a visitor does not
   see the same minute twice running. Lights twinkle, windows switch on and off now and then, the tower pulses through
   its colours; the shimmer brightens in slow travelling bands and sways by a few pixels in slices; in a scene with
   snow, a gust of a few flakes now and then (every 45 to 110 s, for 6 to 10 s). When the life starts the actors fade
   in and the lights come up over 1.2 s (from nothing after the drawing, which ends on the plate's own dimmest level;
   from their resting level after the still painting), and the shimmer rises softly: nothing jumps. A chart begins
   empty and draws its candles in; after the still painting it begins finished.

   **Depth.** Everything is drawn in order of its depth (smaller is farther), then by kind, actors of one depth nearer
   (lower) over farther: shimmer 0; morphs and fireworks 0.5; back actors 1; lights, charts and tickers 2; front
   actors 3; footprints half a step under their actor; snow over everything. Each of these may set its own `depth`
   (an actor in its definition or, for a while, in a step). An **occluder** (a rectangle of the plate with a depth)
   hides from whatever moves with a smaller depth (actors, chains, fireworks, morphs) the part its mask covers: that
   mover is drawn in a canvas-sized scratch canvas, clipped to the rectangle being repainted, cut there by the mask
   (white where the plate is in front; only where the occluder's rect and that rectangle meet), and that rectangle
   alone is laid on, so the `<img>` shows the tower through it, sharp. Lights, charts and tickers are painted on the plate's surfaces and are
   never hidden. The mask (one greyscale image per form) is loaded when the life starts and turned into alpha once;
   until it is there, a mover an occluder would hide is not drawn (so a dragon never shows in front of a tower and
   then pops behind it); if it cannot be loaded, nothing is hidden.

   **A chain** (the dragon) records where its head goes, a point every 2 px or more, as a path with its length; its
   segments sit at `spacing` along it behind the head (head first, drawn tail first so the head is on top), each turned
   to the trail's way there and right way up (flipped, not upside down, when it goes left), with a sideways wave
   across them that travels from head to tail (none at the head, full from 30% of a wavelength). A segment takes the
   alpha the head had where it now is, so a body comes out of a fade in where the head did, and the actor's own alpha
   over all of it fades the whole. A jump (a teleport) begins a new trail; segments beyond the trail are not drawn, so a
   body grows out of where it began. Its frames: the head's and the tail's cycle at `fps` (default 6), the body's are
   spread along the body (a list as long as the body gives each segment its own: legs, a thinner tail). A **path** step
   is a Catmull-Rom curve through its places, from where the actor is, leaving the way the actor was going (so path
   steps in a row meet without a corner), walked by length at `speed`; space its places fairly evenly.

   **A chart** is a seeded walk that mostly rises, with pullbacks (about a third of the candles fall, often two
   together; ten candles end lower than they began less than one time in ten): a candle every `period / candles`
   seconds, filling from the left, then scrolling; its height is at least a whole chart's, so its first candles do not
   shoot up the panel; rising candles in `up`, falling in `down`; each candle a body (60% of its slot), a wick and a
   wider faint glow (`glow`), all added (light on light) as small rects laid onto the facade's quad by the affine of
   its corners (so in its perspective); with `bg`, the quad is first covered with the panel's glass (over the plate's
   resting chart, which shows without JavaScript), fading in with the life; looked at twice a second. **A ticker** is
   a band of small up and down marks, each with a short bar, in `up` or `down`, scrolling along its quad at `speed`
   (picture px a second), looked at 8 times a second.
   **Fireworks**: every `every` seconds a show of `blooms` soft blooms one after another (it waits, 3 s at a time,
   while a chain, the dragon, is out), each up to 28 sparks thrown out at speeds from 0.4 to 1 of the fastest (so a
   bloom fills a disc, not a ring), that slow, sag and fade over about 2.5 s (from nothing, so nothing flashes); each
   spark a short streak along its way, the track of its last 0.3 s, brightest at its head (long while it flies, a dot
   as it falls), a dim soft core while the bloom bursts; added, with a dim squashed reflection under the water's line
   `reflect`; never more than 120 sparks; each bloom (and its reflection) a box of its own.
   **Footprints** (`trails`): while their actor walks (not hidden, not under the words), a stamp every `every` px of
   its way, left and right of it in turn, facing its way, fading out over `fade` s; at most 80 a trail; repainted
   twice a second, and at once when a print is laid or has faded. **A morph** (the aurora's dragon): every `every`
   seconds its sprite comes in over 2.5 s, added over its rect, holds `hold` s and goes out over 2.5 s, and between its
   shows it is not drawn at all; looked at like a light, and hidden like a mover behind the occluders deeper than it
   (the aurora's dragon behind the far mountains).

   Nothing moving is drawn over the words or the corner: an actor (a chain as a whole) fades out over about 0.6 s
   while it would cross the column (from its name to "Switch to full site", in the window, so on a phone until the
   words are scrolled away) or the corner's buttons and caption, and fades in again after (an actor that comes out of a
   hide clear of them shows at once, at its own alpha: a shooting star or a porpoise is not muted by a fade); a light
   there rests; a morph fades out over about a second; a chart, a ticker, a firework bloom whose bloom or reflection
   lies there, or a flake there is not drawn; and the shimmer calms (all of a scene's shimmer at once, so no seam)
   while any of it is under them.
6. **Cost.** After the drawing, each frame clears and redraws only the rectangles that changed (an actor's old and new
   place, with its shadow and reflection; each segment of a chain; each bloom of a show and its reflection; a light or
   a morph whose level shows a step of 1/16, looked at six times a second; a chart twice a second, a ticker 8 times;
   the footprints twice a second; the shimmer, six times a second), clipped, in the draw order; the plate is not
   redrawn (the `<img>` shows it). Rectangles are joined only when that paints no more. The shimmer re-slices the plate
   in 12-pixel strips. At most 30 frames a second, paused while the tab is hidden; the drawing's and the shimmer's
   buffers are freed when they stop. Over the real scenes the median frame repaints about 1 to 2% of the canvas, and
   a frame with the dragon out about 4 to 5% (a development check against a full repaint on a software canvas gave
   the same pixels; the tests check the share of the canvas repainted, that the mask cuts only inside what is
   repainted, and that a morph is not drawn between its shows).
7. **Still** ("Still picture", reduced motion): every light at rest, every chart finished (all its candles) and every
   ticker at rest, then the `stillActors`. Nothing else: no chain (give a painted pose of it as a still actor), no
   fireworks, footprints or morph, and no mask is loaded (still actors are drawn over everything: place them clear of
   the towers).
8. **The buttons**, beside the painting's name: "Replay drawing" plays the drawing again (loading the sketch and stage
   map first if this visit has not); "Still picture" stops all motion and shows the finished painting with its animals
   at rest, and becomes "Play animation". The choice is kept in this browser. Nothing is announced while it moves; the
   canvas is `aria-hidden`.

## The scene contract

The painters write, for each scene `K` (`shanghai`, `aurora`) and form `F` (`desktop` 2400 x 1500, `phone` 1080 x 1920),
into `art/` (`LIFE_ART`, `namedFiles()` and `checkLife()` in `build.mjs`; `npm run build` fails on what is missing,
wrong or heavy):

| File | What it is | Size | Budget |
| --- | --- | --- | --- |
| `K-F.webp` | The plate: the finished painting without its actors | 2400 x 1500 / 1080 x 1920 | 420 / 260 kB |
| `K-F-sketch.webp` | The chalk sketch, greyscale: white is line, black nothing | half: 1200 x 750 / 540 x 960 | 60 kB |
| `K-F-stages.webp` | The stage map, greyscale, lossless: 40, 80, 120, 160, 200 for stages 1 to 5, soft between | quarter: 600 x 375 / 270 x 480 | 40 kB |
| `K-sprites.webp` | The first sprite sheet with alpha for the scene's actors, frames in a grid | any | 200 kB |
| `K-sprites<name>.webp` | A second sheet, if the JSON names one (`K-sprites2.webp`); at most two | any | 200 kB |
| `K-F-occ.webp` | The occluders' mask, greyscale: white where the plate is in front of what moves behind it (towers, cloud banks, ice blocks), soft at the edges; for a form with occluders | half: 1200 x 750 / 540 x 960 | 80 kB |
| `K.json` | The scene (below) | | 150 kB |

The JSON, the sheets, and one form's sketch, stage map and mask together stay within 700 kB (desktop) and 480 kB
(phone).

```json
{ "key": "aurora", "snow": true,
  "forms": { "desktop": { "size": [2400, 1500], "plate": "aurora-desktop.webp", "sketch": "aurora-desktop-sketch.webp",
                          "stages": "aurora-desktop-stages.webp", "actors": [], "lights": [], "shimmer": [], "stillActors": [] },
             "phone": { "...": "the same for 1080 x 1920" } },
  "sprites": [{ "src": "aurora-sprites.webp", "frames": { "bearWalk0": [0, 0, 160, 96, 80, 92] } },
              { "src": "aurora-sprites2.webp", "frames": { "owlFly0": [0, 0, 90, 60, 45, 30] } }],
  "cycles": { "bearWalk": { "frames": ["bearWalk0", "bearWalk1"], "fps": 6, "stride": 9 } } }
```

A form may also have `"occluders"`, `"mask"`, `"charts"`, `"tickers"`, `"fireworks"`, `"trails"` and `"morphs"` (below).

- **Sprites** are one sheet `{ "src", "frames" }` or a list of up to two; the first is `K-sprites.webp`. A frame's name
  is unique across the sheets, and a frame lies inside its own sheet. Every other field names frames by name, whatever
  sheet they are in.
- **Coordinates** are pixels of that form's picture. A frame is `[x, y, w, h, anchorX, anchorY]` in the sheet; the anchor
  (in the frame's own pixels) is the actor's ground point, its feet or waterline. Frames face right; the engine flips
  them when the actor goes left.
- **A cycle** is `{ "frames": [...], "fps": n, "stride": px }`. While walking, a cycle advances one frame per `stride`
  sheet pixels walked at the actor's scale, so feet do not slide; without `stride`, one per `speed / fps`. While
  playing or waiting it runs at `fps`.
- **An actor** is `{ "id", "script": [steps], "scale", "layer": "back" | "front", "shadow": true|false, "reflect": true|false,
  "loop"?: s, "sync"?: name, "depth"?: n }`. `depth` places it in the draw order and behind the occluders deeper
  than it (default: back 1, front 3; see Depth above). `loop` (its script's length in seconds) lets the page start it at a random point of
  its loop on each visit; actors with the same `sync` start at the same point (give them loops of exactly the same
  length: fixed waits).
  `shadow` draws a soft contact shadow under its feet; `reflect`, a broken reflection under its waterline (flipped,
  squashed, at 35%, in four slices that shift a pixel or two). The script loops for ever. The actor starts where its
  loop ends (the last place a step names), at the last scale, alpha and depth a step sets. Steps:
  - `{ "do": "walk", "cycle", "to": [x, y], "speed": px/s, "scale"? }`: walks there in a straight line (a `scale` is
    reached by the end, evenly as the ground point moves: for going away or coming near).
  - `{ "do": "play", "cycle", "times": n }`: plays the cycle n times, then holds its last frame.
  - `{ "do": "wait", "seconds": [min, max], "cycle"? }`: stays, for a seeded random time; loops `cycle` if given,
    else holds the frame it has. Any step may name a `"frame"` to show from its start.
  - `{ "do": "face", "dir": "left" | "right" }`, `{ "do": "teleport", "to": [x, y], "scale"? }`: at once.
  - `{ "do": "hide", "seconds": [min, max] }`: not drawn for a while (a seal under water). Paint its ripple as frames
    of a cycle it plays before it hides.
  - `{ "do": "path", "via": [[x, y], ...], "speed": px/s, "cycle"?, "scale"? }`: glides through the places on a smooth
    curve (Catmull-Rom from where it is, leaving the way it was going), at `speed` along the curve; faces the way it
    goes. A walking cycle advances by distance, as on a walk.
  - `{ "do": "fade", "alpha": 0 to 1, "seconds": [min, max], "cycle"? }`: stays, and fades to `alpha` meanwhile.
  - Any step may carry `"alpha"`: the actor's alpha eases there over the step (at once for a step that takes no time:
    a teleport with `"alpha": 0` comes in unseen); and `"depth"`: from that step on, at once.

  A place may lie up to 25% of the picture beyond its edge (`ENTRY_MARGIN`), so a boat or a bird can come in from
  outside. Every script names at least one place (a walk, a path or a teleport) and, unless it is a chain's, uses at
  least one cycle.
- **A chain** is an actor with `"kind": "chain"`, `"segments": n` (3 to 80, head and tail included), `"spacing": px`
  (picture px between segments at the actor's own `scale`; they scale with it), `"frames": { "head": [...],
  "body": [...], "tail": [...] }` (frame names; head and tail cycle at `"fps"`, default 6; the body's are spread along
  it), `"wave": { "amp": px, "length": px, "speed": px/s }` and its script (paths, mostly). A segment's frame is
  anchored at its joint and faces right (the head's way). Give it a `depth` below the occluders it passes behind. In
  the still painting it is not drawn: give a painted pose of it as a still actor.
- **A light** is `{ "x", "y", "r", "color": "#rrggbb" or a list, "kind", "period": [min, max] s, "min", "max",
  "phase"?: 0 to 1 }`, added (light on light) on top of the plate as a soft dot: paint the plate with the light at its
  dimmest. `phase` sets where in its period a light starts (else it is seeded at random): lights with one period and
  phases in order rise one after another (the Pearl Tower's colour climbs it). Kinds: `twinkle`
  (a slow, uneven twinkle), `pulse` (slowly up and down, changing colour at its dimmest when given a list), `blink`
  (a short soft blink each period), `window` (`{ "x", "y", "w", "h", ... }`, a small lit rectangle that switches on
  and off, softly, every `period` seconds).
- **A shimmer** is `{ "rect": [x, y, w, h], "bands": n, "speed": px/s, "strength": 0 to 0.25, "sway": px, "feather"?: px,
  "mask"?: "green" }`: that part of the plate brightened in `bands` travelling bands and swayed by up to `sway` pixels,
  feathered into the picture around it over `feather` pixels (default 15% of its shorter side). With `mask: "green"`
  only what the aurora's green lights moves (a pixel whose green stands above its red and blue; read from the plate
  at an eighth of the size, so soft): mountains, ice and sky inside the rectangle stay still. Keep it tight: it is
  repainted six times a second.
- **Lights** may have a `depth` too (default 2). They are never hidden by an occluder.
- **Occluders** are `[{ "rect": [x, y, w, h], "depth": n }]` with the form's `"mask": "K-F-occ.webp"` (an occluder may
  name it too): whatever moves with a smaller depth than an occluder and crosses its rect is hidden where the mask is
  white (soft where it is grey). Paint the mask from the plate's own shapes; leave a gap where a mover should pass in
  front (the Pearl Tower's shaft below its upper sphere, for the dragon's loop).
- **Charts** are `[{ "quad": [[x, y] x 4], "candles": 3 to 80, "period": s, "up": "#rrggbb", "down": "#rrggbb",
  "glow"?: 0 to 1, "bg"?: "#rrggbb", "depth"? }]`, the quad's corners top left, top right, bottom right, bottom left
  (a facade in its perspective): `candles` candles come one by one over `period` seconds, then the chart scrolls.
  Rising candles are `up` (red, as in Chinese markets), falling `down` (green); keep them muted. `bg` is the panel's
  glass as the plate shows it (the painter samples it): the page covers the quad with it before it draws, so a plate
  may carry a dim resting chart there for the page without JavaScript. **Tickers** are `[{ "quad", "speed"?:
  px/s, "up", "down", "depth"? }]`: a band of marks scrolling along the quad (no text, no numbers, no symbols).
- **Fireworks** are `[{ "area": [x, y, w, h], "every": [min, max] s, "blooms": [min, max], "colors": ["#rrggbb", ...],
  "reflect"?: y, "depth"? }]`: blooms fill at most the area (keep it clear of the words); `reflect` is the water's
  line, under which a dim reflection shows (keep that clear of the corner too). Over the occluders' depth a show is
  drawn in front of the towers (Shanghai's, over the river).
- **Trails** (footprints) are `[{ "actor": id, "stamp": frame, "every": px, "fade": s, "depth"? }]` for an actor (not a
  chain) of the same form; the stamp's anchor is its middle.
- **Morphs** are `[{ "rect": [x, y, w, h], "sprite": frame, "every": [min, max] s, "hold"?: s, "depth"? }]`: the sprite,
  stretched to the rect and added, comes and goes now and then (the first time within about 30 s to 0.6 x `every`).
  An occluder deeper than it hides it where its mask is white (default depth 0.5: behind every occluder).
- **stillActors** are `{ "sprite", "x", "y", "scale", "flip", "shadow"?, "reflect"? }`: drawn once on the plate for the
  still painting (reduced motion, "Still picture"). Choose pleasant poses. Under them the still painting draws every
  light once, at rest: a window on or off (seeded, as the life starts it), every other light half way between its
  `min` and `max`, a pulse in its first colour; and every chart finished and every ticker at rest.
- **"snow": true**, on the scene or one form: now and then a few flakes in a gust.
- **"sweeps"**, on the scene: the drawing's strokes per stage, five `[dx, dy, angle, scatter]` (life.js `SWEEPS` are
  the default): the direction the stage is brushed in, the strokes' angle in radians (0 level, 1.57 upright), and how
  much the order is scattered.

`sceneProblems()` checks all of this; `tests/static.test.mjs` also runs every actor's script (a chain's every
segment) for an hour of simulated time and fails if one leaves its picture, produces a number that is not finite or
shows inside the words' part of the picture (a laptop's x < 55% and y < 60%, a phone's top 55%); and fails if a
firework area, a morph, a chart or a ticker lies there.

### Adding an actor

1. Paint its frames into one of the scene's sprite sheets (facing right), and add each to that sheet's `frames` with
   its anchor at the feet or waterline.
2. Add its cycles to `cycles` (a walk with a `stride` that matches its step length in sheet pixels).
3. Add it to each form's `actors` with a script, a `layer` and, on ice or ground, `shadow`; on water, `reflect`. Keep
   its path away from the words (the upper left on a laptop, the top on a phone) and the corner (the bottom right on a
   laptop): it fades out where it would cross them.
4. Give it a `depth` if it should pass behind an occluder, or sit in a particular order with the others.
5. Give it a resting pose in `stillActors` if the still painting should show it.
6. `npm test` and `npm run build` check the contract and the budgets.

## Contrast: 7:1 over any painting

The text is ink. Two layers keep it at 7:1 or more, at any window size and scroll, over any painting, even pure white
(and so over every frame of the drawing and the life, which lie under the same layers):

- A thin night wash over the whole painting (`.scene::after`). It is stronger towards the top left: .36 at the left
  edge, .3 at the column's right edge, then it fades to almost nothing on the right. On phones it runs from the top
  down.
- Behind the column only, a field of night (`main::before`, `--hold` .64, or .72 on phones). It moves with the words
  and fades out beyond them on every side: 120px to the sides and 40px above and below (24px on phones). There is no
  box and no edge.

The test reads both from `static.css`, finds the thinnest wash anywhere the words can be, and checks ink over white
there. The phone value is higher because the column fills most of a phone's window, over the painting's lower part
too. Below the column there is room (60vh) to scroll the words away and see the whole painting. The caption and the two
buttons sit on a feathered patch of night of their own, whose full-strength core reaches 64px past the ends of the row
(and life.js keeps everything that moves from under it); the buttons are ink. Under 940px wide (a phone held sideways,
a small window), where that row of about 290px would reach the column's lines, the corner ends the column instead, in
the flow, with the caption first so the buttons do not move it when they come (on phones without the patch, over the
column's stronger night).

## The words, and where each comes from

The page uses only the site's own sentences. `tests/static.test.mjs` checks each one against its source and fails on
any sentence without one.

| Sentence on the page | Source |
| --- | --- |
| I’m a high school senior. | About page lede (`site/pages.mjs` `aboutPage()`): "High school senior." |
| I work on computer science and economics, and do machine learning research at UNC PRIMES, | About page lede: "I work on computer science and economics, and do machine learning research at UNC PRIMES." |
| where I build and train deep learning models on brain imaging data. | `EXPERIENCE` UNC PRIMES `desc` (`site/content.mjs`): "I build and train deep learning models on brain imaging data." |
| Most of my time goes into AI: machine learning research, my startup ZeroMind, and small experiments that end up on this site. | `ABOUT.paragraphs[0]`, word for word |
| ZeroMind is one agent that runs on every frontier model, keeps a single memory of your whole life, and gets better at it every week. | `EXPERIENCE` ZeroMind `desc`, word for word (ZeroMind's one sentence) |
| I am also the lead developer of Apex Analysis, an open-source stock analysis app. | `EXPERIENCE` MeridianAlgo (Sep 2025–now) `desc`: "Lead developer of Apex Analysis, an open-source stock analysis app" |
| I built Al9ha, a quant research system. | `EXPERIENCE` Al9ha `desc`: "Built a quant research system" (Nov 2025–Jun 2026, so in the past tense) |
| It only ever paper traded. | `EXPERIENCE` Al9ha `desc`, word for word |
| Away from the keyboard I ski, and I will stand in the snow at 3am to see the northern lights. | `ABOUT.paragraphs[3]`, word for word |
| Questions, or want to build something? Email me. | The footer's invitation (`FOOTER_LINE` in `site/pages.mjs`) |

The bold links: "machine learning research" goes to `/research/`, "Apex Analysis" to `/projects/#apex-analysis`,
"Al9ha" to `/projects/#nexus-tensor-alpha` (that chapter says "The public site calls it Al9ha"), and "Email me" to the
email address. The contact row uses `LINKS` in `site/content.mjs` and adds no destination of its own.
