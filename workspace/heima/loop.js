// Runs the film against a clock. The same loop runs in a worker (worker.js) or on the page (player.js); it only needs a
// canvas and a way to say what happened.
import { createFilm, CUES, HOLD, LENGTH } from './film.js';

/** Seconds of night after the paper has gone, before the Art page returns to the finished painting. */
export const NIGHT = 0.9;
const MAX_PIXELS = 2_700_000;

/** The size to draw at: the window's own pixels, capped, times the governor's scale. */
export function fit(width, height, ratio, scale = 1) {
  let k = Math.min(ratio || 1, 2) * scale;
  k = Math.min(k, Math.sqrt(MAX_PIXELS / Math.max(1, width * height)));
  return [Math.max(2, Math.round(width * k)), Math.max(2, Math.round(height * k))];
}

/**
 * @param {HTMLCanvasElement | OffscreenCanvas} canvas
 * @param {{ base: string, width: number, height: number, ratio: number, loop?: boolean, still?: boolean }} options
 *   loop: at the end, come back to the finished painting and keep running (the Art page); still: start paused on it
 * @param {(event: { type: string, [key: string]: unknown }) => void} say
 */
export async function startLoop(canvas, options, say) {
  let { width, height, ratio } = options;
  const film = await createFilm(canvas, { base: options.base, small: Math.max(width, height * 0.7) * Math.min(ratio, 2) < 1100 });
  let scale = 1;
  let t = options.still ? HOLD : 0;
  let run = t;
  let held = !!options.still;
  let playing = !options.still;
  let last = 0;
  let frame = 0;
  let slow = 0;
  let counted = 0;
  let gone = false;
  let frames = 0;
  let began = 0;
  const said = new Set();
  const cue = (name, at) => { if (!held && t >= at && !said.has(name)) { said.add(name); say({ type: 'cue', name }); } };

  const paint = () => { film.resize(...fit(width, height, ratio, scale)); film.draw(Math.min(t, LENGTH), run); };
  function tick(now) {
    frame = 0;
    if (gone || !playing) return;
    const gap = last ? (now - last) / 1000 : 0;
    last = now;
    began ||= now;
    frames += 1;
    const dt = Math.min(gap, 0.08);                    // a stall delays the film; it never skips a part of it
    run += dt;
    if (!held) t += dt;
    if (gap > 0 && gap < 0.5) {
      slow += gap;
      counted += 1;
      if (counted === 24) {                            // too slow for this screen: draw fewer pixels
        if (slow / counted > 0.024 && scale > 0.5) scale *= 0.8;
        slow = 0;
        counted = 0;
      }
    }
    cue('line', CUES.second[1] - 0.6);
    cue('flood', CUES.flood[0]);
    cue('clear', CUES.clear[0] + 0.5);
    if (!held && !options.loop && t >= LENGTH) { paint(); playing = false; say({ type: 'end', frames, seconds: (now - began) / 1000, scale }); return; }
    if (!held && options.loop && t >= LENGTH + NIGHT) { t = HOLD; held = true; say({ type: 'held' }); }
    paint();
    frame = requestAnimationFrame(tick);
  }
  const go = () => { if (!frame && playing && !gone) { last = 0; frame = requestAnimationFrame(tick); } };
  paint();
  say({ type: 'ready' });
  go();

  return {
    resize(w, h, r) { width = w; height = h; ratio = r; if (!gone && !playing) paint(); },
    pause() { playing = false; },
    play() { playing = true; go(); },
    restart() { t = 0; run = 0; held = false; said.clear(); playing = true; go(); },
    dispose() { gone = true; if (frame) cancelAnimationFrame(frame); film.dispose(); },
  };
}
