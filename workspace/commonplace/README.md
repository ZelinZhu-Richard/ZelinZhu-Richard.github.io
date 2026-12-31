# Commonplace

`/blog/commonplace/`: quotes and methods on tech and startups, kept as books in a night library you can walk through. The
page is the library and nothing else. You come up a path at night, the doors open and the candles light, and you stand
in front of a great open book. It says what the place is and how to walk, and it holds every entry, for anyone who
would rather read than walk. Behind it stand the bookcases, one for each topic. Outside, beside the path, stands a
telephone box: pick up the phone and it says one of my messages.

## Add a book

Add an object to `ENTRIES` in `entries.mjs`, then run `npm test` and `npm run build`:

```js
{
  id: 'two-way-doors',              // lowercase letters, digits, hyphens; its link is /blog/commonplace/#two-way-doors
  kind: 'method',                   // 'quote' (exact words), 'method' (in my words) or 'thought' (my own)
  topic: 'startups',                // a topic's id, below
  title: 'Two-way doors',           // up to 32 characters: it is stamped on the cover
  person: 'Jeff Bezos',             // a thought needs no person and no source
  role: 'Founder of Amazon',        // optional
  source: { title: '2016 Letter to Shareholders', url: 'https://…', year: 2017 },   // year is optional
  text: 'Many decisions can be undone.',   // or an array of paragraphs
  steps: ['Ask what it costs to go back.'], // optional
  parts: [{ person: 'Elon Musk', way: 'work backward', text: '…' }],   // optional: compares several people
  note: 'Where I used this.',       // optional: my own take
  added: '2026-12-24',
}
```

Open the source and check a quote's exact words before adding it; many famous quotes are misattributed. Quote a line or
two and put longer ideas in your own words as a method. The build fails on a missing field, an unknown topic, a repeated
id or an entry by someone else without a source.

It appears on its shelf, in the great book and in its contents. The first few books stand together at eye level and
spread to the other two shelves as they come. A case holds eighteen; after that the topic takes another case.

**Add a topic** to `TOPICS` in the same file. Once it has a book it gets a bookcase with its name on it and a button. The
first two cases stand left and right of the great book, and each new pair makes the hall one bay longer.

## Change what the telephone says

Edit `CALLS` in `calls.mjs`: one object per message, with `zh`, `en` or both, up to 120 characters each. For a
picture beside the words, put a square `.webp` in `art/` and add `picture: { file, alt }`; the build copies it. A call starts
anywhere in the list, and each call after it gives the next message. The great book's last pages list them all.

It rings while you are outside or walking to it, louder as you come near, and stops when you answer. After a call, or ten
rings, it is quiet until you have been inside again. The bell is made in `bell.js`: `GONGS` is its pitch, `RING` its beat,
`LOUDEST` how loud it gets. Browsers keep it silent until the visitor has pressed something on the page. "Mute phone" is remembered.

## How it works

| File | What it is |
| --- | --- |
| `entries.mjs` | The books and the topics. The only file to edit to add a book. |
| `calls.mjs` | The telephone's messages. |
| `page.mjs` | Checks the entries and writes the page, with the great book's words, and the chapter on the Blog index. |
| `commonplace.js` | The way in, the great book's page turning, the buttons and keys, and the books on the shelves, whose words are copied from the great book. |
| `bell.js` | The telephone's ring, made in code. There is no sound file. |
| `leaves.js` | Which pages show together, and entries into topics. |
| `library.js` | The hall, in three.js. All geometry, pictures and light are made in code; there are no model or texture files. |
| `style.css`, `chapter.css` | The page's styles, and the Blog chapter's. The page loads no other stylesheet. |
| `vendor/` | The parts of three.js 0.187.0 the hall uses, bundled by `vendor.mjs` (`npm ci && npm run vendor` in this folder). `build.mjs` checks its digest, so the site build and CI install nothing. |
| `art/` | Stills: `doors.webp` for the Blog index, `library.webp` behind the great book where the hall can't be drawn. |

- The page is written by `build.mjs`, after the sharks' pass and before the share cards, like `/art/zoom/`.
- The way in takes about seven seconds. Skip, a press on the picture, Enter or Escape shortens it. A link to a shelf
  (`#tech`) or to the telephone (`#telephone`) plays it and then walks there; a link to an entry (`#two-way-doors`) opens the great book at it at once.
- Without JavaScript the great book is a plain page. Without WebGL 2, or with data saver on, it opens over the still.
- Phones get fewer candles and trees and no floor reflection. A slow computer first gets fewer pixels, then loses the reflection.
- Reduced motion: no way in, no flicker, no page turning, and moving is a cut. "Pause motion" stills the candles and the sky.
- Keys, while the hall has the focus: arrows or W A S D to move, R and F to look up and down, Enter to open the book ahead
  or pick up the phone, Escape to put it back. In the great book, left and right turn the pages and Escape closes it.
- To retake a still, run `document.querySelector('[data-library]').library.look({ x: 0, z: 4.75, yaw: 0, pitch: -0.02 })`, and
  for the doors `look({ x: 0, z: 18.6, yaw: 0, pitch: 0.17, door: 0.42, lit: 0.5 })`, then save the canvas at 16:9.
