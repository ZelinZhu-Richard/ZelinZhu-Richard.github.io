# Demos

`/demos/` shows one short demo video per project. Copy lives in `page.mjs`; the page uses the film player styles from `workspace/video/style.css`, and `build.mjs` copies the media.

Each project's README links to `/demos/#<id>`, so keep the ids stable: `equalvoice`, `nexus-tensor-alpha`, `outreach-desk`, `hollow-dawn`, `music-tuner`.

The MP4s are H.264/AAC web encodes (1920 × 1080, 30 fps, metadata at the front) of the full-quality films, which are not in this repository. Posters are 1280 × 720 frames from each film's end card.

When a branch named in a `note` merges into its project's `main`, remove that note here and in the project's README.

The Music Tuner film uses a song by Rosa Walton and footage from Cyberpunk: Edgerunners (Netflix). They belong to their owners; the page credits them.

## Project pages

`projects.mjs` writes a page for each of the five projects at `/projects/<id>/`. These addresses are meant for a resume, so keep them stable. Every figure on them comes from the project's own repository; when a repository changes, update its page. They share the Demos card (`workspace/og/cards.json`).
