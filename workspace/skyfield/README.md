# Skyfield

The homepage's night sky, live, behind the inner pages, so the world continues
past the homepage. A standalone port of the approved shader in
`workspace/home/engine/sky/sky.js` (indigo base, dense stars, a Milky Way band
with dust lanes, cyan-green aurora curtains with fine rays, a small nebula):
no three.js, no imports, raw WebGL2, one full-screen triangle, one draw call,
no textures. About 40 KB of source (15 KB gzipped).

| File | What it is |
|---|---|
| `skyfield.js` | The module (ships as `/skyfield/skyfield.js`) |
| `build.mjs` | `SKYFIELD_FILES`, `buildSkyfield(output)`: copies the module to `output/skyfield/` |
| `tools/` | Offscreen preview on the system OpenGL, no browser (see below) |
| `tests/` | `node --test workspace/skyfield/tests/*.test.mjs` |

## Mounting

```html
<canvas id="sky" aria-hidden="true"></canvas>  <!-- fixed, inset 0, z-index -1, pointer-events none -->
<script type="module">
  import { mountSkyfield } from '/skyfield/skyfield.js';
  const canvas = document.getElementById('sky');
  const sky = mountSkyfield(canvas, { preset: 'research' });
  // the reading column (full height) and the header (a box, re-measured every frame)
  sky.setQuietZones([{ element: document.querySelector('main'), column: true }, document.querySelector('.site-header')]);
  const room = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);
  addEventListener('scroll', () => sky.setScroll(scrollY / room()), { passive: true });
  addEventListener('pointermove', (e) => sky.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true });
  sky.setScroll(scrollY / room());
</script>
```

The canvas is sized by CSS (usually `position:fixed; inset:0`) and drawn at a
lower resolution (the sky is soft). `mountSkyfield` returns at once: the WebGL2
context and the shader are made in an idle callback after first paint (with
`KHR_parallel_shader_compile` the compile does not block either), and the canvas
fades in over `fade` ms after its first frame. Until then it is transparent at
`opacity: 0`, so the page's CSS background shows. Without WebGL2 nothing is
drawn and the canvas stays empty: keep the CSS sky as the fallback.
`canvas.dataset.skyfield` is `pending`, `ready`, `unsupported`, `error` or
`disposed`, for CSS that wants to know.

## API

`mountSkyfield(canvas, options) -> handle`

| Option | Default | Meaning |
|---|---|---|
| `preset` | `'page'` | A name from `SKYFIELD_PRESET_NAMES` (unknown names throw a `TypeError`) |
| `seed` | the preset's | Overrides every preset's seed (the same stars on every page) |
| `tier` | from the device | `0`, `1` or `2`: octave budgets and buffer scale. Auto: 2 on desktops, 1 with a coarse pointer or 4 cores or fewer, 0 with 2 cores or 2 GB or less. A software renderer (SwiftShader, llvmpipe) gets tier 0 and one still frame |
| `fps` | `30` | Cap for the drift and the scroll easing |
| `feather` | `160` | CSS px over which a quiet zone fades out |
| `dim` | `0.8` | How much a quiet zone dims the galaxy and aurora (stars a little less) |
| `ceiling` | `0.018` | Linear luminance no pixel under a quiet zone can exceed (see Contrast) |
| `fade` | `1200` | Fade-in in ms after the first frame (0: none; none under reduced motion) |
| `opacity` | `1` | The canvas opacity it fades in to |

| Handle | Meaning |
|---|---|
| `setScroll(p)` | Page progress 0..1. The camera turns `travel` degrees over the page (default 9 down, 3 right), eased over ~0.2 s, so the sky drifts up and left behind the content, slower than it: the parallax of a world behind the page. 0.5 is the composed view |
| `setPointer(x, y)` | -1..1 from the centre, y down. Up to ~1 degree of parallax, eased over ~0.6 s |
| `setQuietZones(list)` | Up to 6. An Element is a box, measured every frame (a header, a figure). `{ left, right }` or `{ element, column: true }` is a full-height reading column. `{ left, top, right, bottom }` (or `x, y, width, height`, a DOMRect) is a box. Viewport CSS px. `null` restores the default: a centred column 62% of the width (320 to 1000 px) |
| `setPreset(name)` | Switch the composition; no recompile |
| `pause()`, `resume()` | Stop and restart drawing |
| `hold(on = true)` | Hold the sky still where it is (no drift, twinkle or easing; scroll and pointer are kept for later), or let it move again. A held sky still redraws when its quiet zones change. The pages' "Pause the sky" button and a page whose motion is off use it. |
| `stats()` | `status`, `tier`, `scale` (buffer px per CSS px), `width`/`height` (buffer), `cssWidth`/`cssHeight`, `frames`, `fps` (cap), `measuredFps`, `drawMs` (CPU submit time), `compileMs`, `governor`, `steps`, `paused`, `held`, `hidden`, `offscreen`, `reducedMotion`, `software`, `preset`, `seed`, `time` |
| `dispose()` | Cancel everything, release the context (`WEBGL_lose_context`) |
| `ready` | A promise: `true` after the first frame, `false` if it never draws |

