# Thirty-Second Fox

A game at `/fox/`, opened from Fun: teach a fox made of stars three signs in thirty seconds. And the picture on Art, "What the Fox Learned" (`/art/#fox-mind`), which draws the same learning as a galaxy.

Show it a hand sign (or draw a line), see which trick it tries, and answer in your own words. `/fox/?demo=1` plays a round by itself in about 17 seconds, for showing it to someone.

## The three parts

| Part | What is real | Where |
| --- | --- | --- |
| It sees (computer vision) | MediaPipe's hand model finds 21 landmarks; they become 14 numbers. A drawn line becomes a 12 by 12 picture. No list of signs exists. | `signs.js`, and `camera.js` and `vision.js` in `workspace/domainexp/` |
| It hears (language) | A small network (hashed words and letter triples, a convolution over three words, two answers) gives a reward and the trick you name, if any. | `language.js`, `model.js`, `train/` |
| It learns (reinforcement learning) | A contextual bandit: one Gaussian process per trick, Thompson sampling. One move, one reward; there is no planning ahead. | `learner.js` |

`game.js` turns an answer into lessons. Naming a trick rewards that one and marks down what the fox did, so "no, spin" teaches faster than "no". A sign counts as learned when the fox did the right trick, you said so, and it is at least 75% likely to do it again.

## Files

- `app.js`, `page.mjs`, `page.css`: the page. `fox.js`: the fox. `galaxy.js`: the galaxy. `mind.js`, `mind.css`: the picture on Art.
- `hands.js`, `demo.js`: made-up hands and answers, for the demo, Art and the tests.
- `still.webp`, `mind.webp`: the pictures shown without JavaScript, drawn by `fox.js` and `galaxy.js` in `stills.html` (not shipped) and saved.
- `build.mjs`: copies it all to `dist/fox/`. The hand tracking is loaded from `/domainexp/`, so it ships once.

## The language model

`node workspace/fox/train/train.mjs` trains it in under a minute and rewrites `model.js`, with no packages. Its sentences come from the word lists in `train/corpus.mjs`; there is no outside dataset. `tests/phrases.mjs` has two sets it never trains on. `DEV` was looked at while the lists were being written. `TEST` was only counted: 63 of 72 with both answers right. If you change the lists after reading what `TEST` misses, write a new `TEST` before quoting a score; the page reads the number from `model.js`.

## Not checked

No real hand or webcam has been in front of it. The hands in the unit tests are made up. MediaPipe's real model was run in a browser on hands painted on a canvas and streamed as a camera: it read an open hand, a fist, a thumb and little finger, and a lone little finger as expected, but took painted peace, three-finger and pointing signs for a fist or for nothing. How well the 14 numbers tell real signs apart, and how it does in poor light, are not known.
