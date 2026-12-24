# Site design: night instrument

The inner pages are the same world as the homepage: the engraved brass instrument in a room at night, then out among the stars. They read like a well-set paper trail on a night sky, not like a dashboard. `public/portfolio.css` defines the system; `site/ornament.mjs` draws its ornaments (the orrery, the sky in the margins, the page scale and the margin notes).

## Status: rolled out (December 2026)

`/research/` was the look test; the owner approved it ("Yes, roll out"). A page wears the look with `<html data-look="instrument">`, which `frame()` in `site/pages.mjs` writes when it is given `look: 'instrument'`, and every public page wears it now (December 2026); no page is waiting. `frame()` builds About, Projects, Research, Art, Fun, the Neon Rain page (`/video/`), Blog and its posts, Skills, Colophon, Work and 404. Daily's two pages (`/daily/`, `/daily/eggs/`) are built by `workspace/daily/build.mjs` from the same chrome (`DAILY_LOOK`). The 22 GitHub stars pages (`/github/stars/` and the Research Stack's 21 folder pages) are built by `workspace/github-stars/` with `instrumentPage()`, the same frame around a body of their own. The camera toys (`/ppiano/`, `/gym/`, `/domainexp/`) and Flash (`/flash/`) were converted the same month, in their own folders, also with `instrumentPage()` (Fun's sky): a compact opening with their hero, then the app on a solid night panel (`.app-panel` in `portfolio.css`, the plate's registration marks at its corners, no reveal hook, as wide as the header from 1100px) with its intro line (`.app-intro`) above it. Each page has the live sky (its section's preset, or the generic `page` sky with a seed of its own), an opening with its hero, the drawn line and the footer scene. The Colophon swatches and the share cards (`npm run og`) are drawn from the instrument tokens. Only the unlisted `/choices/` keeps the older "night and ink" look, exactly as it was (the `:root` tokens and unscoped rules in `portfolio.css`, burnt-orange accent, TT Neoris headings), so those tokens and rules stay for it.

Owner review of `/research/` (November 2026): keep the timeline, the numbered sections, the orrery, the graduated rules and the palette; the italic serif read as too fancy (now one plain sans), and the sides were too plain (now the margins carry the sky, the page scale and drawn notes).

Second review (late November 2026): "it looks so plain", and the step from the homepage's live scene to a still page felt like going "from super fancy to dead plain". The references were d-a-d.gr (one illustrated world behind every section, everything entering on scroll, type that moves with the page) and Canvas UI. Kept: the timeline, the numbered sections, the left rail, the plain sans, aurora as the one accent. Added: the live sky behind the page (`workspace/skyfield`), the motion system below, and two Canvas UI effects.

Third review (December 2026): still too plain next to the homepage. The bar is the subpages of d-a-d.gr, as patterns (none of its art or code): one large page-specific illustration bleeding off the screen beside the title; very large type, with giant numerals anchoring a timeline; lead paragraphs that start pale and fill in word by word as they are read; one drawn line travelling down the page from section to section; a full-bleed illustrated footer with the contact line in it; and generous empty space around each of these. All six are on `/research/` now (Layout, Scenes and Motion below), as options any section page can adopt. Kept: the plain sans, the numbered timeline, the left rail, the palette.

## Tokens (`html[data-look="instrument"]`)

```
                 night (default)   chart paper (+ data-theme="paper")
--sky-top        #0c0b19           -
--sky-bottom     #18153f           -
--paper          #0e0d1f           #f3f1e9     page base
--card           #14132c           #fbfaf6     the publication plate, the menu panel
--inset          #09081a           #eae7dc     code and BibTeX
--ink            #ece9e1           #16142a     text
--muted          #b6b2c8           #48455d     secondary text, ledes
--faint          #938fad           #5d5a72     labels and numerals only
--line           #29264a           #d6d1c2     hairlines, minor ticks
--line-strong    #46426e           #b3ad9c     major ticks, the orrery rings
--accent         #39f0a6           #086b4c     aurora: links, focus, the current section
--violet         #7a4dff           #5a3fd0     quiet secondary: tilted rings, text selection
--amber          #ffb469           #9a5208     the orrery's sun; nothing else

The margins' sky (night only; chart paper does not draw it):
--milkyway       rgb(122 77 255 / .07)        the band's haze, violet
--milkyway-edge  rgb(58 48 168 / .045)        its indigo edge
--milkyway-core  rgb(196 176 255 / .035)      its paler core
--aurora         rgb(64 240 186 / .055)       a ray's low, bright part, cyan-green
--aurora-high    rgb(122 77 255 / .03)        a ray's top
--aurora-glow    rgb(57 220 200 / .02)        the faint glow under the curtain

The live sky:
--sky-ceiling    #1c2249                      the brightest the sky may be under a quiet zone (luminance 0.0186)
--scrim          rgb(12 11 25 / .4)           the header's, the page scale's and the notes' soft field
--scrim-deep     rgb(12 11 25 / .82)          behind the footer's invitation, over its picture

The older look's tokens, mapped (so a page module's stylesheet written for night and ink has no colour of its own):
--paper-2 #14132c   --stage #09081a   --on-stage #ece9e1   --shadow none   --page var(--paper)
--accent-soft rgb(57 240 166 / .12)   --ok var(--accent)   --warn var(--ink)   --danger var(--ink)
```

Contrast is checked by `tests/look.test.mjs` against every background the text can sit on, from the darkest (the inset, `#09081a`) to the lightest (the aurora curtain at its strongest over the bottom of the sky, `#1b2548`): the sky's stops, the surfaces, the top aurora haze, the live sky's ceiling with and without the scrim, and in the margins (where the page scale's labels and the notes' captions sit) the Milky Way, the aurora curtain and the top-right hazes, each at its strongest. `--ink` and `--muted` at least 7:1, `--faint` and `--accent` at least 4.5:1. The margin hazes are set as low as they are because of this: `--muted` is 7.26:1 on the aurora's strongest point and `--faint` 4.83:1. Raise one and the test fails.

**For a page module's stylesheet** (Blog, Skills, Colophon, Work, Daily, Now, and the portrait, the tag bubbles and the Neon Rain player): read only the tokens above (`--ink`, `--muted`, `--faint`, `--line`, `--line-strong`, `--accent`, `--violet` for drawn lines only, `--card`, `--inset`, `--paper`, `--sky-top`, the fonts, `--rule-down` and `--rule-up`, the column's `--column`, `--frame`, `--G`, and the motion timings); the look test fails on a token the look does not set. Put every rule for this look under `html[data-look="instrument"]`, name no font file, and lay no scrim of your own behind a block of `<main>`.

## Colour

