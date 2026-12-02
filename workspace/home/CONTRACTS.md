# Home contracts

Three boundaries: the engine facade (app to engine), the window contract (page to the rest of the site) and the release (home to the site build). The names live once, in `contract.mjs`; this file says what they mean. Events the stub does not emit yet are marked *planned*. Their payloads are the intended shape, and the real engine may still refine them.

## 1. Engine facade: `engine/index.js`

The app imports only `engine/index.js`, and only through a dynamic `import()` in `SceneCanvas.client.vue`. Importing the facade needs no packages. three.js is reached only from `load()`, through `engine/stage.js`, and lands in its own chunk, `_home/three.[hash].js`. All randomness comes from `engine/core/rng.js` (`rngFor(seed, key)`, sfc32), never from `Math.random`.

```js
const scene = createHomeScene({ canvas, mode, stones, assetsBase, quality, reducedMotion, still });
```

| Option | Type | Default | Meaning |
|---|---|---|---|
| `canvas` | `HTMLCanvasElement` | required | The one fixed, full-viewport canvas. The app sizes its backing store (device pixel ratio capped at 2). |
| `mode` | `'story' \| 'contact'` | `'story'` | `/` is story, `/contacts/` is contact. |
| `stones` | `{ id, title, subtitle, href }[]` | `[]` | The seven stones in order (`content.stones`). |
| `assetsBase` | string ending in `/` | `'/home-assets/'` | Where generated engine assets are fetched from. |
| `quality` | `'auto' \| 'high' \| 'medium' \| 'low'` | `'auto'` | `auto` lets the engine pick and change tiers. |
| `reducedMotion` | boolean | `false` | From `prefers-reduced-motion`. Means no camera flights and no idle motion. |
| `still` | boolean | `false` | Deterministic still frames for screenshots. No time-based animation. |

Unknown modes, qualities, events or stone ids throw `TypeError`. After `dispose()` every method is a no-op, and `load()` rejects.

| Method | Meaning |
|---|---|
| `async load(onProgress?)` | Loads the heavy half and draws the first frame. `onProgress(fraction)` gets values from 0 to 1. Emits `ready`. Repeat calls return the same promise. |
| `setProgress(p)` | Story scroll position, 0 to 1 over the whole page (clamped; NaN becomes 0). |
| `setMode(mode)` | `'story'` or `'contact'`, on client navigation between the two pages. |
| `setPointer(x, y)` | Pointer in CSS pixels from the canvas's top-left (the viewport, because the canvas is fixed). |
| `pick(x, y)` | The stone id under that point, or `null`. |
| `focusStone(id \| null)` | Highlights a stone, for keyboard focus on its DOM link. `null` clears it. |
| `async release(id)` | Plays the stone's "open" beat. Resolves when the app may navigate to its `href`. Resolves at once under reduced motion. |
| `setSound(on)` | The engine's own sounds (the hover notes, the release, the crank ticks, the lights) on or off. The ambient music is the app's, not the engine's (section 5). |
| `pause()` / `resume()` | Stop and restart the frame loop (hidden tab, off-screen). |
| `stats()` | `{ version, mode, progress, tier, quality, loaded, paused, disposed, sound, focused, stones, frames, drawCalls, triangles, reducedMotion, still, three }`. |
| `dispose()` | Frees GPU resources and listeners. Idempotent. |
| `on(event, fn)` | Subscribes and returns an unsubscribe function. |

| Event | Payload | When |
|---|---|---|
| `ready` | `{ mode, tier }` | First frame drawn (stub: at the end of `load()`). |
| `stone:enter` | `{ id }` | *Planned.* Pointer moves onto a stone. |
| `stone:leave` | `{ id }` | *Planned.* Pointer leaves it. |
| `stone:click` | `{ id, href }` | *Planned.* A stone is clicked on the canvas. The app awaits `release(id)` and then navigates. |
| `stones:screen` | `{ id, x, y, radius, visible }[]` | *Planned.* Stone positions on screen in CSS pixels, emitted when they change, so DOM labels and links can follow. |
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
  contact: { lines: [string], links: [{ id, label, href }] } }  // email, x, github, linkedin
