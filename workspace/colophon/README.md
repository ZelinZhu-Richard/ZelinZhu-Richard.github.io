# Colophon

`/colophon/` says how the site is made, credits what is not Richard's, and lists everything on it.
The command palette's no-JavaScript fallback links to its `#everything` section.

| File | What it is |
| --- | --- |
| `page.mjs` | The copy and the page body, on the instrument look's markup (`site/instrument.mjs`): an opening beside `/scenes/colophon-hero.webp`, then seven chapters. `site/pages.mjs` wraps it in the site frame. |
| `style.css` | Only what `public/portfolio.css` does not already give. Every class starts with `colophon-`. |
| `licenses.txt` | The license texts of the libraries bundled into the homepage, served at `/colophon/licenses.txt`. Written by `node workspace/colophon/licenses.mjs` from `workspace/home/node_modules`; run it again when the homepage's packages change. |
| `build.mjs` | `buildColophon` copies the stylesheet and `licenses.txt`. `finishColophon` counts the built site and writes the four figures into the page. |
| `tests/colophon.test.mjs` | Structure, links, the figures, and the facts listed below. |

## Editing

- The copy lives in `page.mjs`, in the lists at the top (`FIGURES`, `FACES`, `SWATCHES`, `CREDITS`, `LIMITS`) and in `colophonPage()`.
- "Everything here" is not written by hand. It is `siteIndex()` from `workspace/palette/index.mjs`. Add a page there and it gets a row here.
- The four figures are placeholders in the page (`<span data-stat="pages">`). `finishColophon` must run after every other build step, just before `tools/verify.mjs`, or the counts are wrong.

## Every claim stays checkable

This page makes statements of fact about the site. Keep each one tied to something in the repo, and change the sentence when the fact changes. The test fails when one of these stops being true:

| The page says | Checked against |
| --- | --- |
| The site build has no npm dependencies (the zero) | `package.json` |
| The homepage is a Nuxt app built ahead of time and committed, on Nuxt, Vue, Three.js and GSAP | `workspace/home/package.json`, `workspace/home/release/stamp.json` |
| The room is built and baked in Blender from code; the sounds and the ambient music are synthesized, with no audio files | `workspace/home/assets-src/room/`, `workspace/home/engine/audio/player.js`, `workspace/home/app/music/ambient.js`, the files in the release stamp |
| The Spotify player loads only when Load player is pressed, and no Spotify code is in the repository | `workspace/spotify/widget.js` (the iframe is made in the button's click), `workspace/home/app/components/MusicChip.vue` (the iframe is the `v-else` of "Load player"), the Spotify section of `THIRD_PARTY.md` |
| No analytics on the homepage | the files in `workspace/home/release/` |
| The license file names each library at the version the homepage pins, with its full license text | `workspace/home/package.json`, and `workspace/home/node_modules` where it is installed |
| The swatch values | the `html[data-look="instrument"]` block of `public/portfolio.css` (and the framed page wears that look) |
| The font names, and that none is downloaded | the instrument font tokens in `public/portfolio.css`, the `--serif` stack and `.hero-name` rule in `workspace/home/app/assets/css/home.css` |
| The older pages (the GitHub stars lists among them) still use TT Neoris and Iowan Old Style | the first `:root` block of `public/portfolio.css`, the Neoris file in `public/_nuxt/`, and `workspace/github-stars/build.mjs` (no `data-look`) |
| The live sky is a port of the homepage's sky shader; the sharks stay off the section pages | `workspace/skyfield/README.md`, `LOOKS.instrument` in `site/pages.mjs` |
| Ripple and Glass are Canvas UI components by David Haz; Glass is over the publication plate | `workspace/canvasui/vendor/`, `workspace/canvasui/adapter.js`, `THIRD_PARTY.md` |
| A push to main tests, builds and deploys | `.github/workflows/deploy.yml` |
| What the checker fails the build on | the error messages in `tools/verify.mjs`, and the call to it in `tools/build.mjs` |
| Daily asks Supabase for my game, and supabase-js handles my sign-in | `workspace/daily/app/cloud-config.js`, `workspace/daily/app/cloud.js` |
| GitHub Pages logs IP addresses | Gym's privacy note in `workspace/gym/index.html`, which links GitHub's own page |
| MediaPipe, OpenCV.js, supabase-js and the sharks are vendored | the `vendor/` folders |

These are not tested. Check them by hand when the site changes:

- "MiB, mostly MediaPipe and OpenCV for the camera toys". On 2026-11-23 the three camera toys' `vendor/` folders were about 89 of 135 MiB.
- "Of my pages in the list below, only Daily calls an outside server by itself." Search a new feature for `fetch(` and for outside addresses in `src` and `href` before it is added to the index. The Spotify player is the one other host, reached only on a press: the tests check that its iframe is made only in the press (`tests/spotify.test.mjs`, `workspace/home/tests/music-chip.test.mjs`), and `tools/verify.mjs` checks that nothing else can reach Spotify (only the widget imports the config, the widget makes no request of its own, the homepage's bundle writes the address only as its content).
- "The site sets no cookies." No shipped file used the cookie API on 2026-11-23. Spotify's player, once loaded, is Spotify's page and may set its own; the Analytics and Cookies rows say so.
- The Borrowed section follows `THIRD_PARTY.md` and `workspace/ascii-sharks/NOTICE.txt`. Update both together.

The page never names an unlisted page, and the figures leave the unlisted folders out: they count what a visitor can open.

Run the tests with `node --test workspace/colophon/tests/colophon.test.mjs`.
