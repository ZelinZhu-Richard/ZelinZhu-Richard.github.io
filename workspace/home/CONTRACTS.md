# Home contracts

Three boundaries: the engine facade (app to engine), the window contract (page to the rest of the site) and the release (home to the site build). The names live once, in `contract.mjs`; this file says what they mean. Events the stub does not emit yet are marked *planned*. Their payloads are the intended shape, and the real engine may still refine them.

## 1. Engine facade: `engine/index.js`

The app imports only `engine/index.js`, and only through a dynamic `import()` in `SceneCanvas.client.vue`. Importing the facade needs no packages. three.js is reached only from `load()`, through `engine/stage.js`, and lands in its own chunk, `_home/three.[hash].js`. All randomness comes from `engine/core/rng.js` (`rngFor(seed, key)`, sfc32), never from `Math.random`.

```js
const scene = createHomeScene({ canvas, mode, stones, moons, assetsBase, quality, reducedMotion, still });
```

| Option | Type | Default | Meaning |
|---|---|---|---|
| `canvas` | `HTMLCanvasElement` | required | The one fixed, full-viewport canvas. The app sizes its backing store (device pixel ratio capped at 2). |
| `mode` | `'story' \| 'contact'` | `'story'` | `/` is story, `/contacts/` is contact. |
| `stones` | `{ id, title, subtitle, href }[]` | `[]` | The seven stones in order (`content.stones`). |
| `moons` | `{ [stoneId]: { id, href }[] }` | `{}` | Each section's subpages, drawn as the moons of its planet in a dive (`content.solar.bodies[id].moons`). Keys must be stone ids. |
| `assetsBase` | string ending in `/` | `'/home-assets/'` | Where generated engine assets are fetched from. |
| `quality` | `'auto' \| 'high' \| 'medium' \| 'low'` | `'auto'` | `auto` lets the engine pick and change tiers. |
| `reducedMotion` | boolean | `false` | From `prefers-reduced-motion`. Means no camera flights and no idle motion. |
| `still` | boolean | `false` | Deterministic still frames for screenshots. No time-based animation. |

Unknown modes, qualities, events, stone or body ids throw `TypeError`. After `dispose()` every method is a no-op, and `load()` rejects.

| Method | Meaning |
|---|---|
| `async load(onProgress?)` | Loads the heavy half and draws the first frame. `onProgress(fraction)` gets values from 0 to 1. Emits `ready`. Repeat calls return the same promise. |
| `setProgress(p)` | Story scroll position, 0 to 1 over the whole page (clamped; NaN becomes 0). |
| `setMode(mode)` | `'story'` or `'contact'`, on client navigation between the two pages. |
| `setPointer(x, y)` | Pointer in CSS pixels from the canvas's top-left (the viewport, because the canvas is fixed). |
| `pick(x, y)` | The stone id under that point, or `null`. |
| `focusStone(id \| null)` | Highlights a stone, for keyboard focus on its DOM link. `null` clears it. |
| `async release(id)` | Plays the stone's "open" beat. Resolves when the app may navigate to its `href`. Resolves at once under reduced motion. |
| `orbit(dx, dy)` | A drag step on the solar system (§19), in CSS pixels since the last one. Turns the view round the sun; ignored until the visitor's camera is in (`explore`), in a dive and while the hatch plays. |
| `orbitEnd()` | The drag ended. A flick coasts (inertia); a drag that had stopped does not. |
| `pickBody(x, y)` | `{ id, kind, body }` under that point, or `null`: a `'planet'` before the hatch, a `'creature'` after it (id and body are the stone id), or a `'moon'` in a dive (id is the moon's, body its planet's). |
| `focusBody(id \| null)` | Lights a body as hover does, for keyboard focus on its label. |
| `async dive(id \| null)` | Flies to a body (about 1.2 s), or back to the system with `null`. Resolves when the camera lands, when another dive replaces it, or after 3.2 s at the latest. Lands at once under reduced motion. |
| `zoom(delta)` | The wheel inside a dive (`deltaY` in CSS pixels, positive is out). Returns `true` when it keeps pushing out past the far end: the app takes that as "back to the system". |
| `async hatch({ instant? })` | Plays the hatch once per visit (about 6 s, on the wall clock, so a hidden tab cannot stall it) and resolves at its end, 7.5 s at the latest. `instant` (and reduced motion, and still frames) jumps to the end. Asked for before `load()`, the first frame opens hatched. |
| `setSound(on)` | The engine's own sounds (the hover notes, the release, the crank ticks, the lights) on or off. The ambient music is the app's, not the engine's (section 5). |
| `pause()` / `resume()` | Stop and restart the frame loop (hidden tab, off-screen). |
| `stats()` | `{ version, mode, progress, tier, quality, loaded, paused, disposed, sound, focused, stones, frames, drawCalls, triangles, reducedMotion, still, three, hatched, dive }`. |
| `dispose()` | Frees GPU resources and listeners. Idempotent. |
| `on(event, fn)` | Subscribes and returns an unsubscribe function. |

