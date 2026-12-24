# Third-party code and provenance

## Password-locked blog posts

The blog uses [@noble/hashes 2.5.1](https://github.com/paulmillr/noble-hashes/releases/tag/2.5.1)
for Argon2id. The blog's own `package.json` and lockfile pin the npm release. The six unmodified
JavaScript modules in `workspace/blog/noble/` and their [MIT license](workspace/blog/noble/LICENSE)
ship at `/blog/noble/`. The blog build verifies the files against a SHA-256 digest before copying them.

## Commonplace

The library at `/blog/commonplace/` uses [three.js 0.187.0](https://threejs.org/), MIT, © 2010-2026 three.js authors. `workspace/commonplace/vendor/three.js` is a bundle of the parts it uses, made by `workspace/commonplace/vendor.mjs` from the npm release its lockfile pins; the license ships beside it as `THREE-LICENSE.txt`, and the build checks the bundle's SHA-256 digest. The hall itself has no downloaded models or pictures. The entries paraphrase or briefly quote the sources they link to.

## Homepage and Contact page

The homepage (`/`) and the Contact page (`/contacts/`) are Richard’s own Nuxt and Vue project in `workspace/home/`. It is built ahead of time with `npm run home` (in `workspace/home/`), and the output in `workspace/home/release/` is committed. The site build checks the release stamp and copies it; CI never runs Nuxt. The pages bundle these libraries, at the versions pinned in `workspace/home/package.json`:

| Library | Version | License |
| --- | --- | --- |
| [Nuxt](https://nuxt.com/) | 4.7.0 | MIT, © 2016-present Nuxt Team |
| [Vue](https://vuejs.org/) | 3.5.46 | MIT, © 2018-present Yuxi (Evan) You |
| [three.js](https://threejs.org/) | 0.187.0 | MIT, © 2010-2026 three.js authors |
| [GSAP](https://gsap.com/), with ScrollTrigger and SplitText | 3.15.1 | GreenSock’s standard “no charge” license (not an open-source license) |

GSAP ships no license file. Its package and source files say only: “Copyright 2008-2026, GreenSock. All rights reserved. Subject to the terms at https://gsap.com/standard-license”, and its README says GSAP is free, including for commercial use. As read from that page on 2026-11-24 (the page itself is the binding text): GSAP may be used on any website or app, commercial ones included; it may not be used in a no-code visual animation builder that competes with Webflow’s; its proprietary notices must not be removed or altered; no other attribution is asked for; and Webflow may change the terms for later versions.

Nuxt’s client runtime and Vue also bring in small MIT-licensed helpers, among them vue-router and unhead. The minifier drops every library’s license comment from the bundle, so the license texts, and GSAP’s notice, ship separately at `/colophon/licenses.txt` (`workspace/colophon/licenses.txt`, written from `workspace/home/node_modules` by `node workspace/colophon/licenses.mjs`). The Colophon links to it.

Everything else on the two pages is original and made from code in this repository:

- The scene and its choreography: `workspace/home/engine/`.
- The models, textures and shaders. The room is built, painted, lit and baked in Blender by the scripts in `workspace/home/assets-src/room/` (meshes from code, every image painted by `make_textures.py`, no downloaded assets). The instrument’s geometry, the sky and the shaders are generated in `workspace/home/engine/`.
- The sounds, which `workspace/home/engine/audio/` synthesizes in the browser with Web Audio. No audio files ship.
- The words, in `workspace/home/content.mjs`.

The two pages download no fonts: they use the system serif and monospace stacks in `workspace/home/app/assets/css/home.css`.

## Display fonts: an open item

Two display fonts are third-party trial or demo builds. They were kept from an earlier version of the homepage and still ship at their old addresses. Since December 2026 the pages on the night instrument look (every public page `site/pages.mjs` frames, About to 404, and Daily) use the system sans and mono and load neither. `public/portfolio.css` still declares both, but only the pages still on the older look set text in them (a browser fetches a face only for text set in it): the GitHub stars lists, the camera toys (Paper Piano, Gym, Domain Expansion; The Seasons on Paper Piano and Gym) and the unlisted `/choices/`. The share cards (`workspace/og/`) no longer draw text in either; they are set in the macOS system fonts Helvetica Neue and Menlo, rasterised into the images, and no font file of theirs ships.

- `public/_nuxt/TTNeorisTrialRegular.CykOY4gR.ttf`: TT Neoris Trial Regular, © 2023 TypeType, the headings face (`--font-display`). The license note inside the font file says the trial is for evaluation only, not for commercial or personal use, and points to https://typetype.org/licensing/.
- `public/_nuxt/fonnts.com-theseasons-it.CUCq9ttA.otf`: The Seasons Italic by Elena Genova, named “FSP DEMO” in the file, used by a few pages such as Paper Piano and Gym. The file carries no license text.

Neither is licensed for this use as far as this repository shows. Buying licenses or replacing both with faces whose licenses allow web use (or moving the remaining pages onto the instrument look) is still to do.

Flash sets its cards in Instrument Serif (SIL Open Font License 1.1), which ships with its licence in `workspace/flash/assets/`.

## Ocean background

The decorative ocean background uses [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks), pinned to commit `c521e24a787e6d4cc460d4cf2b9815f25e4fe453`. Vendored TypeScript, browser JavaScript, and local adaptations are in `workspace/ascii-sharks/vendor/`; attribution and upstream license status are in `workspace/ascii-sharks/NOTICE.txt`. The site serves this code locally with no runtime dependencies or external requests. Local changes add pause/resume, limit rendering cost, and remove grid lines. The shared build adds this background to every generated HTML page.

## Page illustrations

The large picture beside each inner page's title (`/scenes/<page>-hero.webp`) and the window view in the footer (`/scenes/footer.webp`) are original renders made for this site, in `workspace/scenes/`. Each is an object from the homepage's room, built, lit and rendered headless in Blender by the scripts in `workspace/scenes/tools/` (Research's and the footer's), `tools/set-a/` (About, Projects, Work, Art, Fun) and `tools/set-b/` (Blog, Daily, Skills, Colophon and the 404 page), which import the room's modules read-only. Geometry and shaders are built by script and every texture is painted in code: no downloaded images, models, fonts, HDRIs or textures, and no lettering, logos or marks. `workspace/scenes/README.md` lists what each one shows and how to make them again.

## The zooming picture

The eight scenes of Richard, All the Way Down (`/art/zoom/`, `workspace/zoom/scenes/`, 1536 x 1024 WebP) were generated by Richard with an image-generation model, from his own design and references and the prompts in `workspace/zoom/PROMPTS.md`, and are published as generated (`workspace/zoom/README.md`). Each scene's close-up, an exact crop of it repainted by the same model at three times the resolution, ships as `scene-N-detail.webp`, also as generated. The doors' outlines, the hidden bears' places and the alt text (`scenes.json`), and the viewer that joins the scenes into a loop (`viewer.js`, `geometry.js`, `zoom.css`, `page.mjs`) were made for this site; the viewer uses no third-party code. The local scripts that traced the doors in the scenes and the close-ups (`workspace/zoom/tools/`, which do not ship) were also made for this site and use [NumPy](https://numpy.org/), [Pillow](https://python-pillow.org/) and [SciPy](https://scipy.org/), installed locally. The page loads nothing from another host. The Colophon says the scenes come from an image model, and the piece's own About panel says the same.

## The ten Claudes

The pixel scenes on `/art/` (`workspace/claudes/`) are fan art of the small Claude character by [Anthropic](https://www.anthropic.com/), who did not make or endorse them. The character and the Claude name are Anthropic's. The drawings, the animation and the code were made for this site, with no images, fonts or code from anyone else; the build draws the still pictures from the same code.

## Canvas UI

The instrument pages use two components from [Canvas UI](https://canvasui.dev/) by David Haz, vendored as plain JavaScript in `workspace/canvasui/vendor/` and served at `/canvasui/`:

| Component | Used for | Source |
| --- | --- | --- |
| Ripple (vanilla, WebGL 2) | a ring of aurora light from the press point when one of the page's controls is pressed | https://canvasui.dev/r/ripple-vanilla.json |
| Glass (vanilla, WebGL 2) | a small clear lens that follows a mouse over the publication plate (on the Research page) | https://canvasui.dev/r/glass-vanilla.json |

- Fetched 2026-12-01 UTC with `curl` from the registry (`https://canvasui.dev/r/registry.json`); the shadcn CLI was not used. The registry has no version: the upstream repository, https://github.com/DavidHDev/canvas-ui, was at commit `51a0c077cff39e0588bc124efe53c02007d5fd3c` (package `canvasui` 0.1.0). `workspace/canvasui/vendor/README.md` has the file hashes.
- The registry ships TypeScript. The files here are that source with the type annotations removed by Node's own `module.stripTypeScriptTypes`, and two local changes, both in Ripple: a `tint` for the light on its crests (upstream draws it white), and a `maxPixelRatio` that caps its canvas's density (upstream: 2; the site draws it at 1).
- Licence: MIT + Commons Clause License Condition v1.0, © 2026 David Haz. It grants use, copying, modification and distribution "as part of an application, website, or product", and its restriction reads: “You may use this Software, including for any commercial purpose, so long as you do not sell, sublicense, or redistribute the components themselves - whether alone, in a bundle, or as a ported version.” Here they are part of this website only; they are not offered on their own. The full text is `workspace/canvasui/vendor/LICENSE.md` (it ships at `/canvasui/vendor/LICENSE.md`) and heads each component file, as the licence asks.
- Both run in overlay mode only: a transparent canvas over the page, which never moves or changes the page's HTML. The `workspace/canvasui/adapter.js` wrapper loads them after the page, skips them under reduced motion, without WebGL 2 or when saving data, and removes them on any failure.

The motion system around them (`workspace/motion/motion.js`: reveals, parallax, the orrery's crank, rolling labels, the aurora ring) is written for this site and uses no third-party code. So is the live sky behind the instrument pages (`workspace/skyfield/skyfield.js`, served at `/skyfield/`): a port of the homepage's own sky shader (`workspace/home/engine/sky/`), with no imports. None of these makes a request to another host; `tools/verify.mjs` checks every script and stylesheet an instrument page loads, and every module they import. It has two exceptions. Daily's own app reads `/daily/snapshot.json` and its Supabase project on purpose (below): only `daily/app/backend.js` and `daily/app/cloud.js` may make requests, and only the Supabase origin in `daily/app/cloud-config.js` may be named. The Spotify player (below) may be named only in `spotify/config.mjs` and the homepage's bundle, and is loaded only when a visitor asks for it.

## Spotify

The Fun page's Favourite songs chapter (`/fun/#songs`) and the homepage's music chip (`workspace/home`) show Richard's public playlist in Spotify's own embedded player. That player is a third-party service. It is Spotify's page in an iframe from `open.spotify.com`, under Spotify's terms and privacy policy, and inside its frame it may make its own requests and set its own cookies.

- It is loaded only on a click. Until the visitor presses "Load player", no page asks Spotify for anything: no iframe, no script, no image, no font, no preconnect. Once the app runs, the homepage's "Music" chip is a button with no address, so pressing it does not reach Spotify either. On Fun, "Hide player" removes the iframe; on the homepage, hiding the card keeps the player playing, and its Close button removes it. That the iframe is made only in the press is checked by `tests/spotify.test.mjs` and `workspace/home/tests/music-chip.test.mjs`. `tools/verify.mjs` checks that nothing else can reach Spotify: only `widget.js` may import the config, the widget creates only its iframe and buttons and makes no request of its own, and the homepage's bundle writes the addresses only as its content.
- No Spotify code is in this repository or ships with the site: no SDK, no iFrame API script, no logo or other asset. `workspace/spotify/widget.js` (written for this site) only creates the iframe with the embed address.
- The playlist id and the two addresses (the embed, `https://open.spotify.com/embed/playlist/<id>?utm_source=generator&theme=0`, and the plain playlist link) live in `workspace/spotify/config.mjs`. Only the embed's two parameters are published; a share link's own parameters (`si`, `pt`) are not. `tools/verify.mjs` holds every built file to these exact addresses.
- A plain link, "Open playlist in Spotify", sits under both players. Without JavaScript it is there on Fun, and the homepage's "Music" chip is itself a plain link to the playlist (named "Music: open playlist in Spotify" for screen readers).

## Supabase

Daily and HQ vendor [@supabase/supabase-js](https://github.com/supabase/supabase-js) 2.118.0 (MIT), its unmodified UMD build, in `workspace/daily/vendor/` with `SUPABASE-LICENSE.txt` and a SHA-256 `manifest.json` that `buildDaily` checks. It loads only when a Supabase project is configured.

## History: the earlier homepage

From September to November 2026 the homepage was adapted from a third-party site: a captured front end with its runtime, models, textures, fonts and audio, served from `public/`. It has been replaced by the homepage above, and none of it ships: the site build leaves those files out. They remain on disk and in git history, where the earlier versions of this file record where they came from.

The name on that earlier homepage used Ibarra Real Nova Italic (SIL Open Font License 1.1, no Reserved Font Name; © 2007 The Ibarra Real Nova Project Authors), from google/fonts at commit `89ade4fa7b7663aec69d3202d2eefd928e78c467`, subset by `workspace/hero-name/subset.py`. The current homepage does not use it. Its files and `OFL.txt` remain in `workspace/hero-name/`, with the hero line’s sand animation (`agency.js`), which was written for this site and takes only its idea from Canvas UI’s Particle Scroll component (https://canvasui.dev/).

## Personal content

Richard’s biography, experience, projects, skills, CV PDF, and portrait were retained from commit `27e53264071e9ce9d5b690833f361e5d82e80cda` of this repository. The old React/Vite interface is replaced. `asset-manifest.json` records every retained public file’s size and SHA-256 digest; it is verified on every build.

The Work, About, and Research pages provide a conventional, keyboard-accessible way to read all personal information without running the WebGL scene. No publications were supplied in the previous site, so none are invented here.
