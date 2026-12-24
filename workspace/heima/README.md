# Dark Horses (乾坤未定，你我皆是黑马)

A twelve-second ink landscape. It opens the homepage and has its own page at `/art/heima/`.

| Seconds | What happens |
|---|---|
| 0.3 to 3.5 | A drop of ink turns into one swirl, dark and light together. It parts: the clear rises, the heavy sinks. |
| 2.2 to 4.7 | Three ranges bleed out of the ink and stay slightly wet. The first column is written: 乾坤未定. |
| 4.7 to 7.0 | One black horse (Richard, with his necklace) breaks out of the near range and takes the lead. |
| 5.9 to 8.7 | The ranges run and turn into a herd. Every horse stays behind him. The second column: 你我皆是黑马. |
| 9.0 | The seal. |
| 10.0 to 12.0 | His ink floods the paper and becomes night; the paper dissolves; the light on the necklace crosses it and becomes the spark the homepage opens on. |

The times are `CUES` in `film.js`. The film is a function of time and window size, so any moment can be drawn on its own.

## Files

- `film.js`: the WebGL2 compositor. No dependencies. Tall windows get their own layout (smaller ranges, words above).
- `loop.js`: the clock. A stall delays the film and never skips a part; a slow screen gets fewer pixels.
- `player.js`, `worker.js`: run the loop in a worker, so the homepage building its 3D scene cannot make it stutter, or on
  the page's own thread where a worker cannot draw.
- `intro.js`, `intro.css`, and `INTRO_GATE` in `page.mjs`: the homepage's opening.
- `page.mjs`, `page.js`, `page.css`: the Art page. `still.webp` is the finished painting, cropped to 3:2 so the horse and the words both fit, for no JavaScript, the Art page and the card.
- `assets/`: painted maps, about 0.65 MB. They hold ink density, not colour. `data.js` is written with them.
- `build.mjs`: copies all of it to `dist/art/heima/` and adds the opening to `dist/index.html`.

## When the opening plays

On the first homepage load of a browser session. Not for reduced motion, data saver, a link to a place on the page, the
Back button, or the scene's own switches (`?at`, `?nomotion`, `?webgl`, `?still`). `/?intro=1` always plays it;
`/?intro=0` never does. A click, a key, the wheel or a touch ends it. If nothing is drawn within 5 seconds it goes away.

## Painting it again

Everything in `assets/` comes from the scripts in `paint/` (Python with numpy, scipy, numba and Pillow, plus `cwebp`).
Nothing is downloaded, and every script is seeded.

```bash
cd workspace/heima/paint
mkdir -p ../_dev/maps
python3 horse.py ../_dev/maps    # the gallop: a jointed rig on real footfalls, painted as brush strokes, 12 drawings
python3 hills.py ../_dev/maps    # three ranges: height fields seen from the front, then ridge lines and fibre strokes
python3 words.py ../_dev/maps    # the ten characters in stroke order, and the seal
python3 export.py ../_dev/maps   # the small pieces, and every map to ../assets/
```

`_dev/` is ignored by git.
