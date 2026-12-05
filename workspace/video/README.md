# Neon Rain

The `/video/` page presents Richard Zhu’s GPT Image film experiment. Copy lives in `page.mjs`; the site’s shared page frame supplies navigation, metadata, and the footer. `build.mjs` copies the stylesheet and media into the production output.

The supplied film is a silent, 10-second H.264 MP4: 1920 × 1080, 24 fps, 240 frames. `assets/neon-rain.mp4` preserves the original video stream with the MP4 metadata moved to the front for progressive playback. The poster is extracted at four seconds. The page's player shows `assets/neon-rain-poster.webp` (1280 × 720, about 150 KB), which `public/portfolio.js` sets from `data-poster` when the player comes near the window, since a poster is never lazy by itself; the full-size JPEG stays as the share image.

Playback uses native browser controls and starts only when the visitor chooses to play. The page provides a visible scene description and a direct download. No external video embed or runtime API is required.

The description is based on Richard’s supplied production notes: GPT Image artwork; GPT-6 Astra Pro and Codex as production partners; 3D-guided motion, layered rendering, depth-aware compositing, procedural effects, and continuity validation. It includes his role and the prototype’s remaining facial-detail and natural-motion limitations. The 240-frame count describes the delivered video, not the number of generation calls.

From the repository root, run `npm test` and `npm run build`. The production verifier checks the page, stylesheet, poster, and video are present.

## Sunflower

`/video/sunflower/` presents Sunflower, a 51-second vertical music edit made in code (Blender plates composited in three.js). Copy lives in `sunflower.mjs`; it shares `style.css`, where `.film-player--vertical` centres the 9:16 player.

`assets/sunflower.mp4` is an H.264 web encode of the 1080 × 1920, 30 fps master (1,521 frames, AAC audio, metadata at the front for progressive playback). `sunflower-poster.jpg` is frame 1050 (the moon leap) at 720 wide, and `sunflower-card.jpg` is a 16:10 crop of the same frame for the Art and Work cards.

The soundtrack is "Sunflower" by Post Malone and Swae Lee, credited on the page and in the film's end card. It is a non-commercial fan edit; the mask is a homage to Spider-Man, with no affiliation with Marvel or Sony.
