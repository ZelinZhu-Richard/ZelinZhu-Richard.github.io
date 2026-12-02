# Zoom scene tools

Two scripts fill the computed parts of `../scenes.json`. Everything else in
that file is written by hand and the scripts leave it alone: `id`, `key`,
`title`, `stamp`, `src`, `alt` and `bear` (the bear circles were placed by
eye, radius at least 28 px; `bear.also` lists, as `[x, y, r]`, any more
polar bears painted in the same scene, such as Finland's two cubs).

Both need Python 3 with numpy, Pillow and scipy, and run from anywhere.
Neither writes `__pycache__`. Their debug pictures go to the git-ignored
folder `workspace/home/_dev/zoom/` (`doors/` and `details/`).

All coordinates are pixels in the scene's own 1536 x 1024 frame, measured
continuously: pixel column `i` spans `[i, i + 1)`.

## 1. Scenes

The published pictures are `../scenes/scene-1.webp` to `scene-8.webp`,
copied byte for byte from `workspace/home/_dev/zoom/generated/` (all are
under 500 KB, so none was re-encoded). To replace one, copy the new file
over it and run both scripts again, then check its bear circle and alt
text by eye.

Scenes 3 and 8 were replaced on 2 December 2026 by Richard's second
versions (the first ones are in `generated/replaced/`). Scene 3 is a wider
composition, Richard fully in frame at the desk and the laptop smaller: its
seed and `expect` box in `doors.py` changed (the screen is about 277 x 181
px round (903, 437)), its bear is the white plush left of the laptop, and
its alt text was written again from the new picture. Scene 8 differs in
one background figure; its door outline and its bear (the plush on the
right-hand monitor) were checked again and are unchanged.

## 2. Doors: `doors.py`

```sh
python3 workspace/zoom/tools/doors.py            # all scenes
python3 workspace/zoom/tools/doors.py 5 7        # only some
python3 workspace/zoom/tools/doors.py --dry-run  # do not write scenes.json
```

For each scene it starts from a seed point inside the door (the `SEEDS`
table at the top of the script, read off the picture), takes the median
colour round it as the fill, grows the near-flat region, lets it creep a
few pixels into the soft glow at the edge (never past the painted rim),
fills holes, smooths, traces the outline 1 px inside the opening and
simplifies it to 24 to 80 points, clockwise on screen. It refuses to write
if a door leaves its expected box, if the outline crosses itself, or if any
part of it comes within 0.5 px of the rim, and prints how far inside the
edge the outline lies (min / median / max). It writes `door.bbox` and
`door.polygon`.

Look at `_dev/zoom/doors/scene-N-door.png` (whole scene) and
`scene-N-door-zoom.png` (the door at 1:1, enlarged) after every change.
If a new picture's door moves, change its seed and `expect` box; if the
outline wobbles or stops short of a glowing rim, adjust `edge`, `grow`,
`sigma` and `close` (the comments in the table say what each does). Do
not use `close` where something crosses the opening (scene 7's hand): it
would swallow the fingers.

## 3. Close-ups: `details.py`

```sh
python3 workspace/zoom/tools/details.py              # measure and report only
python3 workspace/zoom/tools/details.py --publish    # publish all eight
```

Each close-up in `workspace/home/_dev/zoom/generated/details/`
(`scene-N-detail.webp`, 1536 x 1024) is an exact crop of its scene,
repainted by the image model at three times the resolution (2.5 for the
lab, whose crop is larger). The crops are given, not fitted: they are the
`RECTS` table at the top of the script, `[x, y, w, h]` in scene px, the
same numbers as `generated/centre-inputs/scene-N.txt` (the script stops if
the two disagree). For each scene it

- measures how well the close-up lines up with its crop (edge-map
  correlation, and the shift of each textured patch against the scene;
  December 2026: correlation 0.83 to 0.88 on edge maps, median shifts
  under 1 px) and the difference in tone;
- finds the dark opening in the close-up with the method of `doors.py`,
  at the close-up's resolution (the `CLOSEUP` table: the scene's settings
  with `grow`, `sigma` and `close` scaled, then any overrides), traces it
  `INSET` scene px inside the opening (1.2; 0.95 to 1 where the rim is
  crisp), up to 160 points, and maps it back into scene px;
- refuses to publish if the outline is not simple, if the opening comes
  within 24 px of the crop's edge (where the viewer fades the close-up
  out), or if the outline, widened by the viewer's `GROW`, crosses the
  close-up's rim;
- reports how the outline differs from the scene's (`door.polygon`), and
  writes overlays to `_dev/zoom/details/`: `scene-N-overlay.png` (the
  close-up at 50 percent over the scene) and `scene-N-door.png` (the door
  at the close-up's resolution: green, its own widened outline; magenta,
  the scene's).

`--publish` copies each close-up to `../scenes/scene-N-detail.webp` (as
made; re-encoded at WebP quality 88 only if over 450 KB, which none is)
and writes its `detail` entry: `src`, `rect`, and `polygon` and `bbox`,
the door as painted in the close-up. It leaves `door` alone, so run
`doors.py` first. `--publish 6 7` would publish only those and set the
others' `detail` to null. Look at `scene-N-door.png` after any change: the
green outline should hug the rim all round, with no band of the dark fill
outside it.

Current state (December 2026): all eight published. Scene 7's close-up
uses a narrower creep than its scene (`edge` 90, `grow` 40 close-up px)
so the opening stops at the sleeve; scenes 1, 3 and 5, whose rims are
crisp, are traced closer to the rim. The first close-ups
(`generated/first-closeups/`, fitted by correlation; 6 and 7 shipped) are
superseded.

The viewer uses both outlines, each with its own picture (`../README.md`,
"Two outlines for each door"). To check a change without a browser, render
frames of each transition with the viewer's own maths (`geometry.js`), and
look at the rims at full size.
