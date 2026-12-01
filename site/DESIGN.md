# Site design: night instrument

The inner pages are the same world as the homepage: the engraved brass instrument in a room at night, then out among the stars. They read like a well-set paper trail on a night sky, not like a dashboard. `public/portfolio.css` defines the system; `site/ornament.mjs` draws its ornaments (the orrery, the sky in the margins, the page scale and the margin notes).

## Status: one page first

The system is opt-in while it is judged. A page wears it with `<html data-look="instrument">`, which `frame()` in `site/pages.mjs` writes when it is given `look: 'instrument'`. Today that is `/research/` only. Every other page still wears the older "night and ink" look (the `:root` tokens and unscoped rules in `portfolio.css`, burnt-orange accent, TT Neoris headings) until it is moved over. When every page is moved, the `instrument` tokens become `:root`, the Colophon swatches and the share cards (`npm run og`) are redrawn, and the legacy rules go.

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
```

Contrast is checked by `tests/look.test.mjs` against every background the text can sit on, from the darkest (the inset, `#09081a`) to the lightest (the aurora curtain at its strongest over the bottom of the sky, `#1b2548`): the sky's stops, the surfaces, the top aurora haze, and in the margins (where the page scale's labels and the notes' captions sit) the Milky Way, the aurora curtain and the top-right hazes, each at its strongest. `--ink` and `--muted` at least 7:1, `--faint` and `--accent` at least 4.5:1. The margin hazes are set as low as they are because of this: `--muted` is 7.26:1 on the aurora's strongest point and `--faint` 4.83:1. Raise one and the test fails.

## Colour

