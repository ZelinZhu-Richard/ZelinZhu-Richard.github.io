// The telephone's bell: two small brass gongs with a clapper between them, made in code, so there is no sound file.
// library.js says when it rings (the receiver shakes to the same beat); commonplace.js lets it sound, after a press or a key.

/** One ring is brr-brr, then a rest. every: seconds from one ring to the next. on: when the clapper is going. */
export const RING = { every: 3, on: [[0, 0.4], [0.6, 1]] };
/** Is the clapper going, t seconds after a ring began? */
export const strikes = t => RING.on.some(([from, to]) => t >= from && t < to);

const TAIL = 1.3; const BEATS = 24;
// Each gong: pitch in Hz, then its modes as [times the pitch, loudness, seconds to fade by 1/e]. The pairs a few cents apart are the shimmer.
const GONGS = [932, 1108]; const MODES = [[1, 1, 0.24], [1.004, 0.55, 0.21], [2.71, 0.5, 0.17], [2.722, 0.26, 0.15], [5.18, 0.16, 0.06], [8.3, 0.06, 0.02]];

/** One ring as samples from -1 to 1. */
export function ringSamples(rate) {
  const gongs = GONGS.map(pitch => {
    const one = new Float32Array(Math.ceil(rate * TAIL));
    for (const [times, loud, fade] of MODES) { const w = (2 * Math.PI * pitch * times) / rate; for (let i = 0; i < one.length; i++) one[i] += loud * Math.sin(w * i) * Math.exp(-i / (rate * fade)); }
    for (let i = 0; i < rate * 0.0015; i++) one[i] *= i / (rate * 0.0015);
    return one;
  });
  const out = new Float32Array(Math.ceil(rate * (RING.on.at(-1)[1] + TAIL))); let n = 0;
  for (const [from, to] of RING.on) for (let t = from; t < to - 1e-6; t += 1 / BEATS, n++) { const at = Math.round(t * rate); const one = gongs[n % 2]; const force = 0.86 + 0.14 * Math.sin(n * 2.4); for (let i = 0; i < one.length && at + i < out.length; i++) out[at + i] += one[i] * force; }
  let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v)); const end = rate * 0.2;
  for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, (out.length - 1 - i) / end) / peak;
  return out;
}

const LOUDEST = 0.26;

/** The bell as something to hear. It is silent until unlock() has run inside a press or a key, as browsers ask. */
export function createBell(win) {
  const Context = win.AudioContext || win.webkitAudioContext; let context = null; let buffer = null; let now = null; let muted = false;
  function hush() { if (!now) return; const { source, gain } = now; now = null; const t = context.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(0, t, 0.045); source.stop(t + 0.35); }
  const pitch = (near, within) => (within ? 1300 : 2600 + 2600 * near);
  return {
    able: Boolean(Context),
    unlock() { if (!Context || muted || context?.state === 'running' || win.navigator.userActivation?.isActive === false) return; try { context ||= new Context(); context.resume().catch(() => {}); } catch { context = null; } },
    /** near: 0 far to 1 beside it. pan: -1 left to 1 right. within: heard through the doors. */
    ring({ near = 1, pan = 0, within = false } = {}) {
      if (!context || muted) return; hush();
      if (!buffer) { const samples = ringSamples(context.sampleRate); buffer = context.createBuffer(1, samples.length, context.sampleRate); buffer.copyToChannel(samples, 0); }
      const source = context.createBufferSource(); const tone = context.createBiquadFilter(); const gain = context.createGain(); const side = context.createStereoPanner?.();
      source.buffer = buffer; tone.type = 'lowpass'; tone.frequency.value = pitch(near, within); gain.gain.value = LOUDEST * near; source.connect(tone).connect(gain);
      if (side) { side.pan.value = pan; gain.connect(side).connect(context.destination); } else gain.connect(context.destination);
      const mine = { source, gain, tone, side }; now = mine; source.onended = () => { source.disconnect(); tone.disconnect(); gain.disconnect(); side?.disconnect(); if (now === mine) now = null; }; source.start();
    },
    /** The same ring, heard from somewhere else as you walk. */
    nearer({ near, pan, within }) { if (!now) return; const t = context.currentTime; now.gain.gain.setTargetAtTime(LOUDEST * near, t, 0.06); now.tone.frequency.setTargetAtTime(pitch(near, within), t, 0.06); now.side?.pan.setTargetAtTime(pan, t, 0.06); },
    hush,
    mute(value) { muted = value; if (value) hush(); },
    /** Nothing sounds from a tab you have left. */
    rest(value) { if (!context) return; if (value) { hush(); context.suspend().catch(() => {}); } else if (!muted) context.resume().catch(() => {}); },
    state: () => ({ context: context?.state || 'none', ringing: Boolean(now), muted }),
  };
}
