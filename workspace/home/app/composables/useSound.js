// Sound: the stored preference, unlocking audio inside a user gesture, the stones' hover
// sound and the music (a lo-fi beat with electric piano, made in code). Sound starts off on
// every page load (window.__home.sound starts false). The choice is written to localStorage
// under SOUND_KEY, but nothing turns sound back on from it: a new page never starts audio
// by itself, and the toggle shows off until it is pressed. Browsers start audio only inside
// a user gesture, so unlockAudio() runs inside the sound toggle's click.
//
// The hover sound: the engine plays its own (scene.playHover). Without a scene (no WebGL),
// a short synthesised note plays here instead (WebAudio, no files), on the same just-tuned
// D major pentatonic as the engine's notes and the music.
//
// The music (music/ambient.js, from music/score.js) follows the Sound setting: setMusic(on).
// It plays on this module's AudioContext, the one unlockAudio() makes inside the click, and
// for a moment under each hover note it dips 2 dB, and 6 dB more around the notes' own band,
// so the note sits on top.
import { HOME_GLOBAL } from '../../contract.mjs';

/** localStorage key for the sound preference: 'on' or 'off'. */
export const SOUND_KEY = 'rz:sound';
/** Play the app's own hover note when the scene has no hover sound of its own. */
export const APP_HOVER_SOUND = true;

/** D5 in Hz, the root of every hover note (engine/audio/tuning.js, music/score.js; tests/music.test.mjs holds the three equal). */
export const HOVER_ROOT_HZ = 587.33;
/**
 * Just ratios over D5 for stones 1..7: D5 E5 F#5 A5 B5 D6 E6, a pentatonic run (a sweep
 * reads as a phrase) on pitches the music plays, so it never rubs against it.
 */
export const HOVER_RATIOS = Object.freeze([1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4]);
const HOVER_GAP_MS = 70;

/** @type {AudioContext | null} */
let context = null;
let lastHover = 0;
/** @type {(() => void) | null} */
let disarm = null;
/** @type {import('../music/ambient.js').AmbientMusic | null} */
let music = null;
/** @type {Promise<typeof import('../music/ambient.js')> | null} */
let musicModule = null;
let musicWanted = false;

/** @param {boolean} on */
export function storeSound(on) {
  try {
    globalThis.localStorage?.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode or storage disabled: the choice lasts for this page only.
  }
}

/**
 * Creates or resumes the app's AudioContext. Call it only inside a user gesture.
 * @returns {AudioContext | null}
 */
export function unlockAudio() {
  const g = /** @type {any} */ (globalThis);
  const Context = g.AudioContext || g.webkitAudioContext;
  if (!Context) return null;
  // iOS Safari puts WebAudio in the 'ambient' audio session, which the ringer switch
  // silences: with the switch on, Sound would read on and play nothing. This runs only when
  // the visitor asks for sound, so ask for 'playback' (Safari 16.4 and later; elsewhere
  // navigator.audioSession is absent). Like any media playback, it may pause other apps'
  // audio.
  try {
    const session = g.navigator?.audioSession;
    if (session && 'type' in session && session.type !== 'playback') session.type = 'playback';
  } catch {
    // An older Safari: the ringer switch still applies.
  }
  try {
    context ||= new Context();
    if (context.state !== 'running') context.resume().catch(() => {});
    // A one-sample silent buffer started inside the gesture; older iOS Safari needs it.
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, 1, context.sampleRate);
    source.connect(context.destination);
    source.start(0);
  } catch {
    return null;
  }
  return context;
}

/**
 * Runs `onGesture` (after unlocking audio) on the next user gesture, once.
 * @param {() => void} [onGesture]
 */
export function armUnlock(onGesture) {
  if (disarm || typeof window === 'undefined') return;
  const events = ['pointerup', 'keydown', 'click'];
  /** @param {Event} event */
  const handler = event => {
    if (event.type === 'keydown' && /** @type {KeyboardEvent} */ (event).key === 'Escape') return;
    disarm?.();
    unlockAudio();
    onGesture?.();
  };
  for (const name of events) window.addEventListener(name, handler, { capture: true, passive: true });
  disarm = () => {
    for (const name of events) window.removeEventListener(name, handler, { capture: true });
    disarm = null;
  };
}

/** @returns {boolean} */
function soundOn() {
  const api = /** @type {any} */ (globalThis)[HOME_GLOBAL];
  return !!api?.sound;
}

/**
 * The music on (fading in over 2 s) or off (fading out over 1.5 s). Its code loads
 * on the first "on" (a small chunk of its own; the context is already unlocked by then). It
 * needs the AudioContext unlockAudio() makes inside a gesture; if sound was turned on some
 * other way first (window.__home.setSound outside a gesture), the music waits for the next
 * gesture.
 * @param {boolean} on
 */
export function setMusic(on) {
  musicWanted = on;
  if (!on) {
    music?.stop();
    return;
  }
  if (!context) {
    armUnlock(() => {
      if (soundOn()) setMusic(true);
    });
    return;
  }
  const ctx = context;
  musicModule ||= import('../music/ambient.js');
  musicModule.then(({ createMusic }) => {
    // Sound may have gone off while the code loaded.
    if (!musicWanted) return;
    music ||= createMusic({ context: ctx });
    music.play();
  }).catch(() => {
    // Audio is a nicety; never let it break the page. A later "on" tries again.
    musicModule = null;
  });
}

/** Stops the music at once (a 50 ms fade) and frees its nodes. */
export function disposeMusic() {
  musicWanted = false;
  music?.dispose();
  music = null;
}

/**
 * The stones' hover sound, when sound is on.
 * @param {number} index stone index, 0..6
 * @param {any} [scene] the live scene, when there is one (the caller passes it: this module imports nothing that
 *   needs an install, so the root tests can load it on a machine with no node_modules)
 */
export function playHover(index, scene = null) {
  if (!soundOn()) return;
  const now = Date.now();
  if (now - lastHover < HOVER_GAP_MS) return;
  lastHover = now;
  // The music makes room for the note (a short dip, never louder).
  music?.duck();
  if (scene && typeof scene.playHover === 'function') {
    try {
      scene.playHover(index);
    } catch {
      // The engine's sound is optional.
    }
    return;
  }
  if (!APP_HOVER_SOUND || !context || context.state !== 'running') return;
  try {
    const t = context.currentTime;
    const frequency = HOVER_ROOT_HZ * HOVER_RATIOS[Math.max(0, Math.min(HOVER_RATIOS.length - 1, index | 0))];
    const tone = context.createOscillator();
    const overtone = context.createOscillator();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(frequency, t);
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(frequency * 2, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.045, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    const overtoneGain = context.createGain();
    overtoneGain.gain.setValueAtTime(0.18, t);
    tone.connect(gain);
    overtone.connect(overtoneGain).connect(gain);
    gain.connect(filter).connect(context.destination);
    tone.start(t);
    overtone.start(t);
    tone.stop(t + 0.36);
    overtone.stop(t + 0.36);
  } catch {
    // Audio is a nicety; never let it break the page.
  }
}
