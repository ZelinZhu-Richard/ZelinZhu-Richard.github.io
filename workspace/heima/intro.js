// The homepage's opening. The inline script in the page's head (page.mjs INTRO_GATE) has already decided that it plays and
// shown the paper; this plays the film over the page and takes itself away. Any click, key, wheel or touch ends it.
import { createPlayer } from './player.js';

const root = document.documentElement;
const layer = document.getElementById('heima');
const base = new URL('./', import.meta.url).pathname;
/** With nothing painted by now (a slow connection), the homepage matters more than its opening. */
const PATIENCE = 5000;

if (layer && root.dataset.heima === 'on') {
  const listeners = new AbortController();
  const on = (target, type, fn, options) => target.addEventListener(type, fn, { ...options, signal: listeners.signal });
  let over = false;
  let player = null;

  const remove = () => { player?.dispose(); layer.remove(); delete root.dataset.heima; };
  const leave = (fade = true) => {
    if (over) return;
    over = true;
    listeners.abort();
    clearTimeout(timer);
    if (!fade) { remove(); return; }
    layer.classList.add('is-leaving');
    setTimeout(remove, 520);
  };
  const timer = setTimeout(leave, PATIENCE);

  on(layer, 'click', () => leave());
  on(window, 'wheel', event => { event.preventDefault(); leave(); }, { passive: false });
  on(layer, 'touchmove', event => { event.preventDefault(); leave(); }, { passive: false });
  on(window, 'keydown', event => {
    if (['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key) || event.metaKey || event.ctrlKey || event.altKey) return;
    if ([' ', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', 'Enter'].includes(event.key)) event.preventDefault();
    leave();
  });
  // the keyboard has moved on to the page behind: show it
  on(document, 'focusin', event => { if (!layer.contains(event.target)) leave(); });

  root.dataset.heima = 'live';
  player = createPlayer(layer.querySelector('canvas'), { base }, event => {
    if (event.type === 'ready') clearTimeout(timer);
    else if (event.type === 'cue') layer.classList.add(`is-${event.name}`);
    else if (event.type === 'end') { performance.mark('heima-end', { detail: event }); leave(false); }   // how it ran, for the console
    else if (event.type === 'error') leave();
  });
}