```

Text is plain. `\n` is a line break, `*words*` is italic, and `\n\n` separates blocks; when a chapter has more than one block, its first block is the heading. `app/utils/text.js` parses this, and no template uses `v-html`.

## 4. Release: `release/`

`npm run release` (alias `npm run home`) regenerates `release/` and its `stamp.json`. `release/` is committed. It may hold only `index.html`, `contacts/index.html`, `_home/**` and `home-assets/**`, never Nuxt's `200.html` or `404.html`. `stamp.json` is `{ sourceHash, files: [{ file, bytes, sha256 }] }`, where `sourceHash` (from `stamp.mjs`) covers `SOURCE_ROOTS` plus `JSON.stringify(homeContent())`. `checkRelease()` throws if the stamp is missing, a file falls outside the allowlist, a file differs from its stamp, or the sources have changed since the stamp was written ("Home release is stale: run npm run home"). `build.mjs` runs that check and copies the files. It never runs Nuxt. `buildHome(output, { index })`, called by `tools/build.mjs` with `siteIndex()`, then adds the site index to both copied pages: the blog's feed link (`<link rel="alternate" type="application/rss+xml">`, as on every other page) and the index's style before `</head>`, and `<nav id="home-index" aria-label="Site index">` (`HOME_INDEX_ID`) just before `</body>`, outside `#__home`. Running it twice changes nothing, and an unlisted page in the index stops the build. Without `index` the copy is byte-identical to `release/`. The nav marks the page it was built for with `aria-current="page"`; after a client navigation between the two pages, the client plugin moves that mark to the new route.

The pages also answer at `/index.html` and `/contacts/index.html`, the addresses GitHub Pages serves the same files at: each page declares that address as a router alias, so the app does not turn it into its "Not found" error.

Both pages carry one plain `<a class="static-switch" href="/static/">Switch to static page</a>` (`STATIC_PAGE_PATH`, `ui.staticPage`), in the prerendered header, so it works without JavaScript or WebGL. It is an ordinary link: `/static/` is a separate page of the site, never a route of this app.

Both pages also carry one plain `<a class="music-chip" href="https://open.spotify.com/playlist/…">Music<span class="visually-hidden">: open playlist in Spotify</span></a>` in the prerendered header, just before the static-page link (`MusicChip.vue`), and after it an empty `<p class="visually-hidden" aria-live="polite">`. Its address is `PLAYLIST_URL` from `workspace/spotify/config.mjs`, the one file that names the playlist: `content.mjs` imports it into `homeContent().spotify` (`playlistId`, `embedUrl`, `playlistUrl`), so a change there makes the release stale. Without JavaScript the chip is an ordinary link; once the app runs it is a `<button>` with no address. The prerendered HTML names Spotify's address nowhere else and holds no iframe; the bundle carries the two addresses as whole strings, only as that content.

## 5. Sound and music

One control, the header's Sound toggle (`aria-pressed`, described as "Ambient music and hover notes"), turns all of the page's sound on and off: the hover notes (the engine's, or the app's own note without WebGL, on the same just D major pentatonic) and the ambient music (`app/music/`). It is off on every page load. The choice is written to `localStorage` (`rz:sound`), but nothing turns sound back on from it. On iOS Safari 16.4 and later, the press also asks for the `playback` audio session (`navigator.audioSession`), so the ringer switch does not silence it; that may pause other apps' audio.

The music is synthesised live with WebAudio, no audio file. `app/music/score.js` is the piece as data (pure, tested in `tests/music.test.mjs`): D major, Dmaj9, Bm11, Gmaj9 and A6/9 for 16 s each, with common tones held, a pad (sine and quiet triangle per tone, 3 cents apart, under a fixed 1 kHz low-pass), a quiet sub on each root, and a bell from the D major pentatonic every 3 to 8 s from a seeded walk. It is tuned to the hover notes' D5 in just intonation. At a change, a tone that leaves next to an arriving one (a step, a third or a fourth away) and every sub fade over 2 s, so neighbouring pitches never beat at equal level; other tones fade over 6 s. F#4, in every chord, is struck afresh every three chords: the new copy rises as the old one falls, and every pad and sub oscillator starts on a whole cycle of the song clock, so the two are in phase and the level holds. `app/music/ambient.js` plays it on the app's AudioContext (`useSound.js`), with a 0.45 s feedback delay (0.35) and a reverb whose impulse response is generated in code (about 7 ms, in a task after the click). Its worst-case peak, from the gain structure (every source at its peak, in phase), is about -17 dBFS; an offline render of the schedule peaks near -24.5 dBFS and sits about -37 dBFS RMS on 400 ms windows (loudest about -35), against a hover note's loudest 400 ms of about -30 dBFS. It fades in over 3 s and out over 1.5 s, stops while the tab is hidden and comes back when it is visible, if it was on. Any run of presses or tab switches stops each voice only where the master or its own envelope is at zero.

The Spotify card and the music never play together: opening the card (or loading its player) turns sound off, and turning sound on unloads the player; either is read out in the polite line. The card is made only when the chip is pressed, and the iframe only when "Load player" is (its note, the Fun card's, says the player is Spotify's own and describes the button): `src` is `EMBED_URL`, `title="Spotify playlist: Richard's favourite songs"`, `width="100%"`, `height` 152 (or 352 with "Show tracks"; only 152 in windows under 34rem tall), `loading="lazy"`, `allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"`, `referrerpolicy="strict-origin-when-cross-origin"`, no border, `color-scheme: light`. Hiding the card (the chip again, Escape, or opening a stone's panel) keeps a loaded player, which plays on while the chip stays in the accent; Close (the card's ×) removes the iframe, which stops it. After "Load player", focus moves to the card, not into the player, so Escape still works; once focus is inside Spotify's frame (a cross-origin page), Escape goes to the player, so the chip and Close are the ways out. On phones the card sits across the bottom, and while it shows the page gets that much room (`--music-card-room` on `<html>`, set by `MusicChip.vue`): bottom padding on the plain story and on Contact, and `scroll-padding-bottom`. The loading count hides while the card shows.
