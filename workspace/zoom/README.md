# Richard, All the Way Down

An infinitely zooming painting, published at `/art/zoom/`. Eight scenes
loop for ever: in each one an object (the door) is painted as a flat dark
indigo opening, the next scene shows through it, and the view zooms into
the door until the next scene fills the window. Scene 8's door leads back
to scene 1.

| # | Scene | Door |
|---|---|---|
| 1 | Finland | the lens of the ski goggles on Richard's forehead |
| 2 | Shanghai | the dark pearl inside the ring of golden fire |
| 3 | 2 a.m. | the laptop screen |
| 4 | Chapel Hill | the globe on the seminar table |
| 5 | San Francisco | the phone screen he holds up |
| 6 | The garage | the tiny screen under the cartoon Richard on the big monitor |
| 7 | The lab | the big wall display |
| 8 | The trading floor | the glass of the snow globe |

## Where the pictures come from

Richard made the eight scenes (1536 x 1024, anime key-art style) with an
image-generation model, from his own design and references and the prompts
in `PROMPTS.md`, and for each a close-up: an exact crop of the scene round
its door (512 x 341 px; 608 x 405 for the lab) repainted by the model at
1536 x 1024, three times as sharp. They were then assembled here: copied
unchanged into `scenes/` (`scene-N.webp` and `scene-N-detail.webp`), the
doors traced in both, the hidden polar bears marked, and alt text written.

## What is in this folder

- `scenes/` – the published pictures, served at `/art/zoom/scenes/`.
- `scenes.json` – the data the viewer reads: for each scene its title,
  stamp, picture, alt text, door outline (`door.bbox`, `door.polygon`,
  clockwise, 1 to 2 px inside the opening), the click circle on its hidden
  polar bear (`bear`, with `bear.also`, a list of `[x, y, r]`, where more
  than one polar bear is painted in the scene: any of them counts), and its
  close-up (`detail`: `src`; `rect`, the crop `[x, y, w, h]` it repaints;
  and `polygon` and `bbox`, the door as painted in the close-up, about
  0.3 px inside its opening once widened). All coordinates are pixels in
  the scene's 1536 x 1024 frame.
- `tools/` – the Python scripts that trace the doors and publish the
  close-ups; `tools/README.md` says how to regenerate everything.
- `PROMPTS.md` – the image prompts.
- The viewer: `page.mjs` (the page, with scenes.json inlined as it is),
  `viewer.js` (the canvas), `geometry.js` (its maths, tested by
  `tests/zoom.test.mjs`), `zoom.css`, and `build.mjs`, which checks
  scenes.json against the contract and writes `/art/zoom/`. The viewer
  clips each door to its outline widened by 0.9 px (`GROW` in
  `geometry.js`), so the next scene reaches the painted rim without
  crossing it. A scene's close-up fades in early in the zoom into that
  scene (from 10 to 42 percent more magnification than at the hand-over,
  a second or two), is drawn only while that scene is the outermost one,
  and only into its rectangle, its edges faded over 24 px.
  A visitor can look round what the window's crop cuts off (a sideways
  drag, the arrow keys): on a phone or an ultrawide screen most bears are
  there, and `tests/zoom.test.mjs` checks every bear can be reached on
  each window shape.

## Two outlines for each door

The dark opening in a close-up is drawn at three times the resolution and
differs from the scene's by a few scene pixels: up to 6 round the pearl
(the close-up's is larger), up to 4 at the snow globe and 3 at the goggles
(narrower in places), and up to 5 round the lab's hand, which the close-up
draws a little differently. No one outline fits both pictures: one that
reaches the close-up's rim leaves a ring of the scene's dark paint, or
covers part of the scene's rim, and the other way round. So each door has
two outlines, and each picture is drawn with its own:

- `door.polygon` (traced in the scene, `tools/doors.py`): the next scene
  is clipped to it while the scene's own picture is drawn: before its
  close-up fades in, while the scene is itself seen through a door, and
  for good if its close-up does not load.
- `detail.polygon` (traced in the close-up, `tools/details.py`): the next
  scene is clipped to it while the close-up is drawn.
- While the close-up fades in, the viewer draws the scene with the next
  scene through the scene's outline; then the close-up, at the fade's
  opacity, everywhere but inside its own outline; then the next scene
  again, at that opacity, through the close-up's outline. Every pixel is
  then exactly the two pictures, each with the next scene through its own
  opening, mixed: no ring of either one's dark paint and no next scene
  over either one's rim, at any zoom. The fade is over before the opening
  starts to widen for the hand-over, so the widening needs one outline.
- The box the next scene is mapped onto covers both outlines.

A close-up that loads late is put to use only where it would not show yet
(for any scene but the outermost, or for that one before its fade), so it
never pops in and a door's outline never changes on screen.

The first close-ups (`generated/first-closeups/`), of which only scenes 6
and 7 lined up well enough to ship, were replaced by these eight in
December 2026.

Working files (the source pictures, debug overlays, and the archive of an
earlier code-drawn attempt) stay in the git-ignored
`workspace/home/_dev/zoom/`.
