# The static page (`/static/`)

The site on one plain page. One narrow column of text sits in the upper left over a full-bleed painting:

- the name, "Richard Zhu";
- three short paragraphs, with a few phrases as bold links to their pages;
- one row of the seven sections, in lower case;
- one row of ways to reach me (email, GitHub, LinkedIn, X);
- "Switch to full site", back to `/`.

The structure follows a common pattern for personal pages: a short text column over a painting. Nothing was copied from
any other site: not its words, its picture, its code or its styles.

Every page on the instrument look links here from a corner of the window: "Switch to static page" (`STATIC_SWITCH` in
`site/pages.mjs`, `site/DESIGN.md` "The corner").

## Files

| File | What it is |
| --- | --- |
| `page.mjs` | The page: its words, its links, the two paintings' markup and the switch (`pickScene()`, run inline in the head). |
| `static.css` | Its one stylesheet. It shares nothing with `public/portfolio.css`. |
| `build.mjs` | `buildStatic(output)`: writes `static/index.html` and `static.css`, copies `art/`, and returns what is wrong with the paintings. |
| `art/*.webp` | The paintings, made only by the scripts in `tools/`: nothing downloaded. |
| `tools/shanghai/` | The Shanghai painter (numpy, Pillow, scipy). How to regenerate both files: [tools/shanghai/README.md](tools/shanghai/README.md). |
| `tools/aurora/` | The aurora painter, with the polar bear (numpy, Pillow, scipy). How to regenerate both files: [tools/aurora/README.md](tools/aurora/README.md). |

`tools/build.mjs` runs `buildStatic()` after the sharks' pass, so the page gets none of their files. It runs before
`workspace/og`, which points the page's `og:image` at its card (`workspace/og/cards/static.png`). A missing painting,
a wrong size or one over budget does not stop the build early. The build reports it at the very end and then fails.
`tools/verify.mjs` checks the built page. `tests/static.test.mjs` checks the source.

## Light on purpose

- One HTML file of about 5 KB (the limit is 12 KB), one stylesheet (`/static/static.css`), and one inline script in the
  head. No module, no script file, no canvas, no sky, no motion, no sharks, no web font, and nothing from another host.
- The system sans of the instrument look (`--font-body` in `public/portfolio.css`). The look's night (`#0c0b19`), ink
  (`#ece9e1`) and aurora (`#39f0a6`, for hover and the focus ring).
- It works without JavaScript. The HTML names Shanghai (`<html data-scene="shanghai">`), so that painting shows.

## The paintings: one per load, and a different one each time

Two paintings, each in two sizes. This is the asset contract (`STATIC_ART` in `build.mjs`, checked by the build,
the test and `tools/verify.mjs`):

| File | Size | Budget |
| --- | --- | --- |
| `art/shanghai-desktop.webp` | 2400 x 1500 | 420 kB |
| `art/shanghai-phone.webp` | 1080 x 1920 | 260 kB |
| `art/aurora-desktop.webp` | 2400 x 1500 | 420 kB |
| `art/aurora-phone.webp` | 1080 x 1920 | 260 kB |

They are served at `/static/art/<the same names>`. A budget is in decimal kB (420 kB = 420,000 bytes), as in
`workspace/scenes`. Shanghai: the skyline at night across the Huangpu, with the Oriental Pearl Tower and the Lujiazui
towers on the far bank and the old stone buildings of the Bund on the near bank. Aurora: the northern lights over
arctic sea ice, with a polar bear walking on the ice along a strip of open water. The `alt` text in `page.mjs` (`STATIC_SCENES`) says this. If a painting
changes what it shows, change its `alt` text too.

Each painting is a `<figure>` with a `<picture>`. The phone file is used for tall windows: under 700px wide, or no
wider than 4:5 (a tablet held upright, where the wide file would be cropped to its right 40% and its towers would
stand behind the words). Every other window gets the wide one. The choice is by shape (`PHONE` and `WIDE` in
`page.mjs`); the type keeps its 700px step. On a tall window from 700px the column keeps the wide type, and there is
room below it (48vh) to scroll the words away and see the painting's lower part. The painting covers the window
(`object-fit: cover`) and is anchored to the bottom right. Both paintings keep their detail in the lower and right
parts: on a laptop the column covers about the left half of the picture down to nearly its foot, so that part is
calm sky, dark land or water. The phone files keep every landmark in their right 80%, which a tall phone still shows.