- The page is a night sky, not black and not grey: a fixed indigo gradient (`--sky-top` to `--sky-bottom`), a faint aurora haze in the top right, and a sparse static star field. It is one CSS layer (`body::before`), painted once; no images and no script. This is also the fallback for the live sky.
- The live sky (`workspace/skyfield`, a WebGL 2 canvas, `<canvas class="skyfield">` written by `frame()` with the page's preset, which the build checks against the sky's presets) is the homepage's world carried on: stars, the galaxy band and the aurora, turning slowly with the scroll and a little with the pointer. Each section preset has its own stars; the generic `page` preset keeps the homepage's. `workspace/motion/motion.js` loads it after the page has loaded, lets it choose its own quality tier, and is its only source of scroll and pointer; it also gives it the quiet zones, boxes in CSS px of the window (`skyBoxes()`): the reading column (`<main>` from below the opening to its end, so the hero illustration beside the title and the footer scene below keep a bright sky and are not dimmed into a box), the page scale, and while they are on screen the header, the opening's words as two boxes (the eyebrow and the title; the lede and the interests, which keep left of the illustration), the footer's invitation (the whole footer on a page without a scene) and the margin notes, at most six. There the sky keeps its brightness under a ceiling. Until its first frame the canvas is transparent and the CSS sky shows; then it fades in over it. While it runs (`html.sky-live`), a night scrim (`--scrim`) lies behind each block of text (the opening's words, the readout, each chapter, the next-part link, the header, the footer, the page scale and the notes) and the static margin stars fade out. Every scrim is a soft field, never a box with an edge: the blocks' and the page scale's are masked to fade out over 28 to 64px beyond every side, the header's, the footer's and the notes' are radial. Between chapters there is no scrim: the gaps are open sky (dimmed by the column's quiet zone). Without WebGL 2, without the module, on a shader error, when saving data or on chart paper, the sky is released, the canvas removed and the CSS sky stays. The canvas sits behind everything (`z-index:-1` in the body's stacking context) and never takes the pointer. `tests/look.test.mjs` checks the text tokens over the scrim over `--sky-ceiling` (brighter than the sky's own ceiling), that every scrim is feathered, and that no selector hides a pseudo-element inside `:is()` (round 3's scrims were written that way and never appeared); `workspace/motion/tests/sky-wiring.test.mjs` runs the page's loader against the real sky module.
- The footer scene's invitation sits over an illustration whose brightest pixel is not known in advance, so its scrim is darker (`--scrim-deep`, `rgb(12 11 25 / .82)`), always on, and only exactly behind the words, feathered over 56 to 72px: `--ink` over it is 9.6:1 even over pure white (the look test checks at least 7:1).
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
- The instrument pages load no font file: not TT Neoris (a trial build that must be replaced) and not Ibarra Real Nova (the homepage's name face, which still ships at `/hero-name/` for the homepage and the Colophon). Pages still on the old look keep TT Neoris until they move.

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
- **Giant numerals.** Each chapter's number (`01` to `04`, or for an Experience chapter the year its role began where `site/content.mjs` has a real one; UNC PRIMES says "Now", so it stays `01`) set very large behind and left of the pinned heading, outlined 1px in `--line-strong` with no fill, so it is very low contrast. `aria-hidden`, not selectable. From 900px it is pinned with the heading and drifts up to 44px either way against it over the chapter. The small mono dial stays for the precise reading.
- **The line down the page** (`frame()`'s `trace`, built by `motion.js`). One thin SVG path, an orbit trace: from the opening's eyebrow (its aurora dash) round into the left gutter, 22px outside the reading column, down past each block, swinging out into the column in each empty gap between chapters (a sideways S, about 30% of the column, alternately smaller), looping round each chapter's dial in a small circle on the gutter's outer side, and at the end turning right into the footer's invitation. 1px muted violet (`--violet` at .62), its head a 2.5px aurora dot. 900px and up only; under reduced motion it is drawn whole at .34 and still; without JavaScript there is none. Built from the page's measured layout (lines and cubic curves only, so its length is known exactly) at load and on every resize.
- **Plates.** A thing that deserves to be looked at closely (a publication) sits on a plate: a solid card with a fine dot grid, like the notebook on the desk, and registration marks at its corners instead of a box. The marks are four elements (`.plate-marks`), so they can slide in and lock.
- **Rules as elements.** The header's, the readout's, each chapter's and the footer's graduated rule is an element (`rule()` in `site/pages.mjs`: a window over the scale), so it can be drawn from left to right with transforms; a ledger row's hairline too. The stones' strip keeps its background rule.
- **The crank.** A graduated hairline across the top of the window (`.crank`), lit in aurora as far as the reader has come, with a small wheel that the scroll turns four times a page. Only while motion runs.
- **The page scale** (left margin, `pageScale()`). A vertical graduated scale for the whole page, held in view as you scroll: numerals 0 to 100, ticks every 8px (longer every 40 and 80), and each section's number (`03.1` to `03.4`, with its name from 1440px) at the point of the scroll where that section starts. Each mark is a link to its section, in a `<nav aria-label="Page scale">`, keyboard reachable with the usual focus ring. `public/portfolio.js` places the marks, marks the current section (`aria-current="location"`, aurora tick and number) and shows a small aurora cursor that reads the scroll; the cursor runs on a CSS scroll timeline where the browser has one. Without JavaScript the marks sit evenly spaced and there is no cursor.
- **Margin notes** (right margin, `marginNote()` and the note figures). One small engraved figure per section, beside it, with a mono caption in `--faint`, like a lab notebook's margin: a 3×3 filter on an image grid (Experience), estimates against a hidden ground truth (Publication), the projects on a year axis (methods), the tools as orbits (Tools). Numbers in captions come from `site/content.mjs`. Hairlines in `--line-strong` and `--line`, one violet line, ink dots; no text inside the drawing except the year axis, which is HTML. Another page draws its own from the same helpers.
- Everything in the margins is `aria-hidden` (except the page scale's links), ignores the pointer, and is `display:none` under 1100px (the notes under 1280px), so phones and tablets get the single column.
- Nothing else is decorative: no icons, no icon fonts, no images that are not the work itself or a scene from the site's own world (Scenes, below).

## Scenes: one large illustration per page

A section page gets one large illustration from the homepage's world, beside its title, and the footer gets the view from the room's window. They are original renders made for this site (`workspace/scenes/`: `art/` holds the committed WebP files, `tools/` the scripts that made them, `build.mjs` copies them to `/scenes/`). Nothing downloaded.

The asset contract (`SCENES` in `site/pages.mjs`; the build and the markup both name these exact files):

```
/scenes/research-hero.webp     1800x1500  the brass loupe on a stack of printed image plates (ROOM.md, the desk),
/scenes/research-hero-sm.webp   900x750   three-quarter from above, filling the frame; one cool violet-blue key from the
                                          upper left, a thin warm amber rim; transparent background, every edge fading
                                          to nothing, so it can bleed off the window's right edge
/scenes/footer.webp            2400x900   from the room's window: a far skyline across dark water under a cyan-green
/scenes/footer-sm.webp         1200x450   aurora with a violet core, small warm lights reflected; the top 35% fades to
                                          nothing (the live sky shows through), the bottom is near #0c0b19
```

- Each is a `<picture>` (`scenePicture()`): the small file under 900px (`<source media="(max-width: 899px)">`), `width` and `height` on both (no layout shift), `alt=""` (decorative: the words beside it say what the page is). The hero is `loading="eager" fetchpriority="high"`; the footer's is lazy.
- Every scene is optional. `public/portfolio.js` marks one whose image failed `.is-missing` and the CSS takes it out; the opening is then its title and words on the sky, the footer band is sky with the invitation in it. Without JavaScript a missing image shows nothing (`alt=""`).
- The hero illustration (`heroArt()`): from 900px, absolutely placed in the opening, `min(55vw, 108svh - 104px)` wide, its right edge 6vw past the window's (the page clips at its own edge with `overflow-x:clip` on the root and the body, so there is never a sideways scroll and the pinned headings still stick), its top 11vh down so the title's right half crosses it; faded out over its left 24% so the lede stays on sky; behind everything (`z-index:-1`). Under 900px it comes first, off the right edge, and the title rises over its faded foot. Three layers, one job each: the outer one lags the scroll (72px over the first window, 28px under 900px), the middle one follows a mouse up to 10 by 6px, the picture fades in.
- The footer scene (`frame()`'s `footerScene`): a full-bleed band `max(70vh, 37.5vw)` tall (never shorter than the image at full width), the image anchored to its bottom (28px below it, under the solid night, so its parallax of 24px either way never opens a gap), the invitation in its sky at the reading column's left, set large, over its deep scrim; then the index on solid night (`--sky-top`) at the frame's width. The drawn line ends at the invitation.

## Motion

The instrument pages move the way the homepage does: smoothly, physically, and only to say something (this is arriving, this is where you are, this can be pressed). `workspace/motion/motion.js` runs it, dependency-free; `public/portfolio.css` (the Motion section) holds the states and timings; `tests/look.test.mjs` and `workspace/motion/tests/` check both.

**The page is complete without it.** A line in the head adds `html.motion` before the first paint, only where `prefers-reduced-motion: no-preference`, and takes it away again if `motion.js` has not started within two seconds. Every start state (hidden, lowered, undrawn) needs that class, a screen (never print) and motion welcome, and lets go once its block is revealed. Without JavaScript, under reduced motion, in print and in forced colours, everything is simply there and nothing moves.

**What moves, and when.**

- Arrival (the opening, in under 900ms, in order): the header's rule draws while the wordmark and the seven sections drop into place; the eyebrow rises and its aurora dash draws; the title rises out of its mask; the lede and the interests rise; the hero illustration comes in from the right (600ms, once its image is decoded, waiting at most 1.2s for it, so it never fades in empty); the line down the page draws itself in from the eyebrow to the reading line. The stones' whole-page fade is off on these pages so there is one arrival. The readout is below the fold now: its rule draws, the orrery assembles (dial, sphere, equator, ecliptic, sun) while its dial turns into place and the planet slides along its orbit, and its four entries come up in turn, as it comes into view.
- Scrolling, once per block, as it comes into view (8% above the bottom of the window): each chapter's rule draws from left to right, its ticks appearing in order; its dial's digits roll like an odometer to `03.1`, `03.2`...; its heading rises out of its mask; its lead rises; entries rise; paragraphs rise line by line; lists (keywords, the ledger, the tools) come in item by item, a ledger row's hairline drawing with it; the publication plate rises, its parts follow and its four registration marks slide in diagonally and lock; a margin figure is plotted from left to right and its caption follows; the footer scene's view rises into its band (900ms) and its invitation appears. Several blocks entering together go in document order. A block the window jumped past (`scrollTo`, an anchor far down, a reload) is shown at once as soon as it lies wholly above the window, so nothing above the reader is ever left hidden.
- Continuous, with the scroll: the lede and each chapter's lead fill in word by word (below); the line down the page is drawn as far as the reading line, 62% down the window (its `stroke-dashoffset`, eased), its aurora head there, reaching the invitation as the reader reaches the end; each chapter's giant numeral drifts up to 44px either way against its pinned heading; the crank fills and turns; the page scale's cursor glides after the scroll and the current mark's tick lengthens and its number steps out; the orrery's dial turns (0.09° a pixel) and its planet runs round the ecliptic (0.22° a pixel), smaller and dimmer behind the sphere; the title, the hero illustration, the stones' "next" link, the footer scene and the invitation lag their scroll (parallax: the title starts where it is laid out and drifts at most 14px over the first window of scroll, less than its 28px or more to the lede; the hero illustration 72px over the same window (28px under 900px), so it reads as further away; the "next" link, the footer scene and the invitation at most 16, 24 and 12px either way, crossing zero mid-window); the section heading stays in view while its chapter scrolls past, where the rail is a column of its own (900px and up, `position: sticky`).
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

**What never moves.** Text while it is being read: a reveal still running when its block reaches the middle of the window ends there and then, a block met above the middle (a reload half way down, a jump to an anchor) appears at once, and nothing reveals twice. Body text never has parallax, never tilts on its own and never reflows (lines are split only while they rise, then put back). Nothing flashes, pulses, loops or moves by itself while the reader is still: every movement answers the scroll, the pointer, a press or the arrival, and the loop stops when it has settled. The one exception is the sky, which is weather: its aurora drifts and its stars twinkle slowly, as on the homepage (slower than there), at most 30 frames a second, and not at all in a hidden tab, under reduced motion (one still frame) or on a software renderer. No colour changes beyond the existing hover colours; no new accents.

**Cost.** For `/research/`: `motion.js` (about 54 KB, 18 KB gzipped, much of it comments) loads as a module in the head, deferred; after the page has loaded, when the browser is idle, the live sky's module (about 41 KB, 15 KB gzipped) and the Canvas UI adapter and Ripple (about 25 KB, 9 KB gzipped) follow, and Glass (about 23 KB, 8 KB gzipped) only when the plate comes near, for a mouse. Nothing comes from another host (`tools/verify.mjs` checks every instrument page and everything it runs). The motion system has one `requestAnimationFrame` loop and the one scroll listener, which also feeds the sky; the sky runs its own capped loop, and `public/portfolio.js` keeps its own for the page scale. Layout is read once (at load, on resize, when the page's height changes) and cached: the words' lines, the line's path and its samples (so the head is placed without asking the path), the chapters' boxes; the sky is sent its zones as numbers, so it never measures the page (only its own canvas, on resize). Per frame the loop writes only a few words' `--f` (those whose value changed), the line's dash offset and head, and transforms. CSS scroll and view timelines run the crank, the parallax and the numerals' drift (each chapter's own named view timeline, `--chapter`) where the browser has them. The hero image is about the only new weight: one WebP fetched at high priority (the small one under 900px), the footer's lazily.

## Layout

- Left-aligned on a 12-column feel: a 4-column label rail (giant numeral, dial, heading) and an 8-column body that opens with the chapter's lead. Under 900px the rail sits above the body.
- From 1100px the page sits in a frame. The header and footer span it; inside, a centred text column (at most 1240px) with a margin on each side: `--m` wide (88px at 1100, 150 at 1280, 170 at 1440, 225 at 1920, at most 320), `--G` from the text, `--g` from the window's edge. Past a 1240px column the margins stop growing at 320px and the sky takes the rest, so a very wide window is a wide sky with the page in it, not a strip beside empty space. (Round 3 set narrow-screen defaults for `--column` and `--G` after these and so overrode them at every width: the column was 1240px and the margins too narrow for the page scale. They are scoped under 1100px now, and the look test resolves the wide values.)
- The opening (`opening()`): from 900px a window tall less the header (`max(560px, 100svh - 96px)`), so the first screen is the title, the lede, the interests at its foot and the illustration, with clear sky around them, and the readout waits below the fold. The title fills about 58% of a 1440px window; the lede keeps to 25em and to 64% of the column, left of the illustration.
- Reading measure about 65 characters. Body text 18px (17px on phones), line height 1.6.
- Room: a quarter of a window between chapters from 900px (`clamp(160px, 25vh, 280px)`; 225px in a 900px-tall window), 120px on tablets and 88px on phones, so the phone page does not become endless; 22vh before the next-part link and before the footer scene. Tight inside a group.
- Works from 360px to 2560px wide with no horizontal scroll (the root and the body clip at their edge, `overflow-x:clip`, which is what lets the illustrations bleed off it); long titles and BibTeX wrap.

## Markup contract (for the other section pages)

A section page on the instrument look adopts the round-4 layout with these, all in `site/pages.mjs`:

- `opening({ id, eyebrow, title, lede, after, art })` writes `<section class="opening opening--art">` with `.opening-text` (`.eyebrow[data-trace="start"]`, the `h1` with `data-parallax-top="14"`, `.lede[data-fill]`, then `after`) and, given `art` (one of `SCENES`), `heroArt()`: `.hero-art[data-scene][data-parallax-top="72"] > .hero-art-in[data-reveal="art"] > picture`.
- `chapter(n, id, title, body, { note, lead, numeral })` writes `section.chapter[data-trace="stop"]` with its rule, `.chapter-rail` holding `.chapter-numeral[aria-hidden][data-drift="44"]` and the `h2` (with its `.dial`), and `.chapter-body` opening with `p.chapter-lead[data-fill]` when there is a lead (plain text only).
- `frame(..., { look: 'instrument', trace: true, footerScene: SCENES.x })`: `trace` adds `TRACE_SVG` (`svg.trace > path.trace-path[pathLength="1000"] + circle.trace-head`) right after the crank; `footerScene` makes the footer `footer.site-footer.site-footer--scene > .footer-scene[data-reveal="scene"] > (.footer-scene-art[data-scene][data-parallax="24"] > picture) + p.footer-call[data-trace="end"]`, then `.footer-base > .footer-frame[data-reveal="footer"]` with the rule, the index and the last line. Both throw on a page without the instrument look.
- A new scene is an entry in `SCENES` with `src`, `sm`, `width`, `height`, `smWidth`, `smHeight`, and its files in `workspace/scenes/art/`.

## Do

- Say what the thing is, plainly. Name the stack.
- Put the hierarchy on the page: a short readout of the sections just below the opening, each linking down.
- Give every external link `↗` and "(opens in a new tab)"; internal links `→`.
- Keep focus visible (2px aurora ring, 3px offset) and motion short; nothing moves under `prefers-reduced-motion: reduce` (the page scale's cursor then just follows the scroll position, set by script). The Motion section below has the rules.
- Make it read without JavaScript and in print (ink on white, external addresses printed after their links).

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

## Legacy: night and ink (pages not yet moved)

The `:root` tokens below still drive every page without `data-look`. The Colophon swatches and the share cards are drawn from them, and their tests compare the values, so change them only as part of the rollout.

```
--paper #100f15  --paper-2 #1a1920  --card #16151c  --ink #ece9e1  --muted #a8a398  --faint #8a867e
--line #2d2b34   --accent #e8743b   --stage #08070b  --font-display Neoris (TT Neoris trial)
```

Known exception on the old look: the tag bubbles on About (`workspace/tag-bubbles/`) use gradients and round shapes on purpose. They are a toy, not a surface. Research no longer shows them.