Also exported: `SKYFIELD_PRESETS`, `SKYFIELD_PRESET_NAMES`, and `__skyfield`
(the pure shader and uniform builders, for `tools/` and the tests).

## Contrast: the reading column

Inside a quiet zone the galaxy and aurora are dimmed, the aurora goes out of
focus (soft lower edge, no hem line) and turns from green to a faint cyan-blue
ghost (green stays the page's accent), the base darkens 20%, and then a hard
ceiling applies: no pixel's luminance exceeds `ceiling` (0.018), through a soft
knee, so nothing clips visibly. Across the feather the ceiling falls in log
space, which reads as an even fade rather than an edge. At 0.018, `--ink` is
12.7:1, `--muted` 7.49:1 and `--faint` 4.98:1 against the brightest pixel in the
zone (measured on the renders, not only computed). The column must be the real
text column: anything outside the zones gets the full sky (99th percentile
luminance about 0.6). Text in the margins (the page scale, margin notes, the
header) needs its own zone.

## Presets

`page`, `research`, `about`, `projects`, `art`, `fun`, `blog`, `daily`. All share
the look; a section variant changes only where the band and the aurora sit,
and the seed. `page` keeps the homepage's seed (7), so its stars are the
homepage's stars. Layouts are composed in NDC of the rest camera (pitch 20,
fov 52, the view at mid-scroll), so they hold at any aspect; the vertical field
widens on tall screens (`tan(fov/2) * (aspect / 1.6)^-0.3`).

Fields of a preset: `galaxy` (band through NDC points `a` and `b`, bright core
toward `core`, `width` in sine latitude, `coreLength` in radians, `dust`),
`nebula` (`at`, angular `radius`, `roll`), `aurora` (`at` = where the front
curtain's hem is nearest the viewer, x may be off screen; `base` = hem altitude
in 100 km; `spacing` between the three curtains; `span` = arc half-angle;
`decay`; `folds`; `wave` = fold frequency, 1 = homepage, higher for the short
arcs a page shows), `heroes` (spike stars `[x, y, flux, colour]`), `amounts`
(`galaxy`, `aurora`, `nebula`, `stars`, `thin` = star density, `base`,
`exposure`, `peak`), `travel`, `still` (time of the reduced-motion frame).

## Motion and cost

- Aurora drift (0.8x the homepage's rate) and star twinkle (0.45x) advance with
  time; scroll and pointer move the camera. Drawn at most `fps` times a second
  from `requestAnimationFrame`; nothing is drawn while the tab is hidden, the
  canvas is off screen (IntersectionObserver), or after `pause()`.
- `prefers-reduced-motion: reduce`: one still frame at the rest pose; redrawn
  only when the size, the zones or the preset change. Scroll and pointer are
  ignored. The media query is watched live.
- Buffer scale: 0.5 / 0.6 / 0.75 of the device pixels (DPR counted up to 2) for
  tiers 0 / 1 / 2, within 0.45 / 1 / 2 megapixels. 1440x900 at DPR 1, tier 2:
  1080x675. A 390x844 phone at DPR 3, tier 1: 468x1013.
- Governor: if the page keeps missing frames while the sky draws (median frame
  gap over 1.5x the best for two seconds running), it draws fewer pixels (x0.8,
  three times), then fewer frames (down to 15 fps). `stats().steps` counts it.
- GPU time, offscreen on this Mac (Apple Silicon, desktop GL compile of the
  same GLSL, additive blending): `research` 1080x675 tier 2, 1.30 ms; `art`
  1.21 ms; 1920x1080 at tier 2 (1440x810 buffer), 1.64 ms. A phone GPU is
  roughly six to eight times slower; that is an estimate, not a measurement.
- Context loss is handled (it recompiles on restore).

## Offscreen preview (no browser)

`tools/export.mjs` imports the module and prints the shader sources and the
uniforms its own `frameUniforms()` computes; `tools/render.py` compiles that
GLSL through CGL (desktop OpenGL 4.1 core via ctypes; only the `#version` line
is swapped), draws it at the module's buffer scale, scales it up bilinearly to
CSS size as a browser would, and writes PNGs to `workspace/home/_dev/skyfield/`
(ignored by git). Needs node, python3, numpy and Pillow; macOS only.

```sh
cd workspace/skyfield/tools
python3 render.py                                   # research at scroll 0, 0.5, 1; 1440x900
python3 render.py --text --stats                    # + a copy with page type; contrast in the column
python3 render.py --presets all --scrolls 0.5 --montage
python3 render.py --w 390 --h 844 --dpr 3 --tier 1 --column 16,374
python3 render.py --boxes "36,0,1404,64"            # extra quiet box (the header)
python3 render.py --override '{"aurora":{"at":[1.4,0.1]}}'   # tune a preset
python3 render.py --time 40                         # GPU ms per frame
python3 render.py --check                           # compile and draw every tier (the tests run this)
```

Desktop GLSL accepts `2` where WebGL needs `2.0`; the tests lint the shader for
int literals outside int code, constant loop bounds and matching varyings.