| Event | Payload | When |
|---|---|---|
| `ready` | `{ mode, tier }` | First frame drawn (stub: at the end of `load()`). |
| `stone:enter` | `{ id }` | *Planned.* Pointer moves onto a stone. |
| `stone:leave` | `{ id }` | *Planned.* Pointer leaves it. |
| `stone:click` | `{ id, href }` | *Planned.* A stone is clicked on the canvas. The app awaits `release(id)` and then navigates. |
| `stones:screen` | `{ id, x, y, radius, visible }[]` | *Planned.* Stone positions on screen in CSS pixels, emitted when they change, so DOM labels and links can follow. |
| `bodies:screen` | `{ id, kind, body, x, y, r, radius, hit, depth, visible }[]` | The solar system's planets (or creatures) and, in a dive, the moons, on screen in CSS pixels, emitted when they change. Visible only while the visitor can act (`explore`), not during the hatch, and in a dive only the dived-to body and its moons. One more entry is the sun (`id` and `kind` `'sun'`, `r` its glow, `radius` its disc, `hit` 0): it is never picked, and the page keeps labels out of its glow. |
| `body:enter` | `{ id, kind, body }` | The pointer moves onto a body or moon. |
| `body:leave` | `{ id, kind, body }` | It leaves it. |
| `dive` | `{ id, phase }` | `phase: 'start'` when a flight to `id` begins (`id: null`: back to the system), `'end'` when it lands. |
| `hatch` | `{ phase }` | `'start'` and `'end'` of the hatch. After `'end'` the creatures are the click targets for the rest of the visit. |
| `beat` | `{ index, id, tone? }` | *Planned.* The story enters chapter `index` (0-based), whose id is `id` (for example `'c05'`). An optional `tone` updates the window contract. |
| `tier` | `{ tier, reason }` | *Planned.* Auto quality changed tier (`high`, `medium` or `low`). |
| `contextlost` | `{}` | *Planned.* The WebGL context was lost. The app sets `data-home-webgl="lost"`. |

## 2. Window contract: `window.__home`

The global exists only once the client app has booted, so it is absent without JavaScript. Set by `app/plugins/home-contract.client.js`. All fields are read-only getters.

```js
window.__home = { version: 1, ready, sound, tone, route, setSound(on) }
```

| Field | Values | Meaning |
|---|---|---|
| `version` | `1` | Bumped only for a breaking change. |
| `ready` | boolean | Becomes `true` once, when the scene has drawn its first frame or the page has settled without one (no WebGL2, or a failed load). Screenshot tools wait for it. |
| `sound` | boolean | All of the page's sound: the hover notes and the ambient music. Starts `false` on every page load. |
| `tone` | `'dark' \| 'light'` | How the frame behind fixed site chrome reads, so overlays (music dock, menus) can choose ink or night. Starts `'dark'`. It changes only through engine `beat` events. |
| `route` | `'story' \| 'contact'` | The current page. |
| `setSound(on)` | function | Turns the page's sound on or off, and forwards it to the engine. The music follows it; it can start only on an AudioContext unlocked in a gesture, so a call outside one waits for the next gesture. |

