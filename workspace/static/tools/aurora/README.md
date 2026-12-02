# Aurora painting

The arctic painting behind `/static/` (one of the two that switch on each load). The northern lights hang in a
curtain that sweeps down from the upper right to the horizon on the right: green at the hem, a little violet at the
top, a fainter curtain behind it. Under it, low snow mountains, then sea ice with pressure ridges and a lead of
open water that mirrors the green. A polar bear walks along the near edge of the lead in the lower right, three
quarters from the side, head a little raised: cream-white fur lit green along its back, cool grey-blue in shade,
its shadow firm on the ice. A trail of prints runs back to the right edge. The upper left is dark indigo sky with
faint stars and the lower left plain snow, both kept calm for the text: on a laptop the column of words covers
about x < 46% and y < 88% of the picture, and no ridge stands there (only low rubble along the very foot). On the
phone the curtain rises in an arc from the horizon on the left to high on the right, and rubble lines the lead's
near bank. No text, numerals, logos or signatures anywhere.

Everything is made by these scripts: no downloaded images, models, textures, fonts or photographs, and no Blender.

## Regenerate

From the repository root (needs Python 3 with numpy, Pillow with WebP, and scipy; about two minutes for both):

```sh
python3 workspace/static/tools/aurora/make.py              # both files
python3 workspace/static/tools/aurora/make.py --only phone # one of them
```

It writes `workspace/static/art/aurora-desktop.webp` (2400 x 1500, at most 420 kB) and
`workspace/static/art/aurora-phone.webp` (1080 x 1920, at most 260 kB): opaque WebP at the highest quality up to
92 that fits the budget (both fit at 92). The colour study, the painting before encoding and the decoded WebP go
to `workspace/home/_dev/static/aurora/` (git-ignored). Every random choice is seeded, so a rerun writes the same
bytes. The script never writes `__pycache__`.

It prints the text area's luma (mean, 99th percentile and maximum, Rec. 709 on the decoded WebP) and the contrast
of the page's off-white text on it. The text area is `LAYOUTS[...]['text']`: x < 46% and y < 88% on desktop, the top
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

To change the composition, edit `LAYOUTS` in `scene.py`. For the bear's shape or pose, edit `parts()` in
`bear.py`. For the handling, edit `STYLES` and `layers()` in `make.py`.
