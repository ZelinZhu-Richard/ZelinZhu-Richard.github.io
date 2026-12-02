---
name: GitHub Stars — Richard Zhu
description: A type-first reference shelf within the portfolio, on the site's night instrument look.
colors:
  sky: "#0c0b19"
  paper: "#0e0d1f"
  card: "#14132c"
  ink: "#ece9e1"
  muted: "#b6b2c8"
  faint: "#938fad"
  line: "#29264a"
  line-strong: "#46426e"
  accent: "#39f0a6"
typography:
  display:
    fontFamily: "var(--font-display) (the system sans, semibold)"
    fontSize: "clamp(80px, 4px + 7.6vw, 156px) (the compact opening); clamp(52px, 12px + 4.4vw, 108px) (a folder)"
    fontWeight: 600
  body:
    fontFamily: "var(--font-body) (the same system sans)"
    fontSize: "15.5-17px in the list"
    lineHeight: 1.55
  label:
    fontFamily: "var(--font-mono)"
    fontSize: "11.5-12.5px"
rounded:
  control: "0"
---

# Design System: GitHub Stars

## Overview

Since December 2026 the 22 pages here (`/github/stars/` and the Research Stack's 21 folder pages) wear the site's night instrument look (`site/DESIGN.md`): `page.mjs` writes each body and `instrumentPage()` in `site/pages.mjs` puts the site's frame round it, the same as every public page: the head's hooks, the live sky (the generic `page` preset with each page's own seed), the crank, the drawn line, the header with the seven sections, the footer scene and the site index. The older paper-and-ink rules, TT Neoris, the serif and the ASCII sharks are gone from these pages.

Each page has three parts, the same on all 22:

1. **A compact opening** with the shelf hero (`SCENES.shelf`: one bay of the bookshelf, its one warm shelf light the page's one amber). The index pages (`/github/stars/`, `/github/stars/research/`) use `opening--compact`; a folder page adds `opening--folder`, a smaller title for a longer name. The index's eyebrow is "A reference shelf · 708 repositories"; the Research Stack's pages put a trail in the eyebrow's place (GitHub stars / Research Stack / a parent / this folder). The lede is the page's own sentence (a folder's is its description). At the opening's foot, the two views of the collection, All Stars and Research Stack, the current one marked like the header's section.
2. **The shelf**: a graduated rule, then a rail and the list. From 900px the rail is a column of its own, held in view while the list scrolls past (it scrolls by itself when it is taller than the window). The index's rail is the type index ("Browse by type": All stars and the seven types, with counts) and the snapshot's download; the Research Stack's is the folder tree and its note. Under 900px the rail comes first: the type index as one row that scrolls sideways, the tree as a "Browse folders" disclosure, closed once the script runs.
3. **The closing links** (`.related`): the stars on GitHub, the other view, the snapshot.

## Colours

The look's tokens only; the stylesheets set no colour of their own. Ink for names, headings and the current item; muted for descriptions and counts in prose; faint for labels, counts and a row's facts. Hairlines in `--line`, the graduated rules in `--line-strong`. Aurora green, the one accent, marks what can be pressed or where you are: the current type or folder (a short tick that lengthens into aurora, its count in aurora), the current view's underline, the ↗ of a repository link, the underline of a button, the focus ring. No amber or violet in these stylesheets, no fills, glows, gradients or shadows.

## Type

The system sans throughout (`--font-display` semibold for headings and repository names, `--font-ui` for controls); the system mono for labels, counts, dials, a row's facts and its type. Counts use tabular numerals. Type headings are section headings (26 to 34px) with a mono dial above them, 01 to 07, each type's place in the catalog, the same in every filtered view; purpose piles are entry headings (19 to 21px).

## Rows

A repository is one plain ledger row on a hairline: its owner (muted) and name (ink, semibold) as the link, ↗ in aurora and "(opens in a new tab)" for assistive technology; its description; then mono facts (language, GitHub stars, Archived, up to two topics) and its type as a plain mono label on the right (under the facts on phones). In the Research Stack a row also says where it comes from (Starred in ink, Suggested essential muted) and, where the manifest gives one, what it is used for, in ink on its own hairline. No boxes, badges, chips or icons anywhere: a branch of the folder tree opens on a drawn chevron (two hairlines), and the subfolders are the site's rows of places to go (`.index-list`).

## Motion

The blocks round the list are revealed like any page's: the opening, the shelf's rule and rail, the list's heading and note, the closing links. The list itself is not: no row, pile or type carries a reveal, a fill, a parallax or a lean, so hundreds of rows cost nothing on scroll, what `stars.js` and `research.js` write after the page has loaded is never hidden waiting for a reveal, and a jump to a type's or a pile's anchor lands on rows that are there. `render.mjs` writes the same markup for the build and for the scripts.

## Layout

The opening is a band only as tall as its picture needs. The shelf's rail is 184px or more (one part in 4.3 of the column), 32 to 64px from the list. Types are 48 to 88px apart, each under its own graduated rule; piles 30px. At 700px and below a row is one column and the purpose and language filters share a line, sorting on the next.

## Components

- **Type index and headings:** All stars is selected by default. Seven type links carry counts and `aria-current`; without JavaScript they are anchors to complete type sections. Type headings are `h2`, purpose piles `h3`.
- **Search and filters:** one field on a hairline (the focus ring round the whole bar), then native selects for purpose, language and sorting, on the card colour. Defaults are an empty query, all types, all purposes, all languages and Recently starred. Search matches every term across names, descriptions, languages and topics. Non-default state is stored in the URL; `type` and `pile` keep their meanings.
- **Progressive browsing:** the enhanced overview shows one repository per type-and-purpose pile, with scoped View all buttons for a type or a pile. A selected type starts with 12 repositories per purpose; a purpose view with 36. Show more adds up to 24 and moves focus to the first new row. Counts use a polite live status; Clear search and Reset filters recover.
- **Static fallback:** the HTML holds all 708 repositories under their type and purpose headings. Search and filters appear only after the snapshot loads; if it fails, the full list stays with a status line.
- **Keyboard:** the skip link, native controls, labels for assistive technology, the 2px aurora focus ring. Under reduced motion nothing moves (portfolio.css).

## Research Stack

All Stars stays the default view. The Research Stack's pages are real routes (the root, three parent folders and 17 leaf folders): General research (read papers and manage sources; code and analyze data; run experiments and reproduce results; write, visualize and present); AI and machine learning (statistics and classical ML; deep learning and training; computer vision; natural language processing; transformers and architectures; datasets and evaluation; time series and forecasting; reinforcement learning); Finance, econometrics and quant (market data and financial research; econometrics; portfolio construction and risk; backtesting and trading; financial machine learning).

Folder membership may overlap. Counts show each repository once within a folder and its descendants, so sibling counts need not add up to their parent. The collection has 326 unique tools: 317 starred repositories and nine suggested essentials, which never enter All Stars or its count. Enhanced folder lists start with 36 tools; Show more adds up to 36 and focuses the first new row. Search also matches the research-use notes; Type and Language filters and the four sorts accompany it; non-default state is stored in the URL and carried through the folder links. Without JavaScript the tree is open and every folder's complete list is in its page.

Folder structure, membership and notes stay in the curated manifest (`data/research-stack.json`). `research-catalog.mjs` builds and checks the catalog at build time (it is not copied to the site); `research:sync` refreshes the suggested essentials by their stable GitHub IDs.

## Files

`page.mjs` (the bodies, build time only), `build.mjs` and `research-build.mjs` (write the pages and copy what the browser needs), `research-catalog.mjs` (build time only), `render.mjs`, `research-render.mjs`, `model.js`, `research-model.js` (shared by the build and the browser), `stars.js` and `research.js` (the browser), `stars.css` and `research.css` (scoped to the look).