Events are `CustomEvent`s dispatched on `window`. Each fires only when its value changes.

| Event | `detail` |
|---|---|
| `home:ready` | `{ route }` |
| `home:route` | `{ route }`, after a client navigation finishes |
| `home:tone` | `{ tone }` |
| `home:sound` | `{ sound }` |

Attributes on `<html>`:

| Attribute | Values | Set by |
|---|---|---|
| `data-home` | `story`, `contact` | The prerendered HTML (per-page `useHead`). Updated on client navigation. |
| `data-home-js` | `on` | The client plugin at boot. Absent without JavaScript. |
| `data-home-tone` | `dark`, `light` | The client plugin. Mirrors `tone`. |
| `data-home-sound` | `on`, `off` | The client plugin. Mirrors `sound`. |
| `data-home-webgl` | `on`, `off`, `lost` | `SceneCanvas`, after a WebGL2 probe on a throwaway canvas, and on `contextlost`. |

URL parameters, for screenshots and debugging: `?still` turns on still mode, and `?quality=high|medium|low|auto` sets the quality.

## 3. Content: `#build/site-content.mjs`

`content.mjs` exports `homeContent()`. `modules/site-content.js` runs it in node at build time and writes the JSON as the build template `#build/site-content.mjs`. The app imports only that template, so the client bundle never imports `stones/parts.mjs` or `site/content.mjs`.

```js
{ meta: { home: { title, description }, contact: { title, description } },
  hero: { name, line },
  chapters: [{ id: 'c01', text }, /* … 'c17' */],
  stones: [{ id, title, subtitle, href }],          // PARTS order
  solar: { bodies: { [stoneId]: { planet, creature, creatureZh, moons: [{ id, title, href }] } }, ui: { … } },
  contact: { lines: [string], links: [{ id, label, href }] } }  // email, x, github, linkedin
```

Text is plain. `\n` is a line break, `*words*` is italic, and `\n\n` separates blocks; when a chapter has more than one block, its first block is the heading. `app/utils/text.js` parses this, and no template uses `v-html`.

## 4. Release: `release/`

`npm run release` (alias `npm run home`) regenerates `release/` and its `stamp.json`. `release/` is committed. It may hold only `index.html`, `contacts/index.html`, `_home/**` and `home-assets/**`, never Nuxt's `200.html` or `404.html`. `stamp.json` is `{ sourceHash, files: [{ file, bytes, sha256 }] }`, where `sourceHash` (from `stamp.mjs`) covers `SOURCE_ROOTS` plus `JSON.stringify(homeContent())`. `checkRelease()` throws if the stamp is missing, a file falls outside the allowlist, a file differs from its stamp, or the sources have changed since the stamp was written ("Home release is stale: run npm run home"). `build.mjs` runs that check and copies the files. It never runs Nuxt. `buildHome(output, { index })`, called by `tools/build.mjs` with `siteIndex()`, then adds the site index to both copied pages: the blog's feed link (`<link rel="alternate" type="application/rss+xml">`, as on every other page) and the index's style before `</head>`, and `<nav id="home-index" aria-label="Site index">` (`HOME_INDEX_ID`) just before `</body>`, outside `#__home`. Running it twice changes nothing, and an unlisted page in the index stops the build. Without `index` the copy is byte-identical to `release/`. The nav marks the page it was built for with `aria-current="page"`; after a client navigation between the two pages, the client plugin moves that mark to the new route.

The pages also answer at `/index.html` and `/contacts/index.html`, the addresses GitHub Pages serves the same files at: each page declares that address as a router alias, so the app does not turn it into its "Not found" error.

Both pages carry one plain `<a class="static-switch" href="/static/">Switch to static page</a>` (`STATIC_PAGE_PATH`, `ui.staticPage`), in the prerendered header, so it works without JavaScript or WebGL. It is an ordinary link: `/static/` is a separate page of the site, never a route of this app.

