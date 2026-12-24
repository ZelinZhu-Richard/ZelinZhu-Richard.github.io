// /art/heima/: plays the film once through, then keeps the finished painting running.
import { createPlayer } from './player.js';

const root = document.documentElement;
const stage = document.querySelector('[data-heima]');
const playButton = document.querySelector('[data-play]');
const replayButton = document.querySelector('[data-replay]');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const base = new URL('./', import.meta.url).pathname;
let playing = !still;

const label = () => { playButton.textContent = playing ? 'Pause' : 'Play'; };
const clear = () => stage.classList.remove('is-line', 'is-flood', 'is-clear', 'is-back');
stage.hidden = false;
root.classList.add('heima-live');
const player = createPlayer(stage.querySelector('canvas'), { base, loop: true, still }, event => {
  if (event.type === 'cue') stage.classList.add(`is-${event.name}`);
  else if (event.type === 'held') { clear(); stage.classList.add('is-line', 'is-back'); }
  else if (event.type === 'error') { root.classList.remove('heima-live', 'js'); stage.hidden = true; }   // the still picture instead
});
if (still) stage.classList.add('is-line');
label();
playButton.addEventListener('click', () => { playing = !playing; player[playing ? 'play' : 'pause'](); label(); });
replayButton.addEventListener('click', () => { clear(); playing = true; player.restart(); label(); });