- The page is a night sky, not black and not grey: a fixed indigo gradient (`--sky-top` to `--sky-bottom`), a faint aurora haze in the top right, and a sparse static star field. It is one CSS layer (`body::before`), painted once; no images and no script. This is also the fallback for the live sky.
- The live sky (`workspace/skyfield`, a WebGL 2 canvas, `<canvas class="skyfield">` written by `frame()` with the page's preset, which the build checks against the sky's presets) is the homepage's world carried on: stars, the galaxy band and the aurora, turning slowly with the scroll and a little with the pointer. Each section preset has its own stars (About, Projects, Research, Art, Fun, Blog, Daily); a page outside them is on the generic `page` preset with a seed of its own on the canvas (`data-seed`, `pathSeed()` in `site/pages.mjs`: FNV-1a of its address, 1000 to 9999), so Work, Skills, Colophon, the Neon Rain page and 404 each have their own stars, the same every visit. `workspace/motion/motion.js` loads it after the page has loaded, lets it choose its own quality tier, and is its only source of scroll and pointer; it also gives it the quiet zones, boxes in CSS px of the window (`skyBoxes()`): the reading column (`<main>` from below the opening to its end, so the hero illustration beside the title and the footer scene below keep a bright sky and are not dimmed into a box), the page scale, and while they are on screen the header, the opening's words as two boxes (the eyebrow and the title; the lede and the interests, which keep left of the illustration), the footer's invitation (the whole footer on a page without a scene) and the margin notes, at most six. There the sky keeps its brightness under a ceiling. Until its first frame the canvas is transparent and the CSS sky shows; then it fades in over it, and the static margin stars fade out (`html.sky-live`). The text of `<main>` (the opening's words, the readout, the chapters, the next-part link, the closing links) has no scrim of its own: it lies inside the sky's quiet zones, where no pixel is brighter than the sky's ceiling (luminance 0.018; `--sky-ceiling` is a colour at that brightness), and every text token clears its contrast there with nothing laid over it. Round 4 also laid a feathered scrim behind each block; on the live sky each one still read as a faint darker rectangle over the column, so they went. The header, a footer without a scene, the page scale and the margin notes keep a soft field (`--scrim`: radial, or masked on both axes, never a box with an edge), for when the sky has more boxes to keep than its six. Without WebGL 2, without the module, on a shader error, when saving data or on chart paper, the sky is released, the canvas removed and the CSS sky stays. The canvas sits behind everything (`z-index:-1` in the body's stacking context; the hero and the footer scene are at `z-index:0`, above it) and never takes the pointer. `tests/look.test.mjs` checks the text tokens on `--sky-ceiling` with and without the scrim, that no block of the column has a scrim, that every remaining scrim is feathered, and that no selector hides a pseudo-element inside `:is()` (round 3's scrims were written that way and never appeared); `workspace/motion/tests/sky-wiring.test.mjs` runs the page's loader against the real sky module.
- The footer scene's invitation sits over an illustration whose brightest pixel is not known in advance, so its scrim is darker (`--scrim-deep`, `rgb(12 11 25 / .82)`), always on, and only exactly behind the words, feathered over 56 to 72px: `--ink` over it is 9.6:1 even over pure white (the look test checks at least 7:1). The invitation is its own stacking context in every mode (`isolation:isolate`), so the scrim (its `::before` at `z-index:-1`) stays between the picture and the words even when nothing gives the invitation a transform (reduced motion, no script).
- On wide screens (1100px and up) the margins have their own sky (`skySides()` in `site/ornament.mjs`): two fixed inline SVG panels with 220 stars each in three sizes, a few with four-point glints, crowded at the window's edge and thinning towards the text; a Milky Way band (violet to indigo haze, read mostly through its own crowd of some 200 small stars, because its haze is held down by the contrast budget) running diagonally down the left; and an aurora curtain (soft vertical cyan-green rays, violet at their tops) rising on the right. A CSS mask fades each panel to nothing over its inner half, so none of it reaches the text column. Gradients only: no filters, no blur, no images, no canvas, nothing moves. (The live sky replaces them when it runs.)
- One accent, aurora green. It marks what can be acted on or where you are: link underlines, the focus ring, the current section in the menu and on the page scale, the scale's cursor, arrows. It is never a fill, a glow or a gradient on text. (The aurora in the sky is weather, not an accent: a haze at a few percent.)
- Violet only for drawn lines (the tilted rings, the one highlighted line in a margin note, the line down the page) and the text selection. Amber at most once per screen: the sun at the centre of the orrery, which now marks the readout below the fold, so the first screen's one amber is the hero illustration's thin rim light. Nothing in the margins is amber.
- Surfaces are solid. No glassmorphism, no `backdrop-filter`, no neon glow boxes, no gradient text, no blurred shadows, no SVG filters. (Canvas UI's Glass, below, is a small clear lens that passes over the plate under a mouse, an optical instrument, not a frosted panel: no blur, no zoom.)

## Type

One plain voice. The owner found the italic serif too fancy, so the instrument pages set everything in the system grotesque, upright, and let size and weight carry the hierarchy. Nothing is downloaded.

- Headings and UI (`--font-display`): `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`. Semibold (600), tracked slightly tighter as it grows, sentence case. The wordmark, headings, the readout's values (500), paper and project titles, the footer line.
- Reading text (`--font-body`, `--font-ui`): the same system sans (`"SF Pro Text"` where it is installed). 18px (17px on phones), line height 1.6, at most about 65 characters a line (`max-width:34em`).
- Labels and data: the system mono, uppercase and tracked for labels; normal case for dates, BibTeX, numbers and the margin notes' captions.
- Italic only for genuine emphasis (`<em>`) and, where a sentence names one, a publication's title. Never as decoration.
- The instrument pages load no font file: not TT Neoris and not The Seasons (trial builds that must be replaced; the files stay in `public/_nuxt/` for the unlisted `/choices/`), and not Ibarra Real Nova (the homepage's name face, which still ships at `/hero-name/` for the homepage and the Colophon). `portfolio.css` still declares Neoris and The Seasons for `/choices/`, but a face is fetched only when text is set in it, and on this look nothing is: `tests/look.test.mjs` checks that no instrument page preloads a font and that no stylesheet one loads names a trial face.

The scale, as rendered at 360px / 1440px / 1920px wide. `tests/look.test.mjs` resolves it from the CSS at seven widths and keeps each step clearly apart (title ≥ 1.6× section, section ≥ 1.25× entry, entry ≥ 1.15× body, body ≥ 1.35× label).

```
opening title         72 / 216 / 264px   600, tracking -0.058em, line height 0.84 (about 58% of a 1440px window)
chapter numeral       92 / 197 / 261px   300, outlined 1px in --line-strong, no fill (decoration, aria-hidden)
footer invitation     34 / 63 / 79px     600, -0.034em, 1.04
chapter lead          21 / 28 / 30px     400, -0.012em, 1.36, ink, at most 26em
opening lede          20 / 24.4 / 27px   400, -0.006em, 1.42, ink
title (other h1)      56 / 89 / 104px    600, tracking -0.042em, line height 0.98
section heading (h2)  28 / 35 / 40px     600, -0.024em, 1.12
paper title           22 / 28 / 29px     600, -0.018em, 1.2
entry heading (h3)    21 / 23.5 / 24px   600, -0.014em, 1.25
readout value         18 / 20 / 21px     500, -0.012em
body                  17 / 18 / 18px     400, 1.6
UI (menu, links)      15px               400 to 500
label (mono, caps)    11.5 to 12px       tracked 0.12 to 0.14em
caption (mono)        11px               the margin notes, --faint
```

## Ornament: an engraved instrument

- **The graduated scale.** Dividers are hairlines with tick marks: minor ticks every 8px, major every 80px, drawn with CSS gradients (`.tickrule`, and the top of every `.chapter`, the header and the footer). Never a plain heavy border.
- **Dial markings.** Section numerals are small mono readings: the site's seven sections are `01` to `07`, and the sections inside page `03` are `03.1`, `03.2`, and so on, like a paper.
- **The orrery.** One quiet SVG, the mark of the readout row (76 to 128px, left of the four entries; it left the opening so the opening has one subject): a graduated ring, an equator, two rings tilted by 23.4° and an amber sun (`orrery()` in `site/ornament.mjs`). Each section gets its own variant. Hidden from assistive technology. Lines are 1px at any size. The page is its crank (Motion, below): the scroll turns the dial and runs the planet round the ecliptic, the pointer tilts the rings a few degrees. Still SVG, no WebGL.
- **Giant numerals.** Each chapter's number (`01` to `04`, or for an Experience chapter the year its role began where `site/content.mjs` has a real one; UNC PRIMES says "Now", so it stays `01`) set very large behind and left of the pinned heading, outlined 1px in `--line-strong` with no fill, so it is very low contrast. `aria-hidden`, not selectable. From 900px it is pinned with the heading and drifts up to 44px either way against it over the chapter; the rail keeps room at its foot for the glyphs that hang below the numeral's box (.76em and the drift), so the pinned numeral stops inside its chapter and never covers what follows (a quote, the Neon Rain player), and the heading leaves with it. The small mono dial stays for the precise reading.
- **The line down the page** (`frame()`'s `trace`, built by `motion.js`). One thin SVG path, an orbit trace: from the opening's eyebrow (its aurora dash) round into the left gutter, 22px outside the reading column, down past each block, swinging out into the column in each empty gap between chapters (a sideways S, about 30% of the column, alternately smaller), looping round each chapter's dial in a small circle on the gutter's outer side, and at the end turning right into the footer's invitation. 1px muted violet (`--violet` at .62), its head a 2.5px aurora dot. 900px and up only; under reduced motion it is drawn whole at .34 and still; without JavaScript there is none. Built from the page's measured layout (lines and cubic curves only, so its length is known exactly) at load and on every resize.
- **Plates.** A thing that deserves to be looked at closely (a publication) sits on a plate: a solid card with a fine dot grid, like the notebook on the desk, and registration marks at its corners instead of a box. The marks are four elements (`.plate-marks`), so they can slide in and lock.
- **Rules as elements.** The header's, the readout's, each chapter's and the footer's graduated rule is an element (`rule()` in `site/pages.mjs`: a window over the scale), so it can be drawn from left to right with transforms; a ledger row's hairline too. The stones' strip keeps its background rule.
- **The crank.** A graduated hairline across the top of the window (`.crank`), lit in aurora as far as the reader has come, with a small wheel that the scroll turns four times a page. Only while motion runs.
- **The page scale** (left margin, `pageScale()`). A vertical graduated scale for the whole page, held in view as you scroll: numerals 0 to 100, ticks every 8px (longer every 40 and 80), and each section's number (`03.1` to `03.4`, with its name from 1440px, ending in an ellipsis 12px short of the reading column where it is long; the whole name stays the link's text) at the point of the scroll where that section starts. Each mark is a link to its section, in a `<nav aria-label="Page scale">`, keyboard reachable with the usual focus ring. `public/portfolio.js` places the marks, marks the current section (`aria-current="location"`, aurora tick and number) and shows a small aurora cursor that reads the scroll; the cursor runs on a CSS scroll timeline where the browser has one. Without JavaScript the marks sit evenly spaced and there is no cursor.
- **Margin notes** (right margin, `marginNote()` and the note figures). One small engraved figure per section, beside it, with a mono caption in `--faint`, like a lab notebook's margin: a 3×3 filter on an image grid (Experience), estimates against a hidden ground truth (Publication), the projects on a year axis (methods), the tools as orbits (Tools). Numbers in captions come from `site/content.mjs`. Hairlines in `--line-strong` and `--line`, one violet line, ink dots; no text inside the drawing except the year axis, which is HTML. Another page draws its own from the same helpers.
- Everything in the margins is `aria-hidden` (except the page scale's links), ignores the pointer, and is `display:none` under 1100px (the notes under 1280px), so phones and tablets get the single column.
- Nothing else is decorative: no icons, no icon fonts, no images that are not the work itself or a scene from the site's own world (Scenes, below).

## Scenes: one large illustration per page

A section page gets one large illustration from the homepage's world, beside its title, and the footer gets the view from the room's window. They are original renders made for this site (`workspace/scenes/`: `art/` holds the committed WebP files, `tools/` the scripts that made them, `build.mjs` copies them to `/scenes/`). Nothing downloaded.

The asset contract (`SCENES` in `site/instrument.mjs`, re-exported by `site/pages.mjs`; the build and the markup both name these exact files). Every page key K in `HERO_KEYS` (about, projects, work, art, fun, blog, daily, skills, colophon, lost: the 404 page; and for the pages built outside `site/pages.mjs`'s own bodies, camera: the camera on its small tripod, for Gym and Domain Expansion; headphones: on their stand, for Paper Piano; cards: a fanned hand of five blank ruled index cards, one lifted, for Flash; shelf: one bay of the bookshelf with its one warm shelf light, for every GitHub stars page) has its own hero, `heroScene(K)`, `SCENES[K]`, made the same way as Research's (same lighting and grade, transparent, every frame edge fading to nothing, the object bleeding off the right edge and the upper-left third left empty for the title):

```
/scenes/K-hero.webp            1800x1500  the page's object from the owner's room
/scenes/K-hero-sm.webp          900x750   the same, half size, for phones
```

The Neon Rain page reuses Art's, and Daily's Eggs page Daily's. Research's and the footer's:

```
/scenes/research-hero.webp     1800x1500  the brass loupe on a stack of printed image plates (ROOM.md, the desk),
/scenes/research-hero-sm.webp   900x750   three-quarter from above, filling the frame; one cool violet-blue key from the
                                          upper left, a thin warm amber rim; transparent background, every edge fading
                                          to nothing, so it can bleed off the window's right edge
/scenes/footer.webp            2400x900   from the room's window: a far skyline across dark water under a cyan-green
/scenes/footer-sm.webp         1200x450   aurora with a violet core, small warm lights reflected; the top 35% fades to
                                          nothing (the live sky shows through), the bottom is near #0c0b19
```

- Each is a `<picture>` (`scenePicture()`): the small file under 900px whatever the density (`<source media="(max-width: 899px)">`, so a phone never fetches the large one), and from 900px both files in the `<img srcset>` with width descriptors and the drawn width in `sizes` (`HERO_SIZES`, `min(55vw, 108vh - 104px)`; the footer `100vw`), so a 1x laptop gets the small file too; `width` and `height` on both (no layout shift), `alt=""` (decorative: the words beside it say what the page is). The hero is `loading="eager" fetchpriority="high"`; the footer's is lazy. A hero is at most 200 KB (75 KB for phones): `workspace/scenes/build.mjs` checks, and the finish step steps the alpha's quality down before it lets one through.
- Every scene is optional. `public/portfolio.js` marks one whose image failed `.is-missing` and the CSS takes it out; the opening is then its title and words on the sky, the footer band is sky with the invitation in it. Without JavaScript a missing image shows nothing (`alt=""`).
- The hero illustration (`heroArt()`): from 900px, absolutely placed in the opening, `--hero-w` wide (`min(55vw, 108svh - 104px)`), its right edge `--hero-bleed` past the window's (8vw; 15vw for Research, whose plates reach further into the upper left than the other pictures; the page clips at its own edge with `overflow-x:clip` on the root and the body, so there is never a sideways scroll and the pinned headings still stick), its top 11vh down so the title's right part crosses it; faded out over its left 24% so the lede stays on sky. The words are a layer above it: `.opening-text` is `z-index:1` and the picture `z-index:0` (above the sky's canvas at `-1`); the words come first in the markup, so without their own layer the picture, positioned later, would paint over them. The title never sits on the picture's object: its measure (`max-width`) ends 30% into the picture, so a title of two or more words wraps before it gets there ("Richard Zhu" on About, "Neon Rain"), and `tests/look.test.mjs` lays every page's title out in the system sans at every width from 900 to 2560px and eight window heights, with the picture's scroll lag and a mouse's pull both ways, and checks that no glyph is on alpha above 0.1 (`workspace/scenes/hero-maps.json`, made by `tools/hero_maps.py` from the shipped files). Under 900px it comes first, off the right edge; the opening's words start on its foot (`max(-10vw, -64px)` of overlap), where its mask (opaque to 45% of its height, clear from 80%) has faded it almost to nothing, so the eyebrow keeps 4.5:1 and the title 3:1 over any hero, including the picture's scroll lag (the same test, with each cell's brightest lift over the sky's ceiling). Three layers, one job each: the outer one lags the scroll (72px over the first window, 28px under 900px), the middle one follows a mouse up to 10 by 6px, the picture fades in.
- A compact opening (`opening()`'s `modifier: 'opening--compact'`; the GitHub stars pages, where the list below is the point): the same parts, from 900px a band only as tall as its picture needs (not a window), the picture smaller (`--hero-w` `min(40vw, 74svh - 96px)`, 6vw of bleed) and the title smaller (`clamp(80px, 4px + 7.6vw, 156px)`), its measure ending 18% into the picture, inside the picture's faded left edge, rather than 30%. With `opening--folder` as well (a Research Stack folder, whose name is longer): the picture `min(34vw, 62svh - 80px)` and the title `clamp(52px, 12px + 4.4vw, 108px)` at line height .94 (40 to 64px on phones). Under 900px the picture is every page's (a smaller one would lift the eyebrow onto its unfaded part as it lags the scroll) and the title 56 to 72px (`clamp(56px, 15vw, 72px)`), so a long word such as "Expansion" fits a 360px phone. `HERO_SIZES_COMPACT` and `HERO_SIZES_FOLDER` are the `sizes` the pictures declare there. The look test composites these titles over their picture with the rest.
- The footer scene (`frame()`'s `footerScene`): a full-bleed band `max(70vh, 37.5vw)` tall (never shorter than the image at full width), the image anchored to its bottom (28px below it, under the solid night, so its parallax of 24px either way never opens a gap), the invitation in its sky at the reading column's left, set large, over its deep scrim; then the index on solid night (`--sky-top`) at the frame's width. The drawn line ends at the invitation.

## Motion

The instrument pages move the way the homepage does: smoothly, physically, and only to say something (this is arriving, this is where you are, this can be pressed). `workspace/motion/motion.js` runs it, dependency-free; `public/portfolio.css` (the Motion section) holds the states and timings; `tests/look.test.mjs` and `workspace/motion/tests/` check both.

**The page is complete without it.** A line in the head adds `html.motion` before the first paint, only where `prefers-reduced-motion: no-preference`, and takes it away again if `motion.js` has not started within a second (it ships without its comments, about 12 KB gzipped, so on most connections it has). Every start state (hidden, lowered, undrawn) needs that class, a screen (never print) and motion welcome, and lets go once its block is revealed. Without JavaScript, under reduced motion, in print and in forced colours, everything is simply there and nothing moves.

**What moves, and when.**

- Arrival (the opening, in under 900ms, in order): the header's rule draws while the wordmark and the seven sections drop into place; the eyebrow rises and its aurora dash draws; the title rises out of its mask; the lede and the interests rise; the hero illustration comes in from the right (600ms, once its image is decoded, waiting at most 1.2s for it, so it never fades in empty); the line down the page draws itself in from the eyebrow to the reading line. The stones' whole-page fade is off on these pages so there is one arrival. The readout is below the fold now: its rule draws, the orrery assembles (dial, sphere, equator, ecliptic, sun) while its dial turns into place and the planet slides along its orbit, and its four entries come up in turn, as it comes into view.
- Scrolling, once per block, as it comes into view (8% above the bottom of the window): each chapter's rule draws from left to right, its ticks appearing in order; its dial's digits roll like an odometer to `03.1`, `03.2`...; its heading rises out of its mask; its lead rises; entries rise; paragraphs rise line by line; lists (keywords, the ledger, the tools) come in item by item, a ledger row's hairline drawing with it; the publication plate rises, its parts follow and its four registration marks slide in diagonally and lock; a margin figure is plotted from left to right and its caption follows; the footer scene's view rises into its band (900ms) and its invitation appears. Several blocks entering together go in document order. A block the window jumped past (`scrollTo`, an anchor far down, a reload) is shown at once as soon as it lies wholly above the window, and once a scroll settles (160ms without one, on a timer, so it runs even where frames are held back) every block that starts above the window's foot is shown or plays (`afterJump()`): nothing above or in the window is ever left hidden, not even in the strip at its foot that the observer does not count.
- Continuous, with the scroll: the lede and each chapter's lead fill in word by word (below); the line down the page is drawn as far as the reading line, 62% down the window (its `stroke-dashoffset`, eased), its aurora head there, reaching the invitation as the reader reaches the end; each chapter's giant numeral drifts up to 44px either way against its pinned heading; the crank fills and turns; the page scale's cursor glides after the scroll and the current mark's tick lengthens and its number steps out; the orrery's dial turns (0.09° a pixel) and its planet runs round the ecliptic (0.22° a pixel), smaller and dimmer behind the sphere; the title, the hero illustration, the stones' "next" link, the footer scene and the invitation lag their scroll (parallax: the title starts where it is laid out and drifts at most 14px over the first window of scroll, less than its 28px or more to the lede; the hero illustration 72px over the same window (28px under 900px), so it reads as further away; the "next" link, the footer scene and the invitation at most 16, 24 and 12px either way, crossing zero mid-window); the section heading stays in view while its chapter scrolls past, where the rail is a column of its own (900px and up, `position: sticky`).
- Long lists are not revealed. The GitHub stars pages hold 708 and 326 rows, which their own scripts write again as the reader filters them; no row, pile or type in a list carries a `data-reveal`, `data-fill`, parallax or lean, so nothing in a list costs work on scroll, nothing the scripts write waits for a reveal that `motion.js` never saw, and a jump to an anchor never lands on something hidden. Only the blocks around the list (the opening, the shelf's rule and rail, the list's heading and note, the closing links) are revealed.
- Lead paragraphs filling in (`data-fill`: the opening's lede and each chapter's lead). `motion.js` splits the paragraph into words (`aria-hidden`), keeping the original sentence beside them for assistive technology (visually hidden and `user-select:none`, so a copied selection has the words once). Each word goes from `--faint` to `--ink` (`color-mix`, a `--f` from 0 to 1 per word) as its line's middle crosses from 70% to 40% of the window's height, the words of a line one after another, in steps of 0.04. Scrubbed by the scroll, so it runs backwards too; no transition. The words are inline spans with the same spaces, so nothing reflows. The pale start is `--faint`, which meets 4.5:1 everywhere text sits, so a half-filled line is still readable. Under reduced motion, without JavaScript, in print, and once the reader presses Cmd/Ctrl+F (so find in page sees one copy), the sentence is simply ink.
- With a mouse or pen only: the hero illustration follows the pointer up to 10 by 6px, slowly; the orrery's ecliptic and equator tilt a few degrees towards the pointer; cards (the plate, ledger rows, readout entries) lean at most a degree towards it; labels of the plate's link, Cite, the chapter links and Research Stack roll (two stacked copies, the first leaving upwards as the second arrives, the second hidden from assistive technology; keyboard focus rolls them too); underlines sweep out to the right and back in from the left (the footer index and Research Stack draw theirs in); a small aurora ring finds interactive things under the pointer (not over the plate, where the lens is).
- Canvas UI (`workspace/canvasui/`): a press on one of the page's controls sends a ring of aurora light out from the press point (Ripple); a small clear lens follows a mouse over the publication plate (Glass). Overlay canvases only (pointer-events none, hidden from assistive technology), loaded after the page; the HTML underneath is never moved or changed.

**How long, and how.** Transform and opacity only (and the orrery's SVG transforms), plus two things the scroll scrubs: the line's `stroke-dashoffset` and the filling words' colour. One easing for things arriving, a quick start that settles slowly (`--m-ease`, `cubic-bezier(.16,1,.3,1)`); a small overshoot for the plate's marks locking (`--m-ease-lock`); an even in-out for labels rolling (`--m-ease-roll`); a steady plotter pace for the figures (`--m-ease-plot`).

```
a block rising        520ms, 18px            a rule drawing         600ms
a line of text        560ms, 50ms apart (at most 4 staggered)
a list item           440ms, 45ms apart (at most 8 staggered)
the plate's marks     560ms, 60ms apart, after 160ms
a margin figure       900ms, caption after 600ms
a dial's digit        620ms, 60ms apart
the hero illustration 600ms, 32px from the right, after its image (at most 1.2s)
the footer scene      900ms, 28px; the invitation after 240ms
the line drawing in   eased towards the reading line (rate 8 a second, about 0.4s to settle)
blocks entering together   80ms apart (at most 320ms); on arrival 45ms apart (at most 240ms)
hover: label roll 420ms, underline sweep 640ms, a card leaning back 520ms
```

**What never moves.** Text while it is being read: a reveal still running when its block reaches the middle of the window ends there and then, a block met above the middle (a reload half way down, a jump to an anchor) appears at once, and nothing reveals twice. Body text never has parallax, never tilts on its own and never reflows (lines are split only while they rise, then put back). Nothing flashes, pulses, loops or moves by itself while the reader is still: every movement answers the scroll, the pointer, a press or the arrival, and the loop stops when it has settled. The one exception is the sky, which is weather: its aurora drifts and its stars twinkle slowly, as on the homepage (slower than there), at most 30 frames a second, and not at all in a hidden tab, under reduced motion (one still frame) or on a software renderer. Because it starts by itself and lasts, the visitor can stop it (WCAG 2.2.2): `motion.js` puts a "Pause the sky" button (`aria-pressed`) at the end of the footer's last line once the sky runs and drifts (from 1280px in the window's corner instead, above "Switch to static page": The corner, below), and on About, where the tag bubbles also float by themselves, it pauses both ("Pause the sky and bubbles"). Pressed, the sky is held where it is (`hold()`, workspace/skyfield: no drift, but it still redraws when its quiet zones move), `html.motion-held` and a `motion-held` event stop the bubbles, and the choice is kept for the next page (`localStorage`). When the page's own motion is off because the script came after the head's guard, the sky is held too and follows neither the scroll nor the pointer. The bubbles run only while a field is on screen and the tab is shown. No colour changes beyond the existing hover colours; no new accents.

**Cost.** For `/research/`: `motion.js` (about 41 KB as shipped, 12 KB gzipped; `workspace/motion/build.mjs` takes out its comment lines) loads as a module in the head, deferred; after the page has loaded, when the browser is idle, the live sky's module (about 41 KB, 15 KB gzipped) and the Canvas UI adapter and Ripple's module (about 25 KB, 9 KB gzipped) follow, and Glass (about 23 KB, 8 KB gzipped) only when the plate comes near, for a mouse. Ripple makes its canvas and WebGL context only on the first press, draws it at 1 buffer px per CSS px (the ring is soft) and lets both go four seconds after the last press, so an idle page holds one WebGL context, the sky's. The ASCII sharks' engine is not even fetched on these pages (their `data-ambient-background="off"`), and the stones' arrival check is inline in the head. Nothing the look runs comes from another host (`tools/verify.mjs` checks every instrument page and everything it runs). There are two exceptions, each for one feature. The first is Daily's own app, whose feature talks to a server on purpose: `daily/app/backend.js` reads `/daily/snapshot.json` and `daily/app/cloud.js` reads the owner's Supabase project, so those two files may make requests, and the Supabase origin in `daily/app/cloud-config.js` is the one other host any of it may name. The second is the Spotify player on Fun: `spotify/config.mjs` may hold the player's two addresses, and the player reaches Spotify only when the visitor presses "Load player" (Spotify, below). The apps and the GitHub stars pages load their own parts from this site (a JSON snapshot beside the page, a worker, a model, sound samples): a request whose address is written out as this site's (a path from the root, or `new URL('./x', import.meta.url)`) is allowed, and the workers and scripts started that way are checked in turn; Paper Piano's `audio.js` fetches the samples its catalog lists (only this site's paths), and the vendored MediaPipe bundles and OpenCV load the wasm and model files their callers name. The motion system has one `requestAnimationFrame` loop and the one scroll listener, which also feeds the sky; the sky runs its own capped loop, and `public/portfolio.js` keeps its own for the page scale. Layout is read once (at load, on resize, when the page's height changes) and cached: the words' lines, the line's path and its samples (so the head is placed without asking the path), the chapters' boxes; the sky is sent its zones as numbers, so it never measures the page (only its own canvas, on resize). Per frame the loop writes only a few words' `--f` (those whose value changed), the line's dash offset and head, and transforms. CSS scroll and view timelines run the crank, the parallax and the numerals' drift (each chapter's own named view timeline, `--chapter`) where the browser has them. The hero image is about the only new weight: one WebP fetched at high priority (the small one under 900px), the footer's lazily.

## Spotify: the player on Fun, loaded only when asked

Fun's fifth chapter, Favourite songs (`05.5`, after Flash and before the closing links; the readout keeps its four ways
in, the page scale marks all five), holds Richard's playlist on Spotify. Its lead is one plain line in his voice ("A
playlist I keep coming back to."). The parts are in `workspace/spotify/` (its README): `config.mjs` (the playlist id
and the player's two addresses, the one place the site names them; the homepage's music chip in `workspace/home` reads
the same three), `card.mjs` (the markup, written at build time), `widget.js` (served at `/spotify/widget.js` with the
config beside it) and `widget.css`.

- The card (`spotifyCard()`): in the app panels' style, solid night (`--paper`), a hairline (`--line`), square
  corners, the plate's registration marks at its corners, at most 640px wide. A short note in `--muted` says the
  player is Spotify's own and loads from Spotify only when asked. Then "Load player", an inverted control like the app
  pages' primary buttons (ink with night text, square, 44px tall, aurora border on hover), and under the card the
  plain link "Open playlist in Spotify ↗" with "(opens in a new tab)" (`.chapter-more`).
- Nothing reveals it. The card and the link carry no `data-reveal`, and the chapter's body has none, so nothing can
  hold the button hidden. Only the chapter's own rule, heading and lead move.
- Without JavaScript the button is not shown: it ships with the `hidden` attribute (as the copy buttons do), which
  `widget.js` lifts, and a `<noscript>` line points to the link. The link works without JavaScript.
- On a press, `widget.js` puts Spotify's player (an iframe) in the card where the button was, 352px tall (152px for
  the compact bar, `data-spotify="compact"`), the card's full width, with no border and `color-scheme: light` (so a
  frame that declares no scheme stays transparent at its rounded corners), and moves focus to it (its title,
  "Spotify playlist: Richard's favourite songs", says what it is). "Hide player", a ruled button, takes the iframe out
  again, which stops it, and gives focus back to "Load player". The iframe's attributes are fixed: `loading="lazy"`,
  `allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"`,
  `referrerpolicy="strict-origin-when-cross-origin"`, and the config's embed address
  (`?utm_source=generator&theme=0`, never a share link's `si` or `pt`).
- Before the press the page asks Spotify for nothing: no iframe, no script, no image, no preconnect. The widget makes
  no request of its own, sets no cookie and stores nothing. Once loaded, the player is Spotify's page, under Spotify's
  terms.
- The one-host exception (`tools/verify.mjs`, "Spotify"). That the iframe is made only on the press is checked by
  the tests (`tests/spotify.test.mjs`, `workspace/home/tests/music-chip.test.mjs`); verify holds the shape around it.
  `spotify/config.mjs` and the homepage's bundle (`_home/`) are the only files that may write the player's two
  addresses (the bundle only as its content's `embedUrl` and `playlistUrl`), only `widget.js` may import the config,
  and the widget creates only its iframe and buttons and makes no request of its own. Nothing may name any other
  Spotify address, except a link a visitor follows. Built HTML, read with its character references decoded, names
  Spotify only in a plain `<a href="https://open.spotify.com/...">` (or `www.spotify.com`) with no query. An iframe,
  a `<link>` (preconnect, preload), a script or an image from Spotify in any built page or feed fails. So does
  Spotify in a stylesheet, a data file or another text file (an SVG, a manifest), a share link's `si` or `pt`, and
  code outside the widget and the homepage's bundle (an inline script included) that makes an iframe. A page that
  loads the widget has a placeholder, and the other way round. If a page with the player has a
  Content-Security-Policy, its frames may come from `https://open.spotify.com` (or a path of it the embed is under)
  and nowhere else; a page without the player may not allow frames from Spotify or from any host. (No page with the
  player has a policy today. Gym and HQ have one; neither has the player.)
- On paper the card is left out. The link prints with its address.

## The corner: the way to the static page

The site also has a plain version of itself, `/static/` (`workspace/static/README.md`): the name, three short
paragraphs, the sections and the contact links, over a painting. Every page on the look links to it, always, from a
corner of the window: "Switch to static page" (`STATIC_SWITCH` in `site/pages.mjs`; `.site-corner` in `portfolio.css`).

- It is a real `<a href="/static/">` in the HTML, so it works without JavaScript. `frame()` writes it in the header,
  after the seven sections and before the header's rule, never in the menu. That puts it early in the keyboard's
  order, and Daily's pages take it with the header they copy. Where a page hides its header (Paper Piano's performance
  view), it goes too. An element in fullscreen (Domain Expansion's) shows nothing outside itself. It does not print.
- It is fixed in the plain style of the header's buttons: the sans at 13px (12.5px from 1245px), `--muted` (ink on hover), a
  hairline in `--line-strong` and solid night (`--paper`). No glow, no pill, no shadow. It sits under the crank, the
  Canvas UI rings, the tablet menu and Flash's toast (`z-index` 9), and above the page's own layers.
- Under 1245px it is the link alone, in the window's bottom right, a 44px target. On Flash's phone layout it stands
  above the editor's footer, which is held at the window's foot; from 801px Flash puts it in the bottom left, over the
  empty foot of the card's dark stage, because the editor's footer (with Export at its right end) sits at the bottom
  right of the station.
- From 1245px, where the label fits on one line, it sits in the left margin's foot, in the column of the page scale and
  below it, no wider than the margin and the gutter less 34px. That keeps it clear of the drawn line, 22px outside the
  column. The scale's foot is 96px above the window's at any scroll (112px for a finger), so the corner never covers
  it. From 1280px `motion.js` moves the visitor's pause into the same corner, above the link (`CORNER_GROUP`). The two
  are one group under one hairline, with a hairline between them. Below 1280px the margin has no room for both, so the
  pause stays at the end of the footer's last line. On the other app pages (Gym, Paper Piano, Domain Expansion) the
  app's panel runs into both margins and its main action ("Start camera") is at its left, so there the corner takes
  the window's bottom right. Its rows are 32px tall for a mouse and 44px for a finger (`pointer: coarse`).
- The footer keeps room at its foot (88px; 124px from 1245px, 136px for a finger; 154px on Flash's phone layout), so
  its last line is never under the corner once the page is scrolled to its end. The page keeps the same band at the
  window's foot for focus (`scroll-padding-bottom`), so a link or control the keyboard reaches is scrolled clear of the
  corner. While the page scrolls, the column's text passes under the corner on phones and tablets, as it would under
  any fixed control.
- It is never on an unlisted page (`/choices/`, `/duke/`, `/hq/`, `/repolarisdm/`) or on `/static/` itself.
  `tools/verify.mjs` and `tests/static.test.mjs` check every built page for exactly one.

## Beat Backprop: a figure, as in a paper

`/backprop/` (`workspace/backprop/`) is off the look: white, black ink and one blue, set like a figure in a paper. It is one
loop, and the arrows are part of the content: input, network, loss, down to the slopes, and back up into the network. The
serif carries the sentence for what is happening now, the monospace everything else, and quantities are in italic serif, all
from fonts the reader already has. A solid box is the world; a dashed box with crop marks is a part of the loop, and turns
blue at its step. Blue is above zero (or going up) and backpropagation's line; black is below zero (or going down) and yours.
Dashes run along the network's lines only during the forward and backward steps, in the direction the numbers go. Autoplay
steps through the loop until the reader touches anything; it does not start, and the dashes stand still, for reduced motion.

## The ink film: the homepage's opening, and a page off the look

`/art/heima/` ("Dark Horses", `workspace/heima/`) is a twelve-second Chinese ink landscape on the saying 乾坤未定，你我皆是黑马. It
plays over the homepage on the first load of a browser session, and lives on Art, where it ends on a painting that keeps
running. It is paper and ink, so it is off the instrument look: the page keeps the look's bar and tokens (`page.css`), and
the opening ends in the homepage's own night (`#100f15`). The seal is the only red, and the light on the leader's
necklace the only violet. How it is painted, timed and skipped is in `workspace/heima/README.md`.

- **It never stands in the way.** A click, a key, the wheel or a touch ends the opening; Skip is the first thing the
  keyboard reaches. It does not play for reduced motion, data saver, a link into the page, or the Back button.
- **Reduced motion on Art.** The painting holds still until Play is pressed.

## The zooming picture: one page off the look

`/art/zoom/` ("Richard, All the Way Down", `workspace/zoom/`) is a full-window picture that zooms in for ever: eight
scenes in a loop, each seen through a door painted into the one before it (a goggle lens, a dragon's pearl, a laptop
screen, a globe, a phone, a small screen, a wall display, a snow globe), the eighth opening back into the first. The
scenes were generated with an image model from Richard's design and references; the doors, the bears and the alt text
are in `workspace/zoom/scenes.json` (that folder's `README.md`). The page is not on the instrument look: the picture is
its own sky, so it has no live sky, no motion system, no sharks, no drawn line and no footer. It keeps the look's
tokens and voice in its own stylesheet (`zoom.css`; `tests/zoom.test.mjs` compares the tokens with `portfolio.css`).

- **Chrome.** A bar across the top, solid night (the 84 percent veil, so its 13px labels keep 4.5:1 over the brightest
  scene) fading out below; it lets the pointer through to the picture wherever it has no link. In it: "Richard Zhu"
  home, "Back to Art", "About this piece" (a `<details>`: the title, one line, how to drive it, a switch for the
  single-key shortcuts, the eight scenes in words, and the credit "Scenes generated with an image model from my own
  design and references; assembled and animated by hand in code.") and, at the right, "Switch to static page" in the
  corner links' plain style (13px sans, `--muted`, a `--line-strong` hairline on `--paper`). The bear counter sits
  under it at the right, in the same hairline box and the mono, with Reset once a bear is found (then Undo for six
  seconds). At the foot: the place stamps at the left (eight square slots, dashed until visited; a visited one shows
  its place in a thin outline, 芬兰 to 交易大厅, and its English name on hover) and the controls in the middle (Pause or
  Play, "Back out" or "Dive in", a Speed group of − / Slow, Normal, Fast / +, Fullscreen where the browser has it;
  Previous and Next scene under reduced motion), one row of plain buttons under one hairline. With a fine pointer the
  controls dim to .72 after three seconds without it moving (still readable, since they still work) and come back with
  it, on hover, and whenever anything in them has focus; on a touch screen they never dim. The title and its line sit
  over the picture's upper left on a patch of night that is solid under the text and feathered outside it. No glow,
  no pill, no shadow; aurora only for focus, an open About and the bear rings.
- **The zoom.** `geometry.js` (pure, tested): scene i+1's frame maps onto B_i, the smallest 3:2 box around scene i's
  door; the camera zooms at a constant rate towards the fixed point of that map and lands exactly on scene i+1's frame.
  The drift is paced by zoom, not by scene: about 14 seconds per 4x (one loop is about two minutes), so a small door
  takes longer than a big one. Over the last doubling before each hand-over the door's opening widens to the whole of
  B_i with a soft edge (five nested openings, the widest faintest), so the outer scene has left the window, and the
  crop already sits where the next scene wants it, when the next scene takes over: no jump at any hand-over. The
  window is filled "cover"; on a tall phone the crop slides sideways to keep the door the zoom is heading for in view.
  The visitor can look round what the crop cuts off (a sideways drag, the left and right arrows, Shift with up and
  down): the pan is in window pixels, which the crop's limits treat alike either side of a hand-over, so it never
  breaks one, and it eases back to the centred crop by e for each doubling of the zoom.
- **Drawing.** One canvas, scaled by the device pixel ratio up to 2, smoothing "high". The scene the zoom is in fills
  the window; the next is drawn clipped to its door; then the next inside that, until a door is under 2px (at most eight
  deep, which on a 4K screen is never reached). While a door widens, its nested openings with the same widening are
  drawn once (`softLayers()`), and through each faint one the next scene and the scenes inside it are painted once per
  pixel (a level is left out under the door the next one fills), so a deeper door never shows as a faint dark patch.
  The traced
  outline in `scenes.json` lies 1 to 2px inside the painted dark opening, so the clip widens it by 0.9px (`GROW`):
  it then reaches the rim without crossing it, and no ring of the door's dark paint shows round the next scene.
  Each scene has a close-up (`detail` in `scenes.json`: an exact crop round its door, repainted three times as
  sharp). It is drawn over its rectangle only, edges faded over 24px, only while its scene is the outermost one, and
  fades in early in the zoom into that scene, from 10 to 42 percent more magnification than at the hand-over (its
  tone differs a little, so a sudden swap would show). Its painted opening is a few pixels off the scene's, so each
  door has two outlines and each picture is drawn with its own (`workspace/zoom/README.md`); while the close-up fades,
  the next scene is drawn through the scene's outline, the close-up at the fade's opacity outside its own, and the
  next scene again at that opacity through the close-up's, so neither picture shows a ring of dark paint or has its rim
  covered. The fade is over before the opening widens. A close-up that loads late waits for its scene's next turn.
- **Loading.** The first scene and the next are fetched first; then two ahead of the zoom, the one behind, and the rest;
  each scene's close-up straight after the scene. A scene that has not loaded is never drawn: its painted door stays
  dark, and the zoom waits just before that door's opening would widen (a long step, from a slow frame in a fast trip, stops at the first such door
  on its way), with "Loading" in small mono capitals at the foot. A waiting zoom can still be turned back. A picture
  that fails is tried again after 1.5, 3 and 6 seconds; after the fourth failure the foot says "Could not load the
  next scene" with Try again, and it tries again by itself when the browser comes back online.
- **Driving it.** Scroll or a trackpad moves the zoom at once (down is in) and pushes the drift that way for a moment
  before it eases back; a drag up or down does the same, a drag sideways looks round, a pinch zooms. A ctrl-wheel off
  the picture is left to the browser, so the page itself can still be enlarged. Space or K pauses, the up and down
  arrows and + and − nudge, Home goes back to scene 1, 1 to 8 travel to a scene (a trip lands exactly on the scene's
  start). The single-character keys act only while the picture (it takes focus) or the page has the focus, and About
  can turn them off. A click that is not a drag and not on a bear pauses or plays. The tab hidden, it stops.
  `/art/zoom/#3` starts at scene 3, and the address follows the scenes (`replaceState`). The canvas's label names the
  scene on screen at once; a jump the visitor asked for is said in a polite status line.
- **The bears.** One hidden polar bear per scene (where a scene has more than one painted, as Finland's two cubs and the
  bear behind, any of them counts: `bear.also`). While its scene is the outermost one, its circle is in the window
  and at least 20px in radius (and the widening opening has not reached it), a click or tap on it, or Enter on an
  invisible button over it ("Polar bear in Finland", first in the tab order after the bar; its ring two-tone, night
  inside the accent, and visible only on focus; the drift holds while it has focus, and the focus moves to Pause if
  the bear leaves the window), finds it: a ring pulses once and the counter reads "Bears 3 / 8"; all eight, "All 8
  bears found" with a small waving bear drawn in one line. On a phone or an ultrawide screen most bears sit in what
  the crop cuts off: looking round reaches every one of them (`tests/zoom.test.mjs` checks each window shape). Found
  bears are kept in local storage (Reset clears them, Undo brings them back); stamps for the visit in session
  storage. Every storage access may fail and is guarded.
- **Reduced motion.** Nothing drifts until Play is pressed. The piece shows its first (or linked) scene still;
  Previous and Next scene, and 1 to 8, cross-fade between scenes instead of zooming; a stray click does not start it.
  No pulse, no wave, no fades of the chrome.
- **Without JavaScript.** The bar, the title and its line, About (a `<details>` works without script), and the eight
  scenes one under the other with their alt text and names (`<noscript>`, so a visitor with JavaScript never fetches
  them twice). The live view is switched on only where modules run; if the viewer fails to load or stops on an error,
  the same gallery is put in from the `<noscript>` (the head's one inline script, and the viewer itself).
- **Light on purpose.** One HTML file, `zoom.css`, `viewer.js` and `geometry.js`, the scenes (about 5.6 MB for all
  eight and their eight close-ups, fetched as the zoom needs them) and nothing from another host. `tools/build.mjs` writes
  it after the sharks' pass; `tools/verify.mjs` holds it to all of this and to exactly one "Switch to static page".
  The Art page's first chapter shows scene 1 and links to it; the palette, the sitemap and its share card list it.

## Layout

- Left-aligned on a 12-column feel: a 4-column label rail (giant numeral, dial, heading) and an 8-column body that opens with the chapter's lead. Under 900px the rail sits above the body.
- From 1100px the page sits in a frame. The header and footer span it; inside, a centred text column (at most 1240px) with a margin on each side: `--m` wide (88px at 1100, 150 at 1280, 170 at 1440, 225 at 1920, at most 320), `--G` from the text, `--g` from the window's edge. Past a 1240px column the margins stop growing at 320px and the sky takes the rest, so a very wide window is a wide sky with the page in it, not a strip beside empty space. (Round 3 set narrow-screen defaults for `--column` and `--G` after these and so overrode them at every width: the column was 1240px and the margins too narrow for the page scale. They are scoped under 1100px now, and the look test resolves the wide values.)
- The opening (`opening()`): from 900px a window tall less the header (`max(560px, 100svh - 96px)`), so the first screen is the title, the lede, the interests at its foot and the illustration, with clear sky around them, and the readout waits below the fold. The title fills about 58% of a 1440px window; the lede keeps to 25em and to 64% of the column, left of the illustration.
- Reading measure about 65 characters. Body text 18px (17px on phones), line height 1.6.
- Room: a quarter of a window between chapters from 900px (`clamp(160px, 25vh, 280px)`; 225px in a 900px-tall window), 120px on tablets and 88px on phones, so the phone page does not become endless; 22vh before the next-part link and before the footer scene. Tight inside a group.
- Works from 360px to 2560px wide with no horizontal scroll (the root and the body clip at their edge, `overflow-x:clip`, which is what lets the illustrations bleed off it); long titles and BibTeX wrap.

## Markup contract (for every page on the look)

The parts are in `site/instrument.mjs`, a leaf module (it imports only `site/ornament.mjs`, which imports nothing), so a page module that `site/pages.mjs` imports can import them too, even at its own top level, without an import cycle. `site/pages.mjs` re-exports them. All are pure and escape what they are told is plain text.

- `opening({ id, eyebrow, crumbs, title, lede, after, art, modifier })` writes `<section class="opening opening--art">` with `.opening-text` (`.eyebrow[data-trace="start"]`, the `h1` with `data-parallax-top="14"`, `.lede[data-fill]`, then `after`) and, given `art` (one of `SCENES`), `heroArt()`: `.hero-art[data-scene][data-parallax-top="72"] > .hero-art-in[data-reveal="art"] > picture`. eyebrow, title, lede and after are markup; the lede fills in only when it is plain text. `modifier` adds classes (Blog's posts: `opening--post`; the compact opening: `opening--compact`, and `opening--folder` with it, which also set the picture's `sizes`). `crumbs` (`[{ href, label, attrs }]`, plain text, the last one this page) puts a trail in the eyebrow's place (`crumbTrail()`): `nav.eyebrow.eyebrow--crumbs[aria-label="Breadcrumb"][data-trace="start"] > ol`, the same mono label and dash, the pages above as quiet links, this one in ink with `aria-current="page"`.
- `chapter(dial, id, title, body, { lead, kicker, numeral, note, className, after, attrs })` writes `section.chapter[data-trace="stop"]` with its rule, `.chapter-rail` holding `.chapter-numeral[aria-hidden][data-drift="44"]` and the `h2` (with its `.dial[data-count]`), and `.chapter-body` opening with `p.chapter-kicker` (a mono label) and `p.chapter-lead[data-fill]` (plain text only) when they are given. `dial` is the precise reading: `"03.2"` on a section's page (its number, then the chapter's), `"01"` on a page outside the seven sections. The numeral defaults to the dial's last part. `after` is markup placed after the body as the section's own children (About's Experience list, which the tag bubbles need as `.experience > ol`; the Neon Rain player, which spans the column), `className` extra classes, `attrs` extra attributes as markup (Now's month, `data-now-month hidden`). (`chapter(n, ...)` from `site/pages.mjs` with a number is Research's `03.n`.)
- `readout(entries, { variant })`: `nav.readout` with its rule, the orrery (`variant`: the section's index) and `ol[data-reveal="items"]` of `{ id, dial, name, value, note }`, each linking to its chapter; three or four entries (`--n` sets the columns when it is not four). Only where a page has three or four natural ways in.
- `pageScale(sections)` (`site/ornament.mjs`): the left margin's scale, `[{ id, n, name }]`, one mark per chapter, first in `<main>`. Pages with two or more chapters.
- `shot(image)`: a screenshot on a plate (`figure.shot` with `.plate-marks`). `artifact({ label, code })`: a real code excerpt on the inset (`figure.artifact`, its `pre` scrolling in its own box, a named region the keyboard can reach, `tabindex="0"`; on phones its lines wrap). `link(href, label, name)`: `→` or `↗` and "(opens in a new tab)". `rule(side)`, `escape`, `two`, `word`, `series`, `yearOf`.
- `SCENES`, `heroScene(key)`, `HERO_KEYS`, `HERO_SIZES` (and `HERO_SIZES_COMPACT`, `HERO_SIZES_FOLDER`), `scenePicture()`, `heroArt(scene, sizes)`, `TRACE_SVG`: the scenes (Scenes, above). `opening()`'s `modifier` `opening--research` moves Research's picture further off the edge.
- `instrumentPage(path, title, description, body, options)` (`site/pages.mjs`): a whole page on the look for a module that writes its own pages (the GitHub stars lists, the four apps): `frame()` with `instrument(options.skyPreset ?? 'page')`, around `body`, the markup of `<main>`. Its options are `frame()`'s: `stylesheet` and `script` (a path or a list; scripts load as modules), `bodyClass`, `bodyAttrs` (markup), `head` (markup) and `image`. A module that imports it must not be imported by `site/pages.mjs`.
- `frame(..., { look: 'instrument', skyPreset, trace: true, footerScene: SCENES.footer })` in `site/pages.mjs` (every page passes `instrument(preset)`): `trace` adds `TRACE_SVG` (`svg.trace > path.trace-path[pathLength="1000"] + circle.trace-head`) right after the crank; `footerScene` makes the footer `footer.site-footer.site-footer--scene > .footer-scene[data-reveal="scene"] > (.footer-scene-art[data-scene][data-parallax="24"] > picture) + p.footer-call[data-trace="end"]`, then `.footer-base > .footer-frame[data-reveal="footer"]` with the rule, the index and the last line. Both throw on a page without the instrument look. A `page` sky gets the page's own seed.
- A new scene is an entry in `SCENES` with `src`, `sm`, `width`, `height`, `smWidth`, `smHeight`, its files in `workspace/scenes/art/` and its line in `SCENE_ASSETS` (`workspace/scenes/build.mjs`).

Shared classes `portfolio.css` styles on this look, for any page's body: `.chapter-more` (a row of links in the sans, `→`), `.related` (a page's closing links: `<aside class="related" data-reveal="rise"><p>More</p>…links…</aside>`, the graduated rule above), `.spec` (label and value rows; `.spec--tools` and `.spec--facts` ruled), `.keywords` and `.tags` (labels on ticks), `.ledger` and `.index-list` (rows that are links: `<ul class="index-list" data-reveal="items"><li><a href><span class="index-name">…</span> <span class="index-hint">…</span> <span class="index-go" aria-hidden="true">→</span></a></li></ul>`), `.shot` and `.artifact` (a picture and a code excerpt), `.chapter-kicker`, `.chapter-coda`, `.interests`, `.actions` (older markup's buttons, shown as links). Each block in `<main>` should carry a `data-reveal` hook (`rise`, `lines` for a plain paragraph, `items` for a list); `motion.js` gives `.related`, `.keywords` and `.stone-next` one when a module does not.

The pages (December 2026): About (`01 / 07`: Me, with the portrait on a plate and the two quotes after it; Experience, whose rows are the tag bubbles' list and whose sound switch is pinned under the heading; Tools I use; More about me), Projects (`02`: one chapter per longer project, kicker the context, lead the one-liner, then what it does, its pipeline, its facts and links), Research (`03`), Art (`04`: Neon Rain; the living portrait), Fun (`05`: the three camera toys and Flash, then Favourite songs, the Spotify card), the Neon Rain page (01 The film, 02 How it was made, 03 The hard part, 04 Credits, its copy read from `workspace/video/page.mjs` word for word) and 404 (the address asked for under the lede; 01 Where things are). Every lead is the site's own copy: a project's one-liner, the About page's first paragraph, a sentence assembled from `site/content.mjs` (the roles still running, the tool groups), never a new claim. Blog, Skills, Colophon, Work and Daily are their modules' (`workspace/<name>/page.mjs`). The GitHub stars pages are `workspace/github-stars/page.mjs`'s: a compact opening with the shelf (the Research Stack's pages with their trail in the eyebrow's place), then the shelf, a graduated rule over a rail (the type index, or the folder tree) held in view beside the list on wide screens, and the list itself, every row in the markup in plain ledger rows (that folder's `DESIGN.md`).

## Do

- Say what the thing is, plainly. Name the stack.
- Put the hierarchy on the page: a short readout of the sections just below the opening, each linking down.
- Give every external link `↗` and "(opens in a new tab)"; internal links `→`.
- Keep focus visible (2px aurora ring, 3px offset) and motion short; nothing moves under `prefers-reduced-motion: reduce` (the page scale's cursor then just follows the scroll position, set by script). The Motion section below has the rules.
- Make it read without JavaScript and in print (ink on white, external addresses printed after their links: in running text, on the plate and in the chapters' link rows, `.chapter-more`, which print as text).

## Do not

- No sci-fi dashboard: no panels of fake readings, no glowing borders, no scanlines.
- No emoji, no gradient text, no pill buttons, no centred paragraphs.
- No invented facts: numbers, dates, co-authors and venues come from `site/content.mjs` only.
- No ASCII sharks on an instrument page: `frame()` sets `data-ambient-background="off"`, the shark runtime's own opt-out, so the canvas the build adds (and `tools/verify.mjs` requires) stays empty and hidden.

## Copy

- Say what the thing is and what it does, in plain words. Name the stack where it is known.
- No marketing lines ("crafting experiences", "reality becomes pixels", "made real", "unlock").
- Short sentences. First person where it is Richard talking.
- Be honest about limits ("tracking is experimental", "not measured on real devices").
- Research is machine learning, statistics and AI evaluation. The UNC PRIMES work is deep learning on brain imaging data: machine learning on images, not neuroscience.

## Camera and game stages

A camera feed or game canvas may sit on a dark stage (`--stage`) because video reads better there. Everything around it stays on the page colour. Overlays on the stage use solid fills with a 1px border, not translucent blur.

## Legacy: night and ink (/choices/ only)

The `:root` tokens below still drive the one page without `data-look`, the unlisted `/choices/`, kept exactly as it was. Every public page is on the instrument look now. The Colophon swatches and the share cards are drawn from the instrument tokens (their tests compare the values with that block). The ASCII sharks' files (`/ascii-sharks/background.css` and `background.js`) are still added to every page by the build, because `tools/verify.mjs` requires them on every page; the instrument look turns the engine off (`data-ambient-background="off"`) and hides its canvas, so on the public pages they do nothing.

```
--paper #100f15  --paper-2 #1a1920  --card #16151c  --ink #ece9e1  --muted #a8a398  --faint #8a867e
--line #2d2b34   --accent #e8743b   --stage #08070b  --font-display Neoris (TT Neoris trial)
```

Known exception on the instrument look: the tag bubbles on About (`workspace/tag-bubbles/`) use gradients and round shapes on purpose. They are a toy, not a surface; Research's keywords stay a plain list.