Both pages also carry one plain `<a class="music-chip" href="https://open.spotify.com/playlist/…">Music<span class="visually-hidden">: open playlist in Spotify</span></a>` in the prerendered header, just before the static-page link (`MusicChip.vue`), and after it an empty `<p class="visually-hidden" aria-live="polite">`. Its address is `PLAYLIST_URL` from `workspace/spotify/config.mjs`, the one file that names the playlist: `content.mjs` imports it into `homeContent().spotify` (`playlistId`, `embedUrl`, `playlistUrl`), so a change there makes the release stale. Without JavaScript the chip is an ordinary link; once the app runs it is a `<button>` with no address. The prerendered HTML names Spotify's address nowhere else and holds no iframe; the bundle carries the two addresses as whole strings, only as that content.

## 5. Sound and music

One control, the header's Sound toggle (`aria-pressed`, described as "Ambient music and hover notes"), turns all of the page's sound on and off: the hover notes (the engine's, or the app's own note without WebGL, on the same just D major pentatonic) and the music, a lo-fi beat made in code (`app/music/`). It is off on every page load. The choice is written to `localStorage` (`rz:sound`), but nothing turns sound back on from it. On iOS Safari 16.4 and later, the press also asks for the `playback` audio session (`navigator.audioSession`), so the ringer switch does not silence it; that may pause other apps' audio.

The music is synthesised live with WebAudio, no audio file: a lo-fi beat with electric piano. `app/music/score.js` is the piece as data (pure, tested in `tests/music.test.mjs`): D major at 76 bpm, 4/4, swung sixteenths (60 %), the keys, the bass and the snare a little behind the beat, the hats' off-eighths 10 to 16 ms late.

- Harmony. After two bars of intro (Em9, A9sus4), 8-bar sections run A, A2, B, A2 over and over (101 s): A is Gmaj9 F#m11 Em9 A9sus4 twice, A2 the same with its last two bars Em9-A9sus4 and D6/9 (home), B is Bm11 E9sus4 Gmaj7 A9sus4 Bm11 E9sus4 Gmaj9 A9sus4. The keys play rooted voicings (the root at the bottom, the right hand up to B4), so every chord says itself without the bass and the top voice moves; no two chords share a voicing. No C# sounds anywhere: the hover notes are the D major pentatonic, and their first and most frequent note, D5, would be a minor ninth or a semitone over any C#. The test checks every note of an hour against every hover note.
- Melody. Written hooks in the hover notes' own pentatonic, A4 to F#5: in A a call that rises A-B-D-E and falls back, an answer that peaks on F#5 and lands on D5, the call again ending a step higher, and a close (A2's lands home on D5 over D6/9); B falls from F#5 and answers by rising to it. Every phrase leaves its last beat and a half empty. The call comes back mostly as written; the other phrases take at most one ornament each (a grace note, a sixteenth's push, a turn, another chord tone to end on, or a note left out), and the answer steps through all its variants section by section, so no section's tune comes back within about six minutes. The intro plays the A answer from the first second, muffled.
- Groove. Each section draws its comping, kick and hat cells from the seed, and they repeat in 2-bar pairs: the comping varies in bars 4 and 8, the kick takes a pickup in bar 4, the bass hits with the kick and approaches the next root by a step (never from its own root, never a semitone from the chord), the hats play swung ghost sixteenths, and rim ghost notes sit on the same steps every section. Every second section ends with the drums out for a bar or half a bar; the melody sometimes plays only its answers or rests.
- Tuning. The chords are quarter-comma meantone on the hover notes' D5 (pure major thirds; the hover notes' D and F# exactly, A and B within 5.4 cents, E within 10.8). The melody takes the hover notes' just pitches, except where the chord under it holds the same note: there it takes the chord's pitch.

