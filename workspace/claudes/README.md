# Ten Claudes

The last chapter of `/art/`: ten small pixel Claudes, each busy with something, and the Claude of the day at the top of the page. Everything is drawn in code.

- **Left alone**, each one does its own thing, glances about and blinks. It does not follow the mouse.
- **Pressed**, it hops and watches the pointer for four seconds (`ATTENTION` in `claudes.js`), then goes back to it.
- **The Claude of the day** stands under the intro and always watches the pointer. Once the reader scrolls on, it hops out, floats around the mouse, and goes home when they come back up. Its own scene in the wall has an "out today" board. With no mouse (a phone), it waits in a bottom corner and looks at the last touch. It never takes a click (`pointer-events: none`).
- **Reduced motion, or the page's pause button** (`html.motion-held`): everything holds still and it stays home. A press still turns the eyes.
- **Without JavaScript**: still pictures, drawn by the build from the same scenes.

## Choosing a day's mood

The ten take turns, one a day, by the visitor's calendar. To choose one yourself, add a line to `PICKS` in `days.js`:

```js
'2027-01-01': 'telescope',
```

Ids: `snowman` (playful), `telescope` (curious), `piano` (musical), `pushups` (determined), `noodles` (hungry), `sunflower` (hopeful), `coding` (focused), `fishing` (dreamy), `sleeping` (sleepy), `painting` (creative).

## Files

| File | What it is |
| --- | --- |
| `scenes.js` | The drawings: pure functions of time on a 96 x 72 pixel frame, no DOM |
| `claudes.js` | The browser's part: canvases, eyes, presses, the floating one |
| `days.js` | Whose day it is |
| `page.mjs`, `claudes.css` | The markup on `/art/` and its style |
| `build.mjs`, `png.mjs` | Ships the files and draws the stills |

The Claude character is Anthropic's; this is fan art (`THIRD_PARTY.md`).