The switch is a few lines inline in the head, so it runs before the first paint:

1. It reads the last painting this tab showed from `history.state`, which a reload keeps even where site data is
   blocked; failing that, the last one this browser showed, from `localStorage` (`static-scene`).
2. `pickScene(last)` returns the other one. On a first visit, or for a key it does not know, it picks one at random.
3. It keeps the choice in both places and sets `html[data-scene]`.
4. It preloads the chosen file for the window's shape.
5. If the choice is not the default (Shanghai), it adds that painting from its `<template>` once the document is
   parsed.

Every storage and history access is wrapped in `try`/`catch`: a private window or blocked site data still gives a
painting, and a reload still switches it. `static.css` shows only the painting and caption whose key is on `<html>`.
Shanghai is live markup and `loading="lazy"`: when the aurora is chosen it is `display:none` and never fetched. The
aurora is in a `<template>`, whose content the browser never fetches. So a visitor downloads one painting, with or
without JavaScript (without it, Shanghai). `pickScene()` is written so that its own source runs in the page
(`String(pickScene)`). The test runs that inline script as shipped, in a sandbox.

## Contrast: 7:1 over any painting

The text is ink. Two layers keep it at 7:1 or more, at any window size and scroll, over any painting, even pure white:

- A thin night wash over the whole painting (`.scene::after`). It is stronger towards the top left: .36 at the left
  edge, .3 at the column's right edge, then it fades to almost nothing on the right. On phones it runs from the top
  down.
- Behind the column only, a field of night (`main::before`, `--hold` .64, or .72 on phones). It moves with the words
  and fades out beyond them on every side: 120px to the sides and 40px above and below (24px on phones). There is no
  box and no edge.

The test reads both from `static.css`, finds the thinnest wash anywhere the words can be, and checks ink over white
there. The phone value is higher because the column fills most of a phone's window, over the painting's lower part
too. Below the column there is room (60vh) to scroll the words away and see the whole painting. The caption sits on a
feathered patch of night of its own (on phones, at the end of the column instead).

## The words, and where each comes from

The page uses only the site's own sentences. `tests/static.test.mjs` checks each one against its source and fails on
any sentence without one.

| Sentence on the page | Source |
| --- | --- |
| I’m a high school senior. | About page lede (`site/pages.mjs` `aboutPage()`): "High school senior." |
| I work on computer science and economics, and do machine learning research at UNC PRIMES, | About page lede: "I work on computer science and economics, and do machine learning research at UNC PRIMES." |
| where I build and train deep learning models on brain imaging data. | `EXPERIENCE` UNC PRIMES `desc` (`site/content.mjs`): "I build and train deep learning models on brain imaging data." |
| Most of my time goes into AI: machine learning research, my startup ZeroMind, and small experiments that end up on this site. | `ABOUT.paragraphs[0]`, word for word |
| ZeroMind is one agent that runs on every frontier model, keeps a single memory of your whole life, and gets better at it every week. | `EXPERIENCE` ZeroMind `desc`, word for word (ZeroMind's one sentence) |
| I am also the lead developer of Apex Analysis, an open-source stock analysis app. | `EXPERIENCE` MeridianAlgo (Sep 2025–now) `desc`: "Lead developer of Apex Analysis, an open-source stock analysis app" |
| I built Al9ha, a quant research system. | `EXPERIENCE` Al9ha `desc`: "Built a quant research system" (Nov 2025–Jun 2026, so in the past tense) |
| It only ever paper traded. | `EXPERIENCE` Al9ha `desc`, word for word |
| Away from the keyboard I ski, and I will stand in the snow at 3am to see the northern lights. | `ABOUT.paragraphs[3]`, word for word |
| Questions, or want to build something? Email me. | The footer's invitation (`FOOTER_LINE` in `site/pages.mjs`) |

The bold links: "machine learning research" goes to `/research/`, "Apex Analysis" to `/projects/#apex-analysis`,
"Al9ha" to `/projects/#nexus-tensor-alpha` (that chapter says "The public site calls it Al9ha"), and "Email me" to the
email address. The contact row uses `LINKS` in `site/content.mjs` and adds no destination of its own.
