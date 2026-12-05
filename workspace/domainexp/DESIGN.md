---
name: Domain Expansion
description: Webcam hand-tracking toy on the site's instrument look. The camera sits on a dark stage inside a solid night panel; the opening, the notes and the help sit in the reading column under the live sky.
colors:
  paper: "var(--paper) #0e0d1f"      # the panel the app sits on
  card: "var(--card) #14132c"        # disabled buttons, the error notice
  inset: "var(--inset) #09081a"      # unselected options, secondary buttons
  stage: "var(--stage) #09081a"      # camera stage, and the canvas letterbox (render.js)
  ink: "var(--ink) #ece9e1"          # text, the selected option and the primary button (inverted: ink with night text)
  muted: "var(--muted) #b6b2c8"      # labels on the stage, secondary notes, guide strokes
  faint: "var(--faint) #938fad"      # the idle status square (graphic only), the EFFECT label
  line-strong: "var(--line-strong) #46426e"  # 1px borders of the stage, its overlays and the options
  accent: "var(--accent) #39f0a6"    # focus ring, the active status square, the expanded effect's label
typography:
  display: "var(--font-display) — the system sans, 600; the opening's title (compact), intro h2 clamp(30px,3.4vw,46px), loading line 30px"
  body: "var(--font-ui) — the system sans; the effect line 17px, the intro 17px, help 17px/1.65, below the stage 18px, buttons 15px"
  mono: "var(--font-mono) — the eyebrow, the Chinese name, effect options, pixel size, stage labels, status, help summaries"
rounded:
  everything: "0"
shadow:
  none: "no shadows; hover changes the border (ink, or aurora on the primary button)"
---

# Design: Domain Expansion

