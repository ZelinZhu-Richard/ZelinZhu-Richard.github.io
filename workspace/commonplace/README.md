# Commonplace

`/blog/commonplace/`: quotes and methods on tech and startups, kept as books in a night library you can walk through.
Under the library, the same books are a plain catalogue, sorted by topic, with a filter by word, kind and person.

## Add a book

Add an object to `ENTRIES` in `entries.mjs`, then run `npm test` and `npm run build`:

```js
{
  id: 'two-way-doors',              // lowercase letters, digits, hyphens; its link is /blog/commonplace/#two-way-doors
  kind: 'method',                   // 'quote' (exact words), 'method' (in my words) or 'thought' (my own)
  topic: 'deciding',                // a topic's id, below
  title: 'Two-way doors',           // up to 32 characters: it is stamped on the cover
  person: 'Jeff Bezos',             // a thought needs no person and no source
  role: 'Founder of Amazon',        // optional
  source: { title: '2016 Letter to Shareholders', url: 'https://…', year: 2017 },   // year is optional
  text: 'Many decisions can be undone.',   // or an array of paragraphs
  steps: ['Ask what it costs to go back.'], // optional
  note: 'Where I used this.',       // optional: my own take
  added: '2026-12-24',
}
```

Open the source and check a quote's exact words before adding it; many famous quotes are misattributed. Quote a line or
two and put longer ideas in your own words as a method. The build fails on a missing field, an unknown topic, a repeated
id or an entry by someone else without a source.

**Add a topic** to `TOPICS` in the same file. It gets a bay of shelves, a banner, a button and a chapter in the
catalogue once it has a book. A bay holds twelve books; a longer topic takes the next bay too, and the hall grows.

## How it works

| File | What it is |
| --- | --- |
| `entries.mjs` | The books and the topics. The only file to edit to add something. |
| `page.mjs` | Checks the entries, and writes the page and its chapter on the Blog index. `site/pages.mjs` wraps the page in the site frame. |
| `commonplace.js` | The filter, the way in and out of the library, its buttons and keys, and the open book, whose words are copied from the catalogue. |
| `library.js` | The hall, in three.js. All geometry, pictures and light are made in code; there are no model or texture files. |
| `style.css` | Styles for the page and the Blog chapter. |
| `vendor/` | The parts of three.js 0.187.0 the hall uses, bundled by `vendor.mjs` (`npm ci && npm run vendor` in this folder). `build.mjs` checks its digest, so the site build and CI install nothing. |
| `art/` | A still of the hall, shown before the hall loads, where WebGL 2 is missing, and on the Blog index. |

- On a computer the hall loads when it comes near the window. On a phone, with reduced motion or with data saver on, it
  waits for "Walk in".
- Phones get fewer candles and stars and no floor reflection. A slow computer first gets fewer pixels, then loses the reflection.
- Reduced motion: no flicker, no drift, and moving to a shelf is a cut. "Pause the sky" also stills the candles.
- Keys, while the hall has the focus: arrows or W A S D to move, R and F to look up and down, Enter to open the book ahead, Escape to close it and then to step out.
- To retake the still, open the page, press "Walk in" and run `document.querySelector('#library').library.look({ x: 0, z: 4.6, yaw: 0, pitch: 0.13 })`,
  then save the canvas at 16:9 as `library.webp` (1920 wide) and `library-sm.webp` (960 wide).