`app/music/sounds.js` renders the buffers in code (a kick that sweeps from 230 to 55 Hz with a soft felt beater, a dusty snare that leans on its tone, rim, two closed hats and an open one, the keys' hammer, an 8 s vinyl loop of hiss and crackle, a 1 s room impulse), in tasks after the click; the vinyl takes about seventy slices, one task each. `app/music/ambient.js` plays it on the app's AudioContext (`useSound.js`):

- Keys. Each note is an FM pair (a carrier and a cosine modulator at 1:1) whose index falls within 0.45 s from a velocity-set bark to a warm floor of 0.72 (the sustained 2nd harmonic 7 dB under the fundamental) and never passes 1.08, so the fundamental always leads; plus a short tine partial (louder and brighter with velocity) and the hammer. The keys bus goes through a gentle even-harmonic curve (y = x + 0.4 x²), a stereo tremolo at one sway per beat (depth 0.14) and tape wow (two slow LFOs, about 3 cents).
- Bass, pump, master. A round bass with a softened saw's harmonics (so its line reaches a laptop) through a soft saturation; the keys, the bass and the room dip 2.5 dB under each kick; everything goes through a 32 Hz high-pass, a warm low-pass (1.6 kHz through the intro, opening to 5.2 kHz over its last two beats as the beat comes in), the hover dip and a soft clip whose ceiling is -6.3 dBFS, so nothing after it can peak higher.

An offline render (`node scripts/lofi-preview.mjs`, which writes `_dev/music/lofi-preview.wav` and prints its numbers) sits at about -23.5 dBFS RMS on 400 ms windows (loudest about -19), peaks near -8.7 dBFS, and has about 33 % of its power under 120 Hz, 46 % from 120 to 500 Hz, 19 % from 500 Hz to 2 kHz, 1 % from 2 to 6 kHz and 0.1 % above. Through a rough laptop model (24 dB per octave under 200 Hz) the bass keeps 14 % of the power and the kick's loudest 50 ms sits within 4 dB of the keys'; through a phone model (under 600 Hz) the kick and the bass fundamentals are gone and the keys, the snare and the hats carry it. The score never needs more than 11 keys, 2 bass and 4 drum voices at once (budget 12, 2, 4; 16 in all). A hover note ducks the music (`duck()`, from `playHover`) by 2 dB, and a peaking filter by 6 dB more around 800 Hz, within 6 ms, holding 0.3 s and back over 0.5 s, never louder. In the 1/3-octave band of its fundamental, each hover note then stands a median 8.6 (D5) to 14.7 dB (B5) over the music in its first 250 ms, and was never under it in the measured renders; at its weaker octave, D5 is under the music about a fifth of the time, the higher notes less. It fades in over 2 s and out over 1.5 s, stops while the tab is hidden and comes back, at the next bar line, when it is visible, if it was on. Nothing is scheduled closer to now than 40 ms; after a late scheduler tick, a drum hit that would move more than 30 ms and a note that would move more than 100 ms are skipped, so nothing bunches. A press on during a fade out hurries it to zero within 0.2 s and fades in from there. Any run of presses or tab switches stops each voice only where the master or its own envelope is at zero.

The Spotify card and the music never play together: opening the card (or loading its player) turns sound off, and turning sound on unloads the player; either is read out in the polite line. The card is made only when the chip is pressed, and the iframe only when "Load player" is (its note, the Fun card's, says the player is Spotify's own and describes the button): `src` is `EMBED_URL`, `title="Spotify playlist: Richard's favourite songs"`, `width="100%"`, `height` 152 (or 352 with "Show tracks"; only 152 in windows under 34rem tall), `loading="lazy"`, `allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"`, `referrerpolicy="strict-origin-when-cross-origin"`, no border, `color-scheme: light`. Hiding the card (the chip again, Escape, or opening a stone's panel) keeps a loaded player, which plays on while the chip stays in the accent; Close (the card's ×) removes the iframe, which stops it. After "Load player", focus moves to the card, not into the player, so Escape still works; once focus is inside Spotify's frame (a cross-origin page), Escape goes to the player, so the chip and Close are the ways out. On phones the card sits across the bottom, and while it shows the page gets that much room (`--music-card-room` on `<html>`, set by `MusicChip.vue`): bottom padding on the plain story and on Contact, and `scroll-padding-bottom`. The loading count hides while the card shows.