The live webcam is the work. The page is on the site's instrument look (`site/DESIGN.md`): `build.mjs` puts the frame every page has round `index.html` with `instrumentPage()` (`site/pages.mjs`), so the head's hooks, the live sky (Fun's), the header with Fun as the current section, the drawn line and the footer scene are the site's. `style.css` reads only the look's tokens and scopes every rule to it.

## Layout

- A compact opening (`opening--compact`): the eyebrow "05 / 07 · Webcam experiment · MediaPipe Hands · runs in your browser", the title "Domain Expansion" with 领域展开 under it in small mono, the page's description as the lede (filled in word by word as it is read), and the camera on its tripod (`/scenes/camera-hero.webp`) off the right edge. Under 900px the title is a size smaller than other pages' (44 to 72px) so "Expansion" fits a 360px window.
- `#title-copy`, the selected effect's one-sentence instruction (app.js rewrites it), sits under the opening in the reading column, muted.
- The panel (`.experience.app-panel`, also what goes fullscreen): solid `--paper` with the publication plate's four registration marks at its corners, from 1100px as wide as the header (the column and both margins). Inside: the effect picker, the stage, the control bar.
- Effect picker: a mono "EFFECT" label and three native radios drawn as square ruled options. The selected one is an inverted control (ink with night text); the others are inset with a `--line-strong` border.
- Stage: `min(64vw, 630px)` tall, 480px minimum, 75svh cap; 570px at 1000px; 580px (480px minimum, no cap) at 700px. 1px `--line-strong` border, flat `--stage` fill.
- The idle intro on the stage is left-aligned: a 6/5 grid on desktop (heading, instruction, Start camera and the local-processing note on the left; the line drawing for the selected effect on the right). Phones stack the drawing above the text.
- Below the panel, in the reading column: the effect's instruction (sans, ink) and the honesty note (mono, muted) as a 7/5 row, one help disclosure per effect on a graduated rule, then the closing links (`.related`).
- Fullscreen shows the panel alone, its controls under the stage that fills the rest; the marks are hidden there.

## Stage overlays

Camera label (top right), status (bottom left) and the effect label (bottom right, hidden on phones) are solid `--stage` boxes with a 1px `--line-strong` border and mono text. They sit over footage without blur or gradient scrims.

- Status square: faint when idle, ink while the camera is live, aurora while an effect is active.
- Effect label: reads "DOMAIN · 2 HANDS", "FIREBALL · 1 PALM" or "DUST RELEASE · 2 PALMS" when idle, the tracked-hand count while live, and takes an aurora border and aurora text while the effect is active ("DOMAIN EXPANDED", "FIREBALL CAST", "尘遁 · DUST RELEASE"). The accent marks the state; it is never a fill.
- Loading covers only the stage with solid `--stage`, a small square outline turning once per 1.6s, and one line in the sans. Stop stays reachable below the stage. (The turning square is the one thing that loops, and only while the model loads; reduced motion stops it.)

## Guide drawings

Pre-permission line drawings explain each gesture. Hands are `--muted` strokes, key fingertips are small ink squares, and the frame or cube is a thin ink line. The Domain frame is filled with a flat checker of ink at low opacity to show "pixels". The Fireball guide has one small solid ink disc where the fire starts, inside a dashed ring, with an arrow toward the viewer. The colours are written into the SVG as the tokens' values (`#ece9e1`, `#b6b2c8`). No gradients, glows or sparkles.

## Controls

- Buttons: the sans at 15px, square, 1px `--line-strong` border, 46px minimum height. Secondary is inset with ink text; primary (both Start camera buttons) is an inverted control, ink with night text. Hover (fine pointers only) changes the border: ink, or aurora on the primary. Disabled is card with muted text and a `--line` border.
- Pixel size: native range (6 to 40, default 16), `accent-color` aurora, mono label and tabular number. Shown only in Domain mode; Fireball and Dust Release hide it and push fullscreen to the right.
- Focus: 2px aurora outline with 4px offset on buttons, links, the range, help summaries and the visible label of the focused radio.
- Errors: card notice with a 1px `--line-strong` border and a 4px ink left edge, ink text. The words say it is an error.

## In-camera art (unchanged)

The canvas effects are the piece and keep their own colours: violet finger outlines with gold thumb and index tips; the violet Domain boundary with its glow, activation pulse and perimeter particles; the orange-red fireball with trail and embers; the mint-white Dust Release cube and particles. The only canvas change is the letterbox fill around the contained video, now `#09081a`, the stage. Help text still refers to the violet outlines and gold dots because that is what the camera view shows.

## The sky while the camera runs

While the camera is starting or running (`#arena` is not `data-state="idle"`), the live sky's canvas is taken out of the layout (`style.css`, a `:has()` rule), which the sky module reads as off screen, so it draws nothing and hand tracking keeps the GPU and its frame rate; the static CSS sky and the margins' stars stand in. Stop brings it back.

## Copy

Plain sentences that say what to do and what happens. Chinese mode names stay (领域展开, 火球, 尘遁). The page states its limits: video is processed in the browser and never uploaded or recorded, and the effect is a toy, not a privacy filter, because the plain camera image shows whenever tracking loses a hand.

## Motion and accessibility

- The opening arrives as every page's does; nothing in the panel has a reveal hook, so the Start buttons are never hidden or delayed. `prefers-reduced-motion: reduce` removes the panel's CSS animation and transitions (the loading turn); the canvas effects follow their own reduced-motion paths (stationary boundary, still fading fireball glow and cube).
- Text contrast: the look's tokens (ink and muted at least 7:1, faint and aurora at least 4.5:1 on every surface; `tests/look.test.mjs`). Night on ink (the inverted controls) is above 15:1. Faint and aurora on the stage are used for indicators and the active label only.
- Native buttons, radios and range keep keyboard access to every control without gestures. Status changes are announced only when the text changes.

## Do and don't

- Do keep controls below the stage, never over the live effect.
- Do keep overlays solid with a 1px border so footage is never their only background.
- Don't reintroduce glows, blurred shadows, gradients, rounded or pill controls, badges, or a colour of the page's own; aurora is the one accent.
- Don't treat synthetic captures as evidence of physical hand-tracking accuracy. See [VALIDATION.md](VALIDATION.md).
