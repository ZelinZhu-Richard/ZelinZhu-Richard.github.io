// Dev tool: renders the lo-fi beat offline, in plain node, and measures it. Nobody on the
// team can listen in a browser, so this is how the mix is judged: the same events
// (score.js), the same envelopes and buffers (score.js, sounds.js), and the graph of
// ambient.js rebuilt sample by sample (FM keys, wow, the keys' warmth curve, tremolo, bass
// saturation, the pump, the room by FFT convolution, the master's filters as WebAudio's
// biquads, the intro's low-pass sweep, and its soft clip as WebAudio's WaveShaper). It
// approximates the browser; it is not the browser.
//
//   node scripts/lofi-preview.mjs [--seconds 60] [--rate 44100] [--from 0] [--seed home-lofi] [--out _dev/music/lofi-preview.wav]
//
// It writes a 16-bit stereo WAV (into _dev/, which git ignores) and prints the peak, the
// RMS, the RMS on 400 ms windows, the spectral balance, each part's level (full range and
// through rough laptop and phone speaker models), the tempo found from the onsets, the DC
// offset, and how far each hover note stands out of the ducked music in its own bands.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BAR_S, BUTTERWORTH_Q_DB, INTRO_BARS, MIX, MUSIC_SEED, bassPlan, chokePlan, dbToGain, drumGain, events, introFilterPlan, keysPlans, planValue, pumpPlan } from '../app/music/score.js';
import { BASS_WAVE, SOUND_NAMES, renderSound, softClip, soundOf, warmCurve } from '../app/music/sounds.js';
import { HOVER_NOTES } from '../engine/audio/tuning.js';
import { hoverVoice } from '../engine/audio/voices.js';

const HOME = fileURLToPath(new URL('..', import.meta.url));
const TWO_PI = 2 * Math.PI;
/** As ambient.js: the song starts this long after the fade in (and the LFOs) begin. */
export const LEAD_S = 0.6;

// ---- WebAudio's building blocks, in node ----------------------------------------------

/**
 * WebAudio's biquad coefficients (audio EQ cookbook): lowpass and highpass read Q in dB,
 * peaking reads a plain Q and a gain in dB.
 * @param {number} sr @param {'lowpass' | 'highpass' | 'peaking'} type @param {number} hz @param {number} q @param {number} [gainDb]
 * @returns {[number, number, number, number, number]} b0 b1 b2 a1 a2 (over a0)
 */
function coefficients(sr, type, hz, q, gainDb = 0) {
  const w = TWO_PI * Math.min(hz, sr * 0.49) / sr;
  const cos = Math.cos(w);
  if (type === 'peaking') {
    const A = 10 ** (gainDb / 40);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha / A;
    return [(1 + alpha * A) / a0, -2 * cos / a0, (1 - alpha * A) / a0, -2 * cos / a0, (1 - alpha / A) / a0];
  }
  const alpha = Math.sin(w) / (2 * 10 ** (q / 20));
  const a0 = 1 + alpha;
  const b0 = (type === 'lowpass' ? (1 - cos) / 2 : (1 + cos) / 2) / a0;
  const b1 = (type === 'lowpass' ? 1 - cos : -(1 + cos)) / a0;
  return [b0, b1, b0, -2 * cos / a0, (1 - alpha) / a0];
}

/**
 * WebAudio's biquad, in place. `hz` (and `gainDb`) may be functions of the sample index for
 * an automated filter; their coefficients then follow every 128 samples (a render quantum).
 * @param {Float32Array | Float64Array} x @param {number} sr @param {'lowpass' | 'highpass' | 'peaking'} type
 * @param {number | ((i: number) => number)} hz @param {number} q @param {number | ((i: number) => number)} [gainDb]
 */
export function biquad(x, sr, type, hz, q, gainDb = 0) {
  const moving = typeof hz === 'function' || typeof gainDb === 'function';
  const at = (/** @type {number} */ i) => coefficients(sr, type, typeof hz === 'function' ? hz(i) : hz, q, typeof gainDb === 'function' ? gainDb(i) : gainDb);
  let [b0, b1, b2, a1, a2] = at(0);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    if (moving && i % 128 === 0) [b0, b1, b2, a1, a2] = at(i);
    const v = x[i];
    const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}

/** WebAudio's WaveShaper (no oversampling): the curve read with linear interpolation, ends held. @param {Float32Array | Float64Array} x @param {Float32Array} curve */
export function shape(x, curve) {
  const last = curve.length - 1;
  for (let i = 0; i < x.length; i++) {
    const v = (last / 2) * (x[i] + 1);
    if (v <= 0) x[i] = curve[0];
    else if (v >= last) x[i] = curve[last];
    else {
      const k = Math.floor(v), f = v - k;
      x[i] = (1 - f) * curve[k] + f * curve[k + 1];
    }
  }
  return x;
}

/** A plan read forward in time: each call's t must not be earlier than the last. @param {import('../app/music/score.js').Plan} plan */
function sampler(plan) {
  let i = 1;
  return (/** @type {number} */ t) => {
    if (t <= plan[0][0]) return plan[0][1];
    while (i < plan.length && t > plan[i][0]) i++;
    if (i >= plan.length) return plan[plan.length - 1][1];
    const [t1, v1, kind] = plan[i];
    const [t0, v0] = plan[i - 1];
    const f = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
    return kind === 'exp' && v0 > 0 && v1 > 0 ? v0 * (v1 / v0) ** f : v0 + (v1 - v0) * f;
  };
}

/** In-place iterative radix-2 FFT. @param {Float64Array} re @param {Float64Array} im @param {boolean} inverse */
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** x convolved with h (overlap-add by FFT), the length of x. @param {Float32Array | Float64Array} x @param {Float32Array} h */
export function convolve(x, h) {
  const block = 1 << 15;
  let size = 1;
  while (size < block + h.length - 1) size <<= 1;
  const hr = new Float64Array(size), hi = new Float64Array(size);
  hr.set(h);
  fft(hr, hi);
  const out = new Float64Array(x.length + size);
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let start = 0; start < x.length; start += block) {
    re.fill(0); im.fill(0);
    const end = Math.min(x.length, start + block);
    let any = false;
    for (let i = start; i < end; i++) { re[i - start] = x[i]; if (x[i] !== 0) any = true; }
    if (!any) continue;
    fft(re, im);
    for (let k = 0; k < size; k++) {
      const r = re[k] * hr[k] - im[k] * hi[k];
      im[k] = re[k] * hi[k] + im[k] * hr[k];
      re[k] = r;
    }
    fft(re, im, true);
    for (let i = 0; i < size; i++) out[start + i] += re[i];
  }
  return out.subarray(0, x.length);
}

// ---- the render -----------------------------------------------------------------------

/**
 * Renders `seconds` of the piece from song time `from`, as ambient.js would play it.
 * @param {{ seconds?: number, sampleRate?: number, from?: number, seed?: number | string, fadeIn?: boolean }} [options]
 *   fadeIn: the master's fade in from a press of Sound (default: when rendering from the top).
 * @returns {{ left: Float32Array, right: Float32Array, sampleRate: number, from: number, stems: Record<string, Float32Array>, clipping: { inputPeakDb: number, overOneDb: number } }}
 *   stems: each part as it reaches the master (mono, (L + R) / 2), for the mix numbers.
 */
export function renderLofi({ seconds = 60, sampleRate = 44100, from = 0, seed = MUSIC_SEED, fadeIn = from === 0 } = {}) {
  const sr = sampleRate;
  const n = Math.round(seconds * sr);
  /** Song time at sample i. */
  const at = (/** @type {number} */ i) => from + i / sr;
  const sounds = Object.fromEntries(SOUND_NAMES.map(name => [name, renderSound(name, sr, seed)]));
  const evs = events(Math.max(0, from - 4), from + seconds, seed);

  // The LFOs start with the press of Sound, LEAD_S before song time 0.
  const wow = new Float64Array(n);
  const pan = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = at(i) + LEAD_S;
    let c = 0;
    for (const { hz, cents } of MIX.wow) c += cents * Math.sin(TWO_PI * hz * t);
    wow[i] = 2 ** (c / 1200);
    pan[i] = MIX.tremolo.depth * Math.sin(TWO_PI * MIX.tremolo.hz * t);
  }
  const wowAt = (/** @type {number} */ i) => (i >= 0 && i < n ? wow[i] : 1);

  const keys = new Float64Array(n);
  const bass = new Float64Array(n);
  const kick = new Float64Array(n);
  const snare = new Float64Array(n);
  const hats = new Float64Array(n);
  const snareSend = new Float64Array(n);
  /** First sample at or after song time t (oscillators start on a frame). @param {number} t */
  const first = t => Math.ceil((t - from) * sr - 1e-9);

  for (const ev of evs) {
    if (ev.part === 'keys') {
      const p = keysPlans(ev);
      const amp = sampler(p.amp), depth = sampler(p.depth), ping = sampler(p.tine);
      const i0 = first(ev.time), i1 = Math.min(n, first(/** @type {[number, number]} */ (p.amp.at(-1))[0]));
      let pc = 0, pm = 0;
      for (let i = i0; i < i1; i++) {
        const t = at(i);
        const w = wowAt(i);
        if (i >= 0) keys[i] += Math.sin(pc) * amp(t);
        const fc = (ev.hz + depth(t) * Math.cos(pm)) * w;
        pc += TWO_PI * fc / sr;
        pm += TWO_PI * ev.hz * w / sr;
      }
      const j1 = Math.min(n, first(/** @type {[number, number]} */ (p.tine.at(-1))[0]));
      let pt = 0;
      for (let i = i0; i < j1; i++) {
        if (i >= 0) keys[i] += Math.sin(pt) * ping(at(i));
        pt += TWO_PI * p.tineHz * wowAt(i) / sr;
      }
      const thump = sounds.thump[0];
      for (let j = 0; ; j++) {
        const pos = j * p.thump.rate;
        const k = Math.floor(pos);
        if (k + 1 >= thump.length) break;
        const i = i0 + j;
        if (i >= n) break;
        if (i >= 0) keys[i] += p.thump.gain * (thump[k] + (pos - k) * (thump[k + 1] - thump[k]));
      }
    } else if (ev.part === 'bass') {
      const env = sampler(bassPlan(ev));
      const plan = bassPlan(ev);
      const i0 = first(ev.time), i1 = Math.min(n, first(/** @type {[number, number]} */ (plan.at(-1))[0]));
      let ph = 0;
      for (let i = i0; i < i1; i++) {
        if (i >= 0) {
          let v = 0;
          for (let k = 1; k < BASS_WAVE.imag.length; k++) v += BASS_WAVE.imag[k] * Math.sin(k * ph);
          bass[i] += v * env(at(i));
        }
        ph += TWO_PI * ev.hz / sr;
      }
    } else {
      const buffer = sounds[soundOf(ev)][0];
      const g = drumGain(ev);
      const choke = chokePlan(ev);
      const level = choke ? sampler(choke) : () => g;
      const bus = ev.part === 'kick' ? kick : ev.part === 'hat' || ev.part === 'open' ? hats : snare;
      const i0 = first(ev.time);
      for (let j = 0; j < buffer.length; j++) {
        const i = i0 + j;
        if (i >= n) break;
        if (i < 0) continue;
        const v = buffer[j] * level(at(i));
        bus[i] += v;
        if (ev.part === 'snare') snareSend[i] += v;
      }
    }
  }

  // Keys bus, its warmth curve, then the tremolo (WebAudio's equal-power pan of a mono input).
  const keysGain = dbToGain(MIX.keys.db);
  for (let i = 0; i < n; i++) keys[i] *= keysGain;
  shape(keys, warmCurve(MIX.keys.warmth));
  const keysL = new Float64Array(n), keysR = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = (pan[i] + 1) / 2;
    const v = keys[i];
    keysL[i] = v * Math.cos(x * Math.PI / 2);
    keysR[i] = v * Math.sin(x * Math.PI / 2);
  }
  // Bass chain: drive, soft saturation, low-pass, level. (Only the browser's 1:1 normalisation
  // is left out: ambient.js asks for none.)
  for (let i = 0; i < n; i++) bass[i] *= MIX.bass.drive;
  shape(bass, softClip(1));
  biquad(bass, sr, 'lowpass', MIX.bass.toneHz, MIX.master.qDb);
  const bassLevel = dbToGain(MIX.bass.db);
  for (let i = 0; i < n; i++) bass[i] *= bassLevel;
  // The room: keys (stereo) and snare (mono, both channels) through the impulse response.
  const keysSend = dbToGain(MIX.reverb.keysDb), snareGain = dbToGain(MIX.reverb.snareDb), roomGain = dbToGain(MIX.reverb.returnDb);
  const room = [0, 1].map(ch => {
    const input = new Float64Array(n);
    const k = ch === 0 ? keysL : keysR;
    for (let i = 0; i < n; i++) input[i] = k[i] * keysSend + snareSend[i] * snareGain;
    const out = convolve(input, sounds.room[ch]);
    for (let i = 0; i < n; i++) out[i] *= roomGain;
    return out;
  });
  // The pump: a dip at each kick, none overlapping the last.
  const pump = new Float64Array(n).fill(1);
  let pumpUntil = -Infinity;
  for (const ev of evs) {
    if (ev.part !== 'kick' || ev.time <= pumpUntil) continue;
    const plan = pumpPlan(ev.time);
    pumpUntil = /** @type {[number, number]} */ (plan.at(-1))[0];
    const value = sampler(plan);
    for (let i = Math.max(0, first(ev.time)); i < Math.min(n, first(pumpUntil)); i++) pump[i] = value(at(i));
  }
  // The vinyl loop, from the press of Sound, faded in over 0.5 s.
  const [vinylL, vinylR] = sounds.vinyl;
  const vinylGain = dbToGain(MIX.vinyl.db);
  const hatL = Math.cos((MIX.hat.pan + 1) / 2 * Math.PI / 2), hatR = Math.sin((MIX.hat.pan + 1) / 2 * Math.PI / 2);

  const left = new Float64Array(n), right = new Float64Array(n);
  const stems = { keys: new Float32Array(n), room: new Float32Array(n), bass: new Float32Array(n), kick: new Float32Array(n), snare: new Float32Array(n), hats: new Float32Array(n), vinyl: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const p = pump[i];
    const since = at(i) + LEAD_S;
    const vpos = Math.floor(since * sr) % vinylL.length;
    const venv = fadeIn ? Math.min(1, Math.max(0, since / MIX.vinyl.fade)) : 1;
    const vl = vinylL[vpos] * vinylGain * venv, vr = vinylR[vpos] * vinylGain * venv;
    const kl = keysL[i] * p, kr = keysR[i] * p;
    const rl = room[0][i] * p, rr = room[1][i] * p;
    const b = bass[i] * p;
    const d = kick[i] + snare[i];
    left[i] = kl + rl + b + d + hats[i] * hatL + vl;
    right[i] = kr + rr + b + d + hats[i] * hatR + vr;
    stems.keys[i] = (kl + kr) / 2;
    stems.room[i] = (rl + rr) / 2;
    stems.bass[i] = b;
    stems.kick[i] = kick[i];
    stems.snare[i] = snare[i];
    stems.hats[i] = hats[i] * (hatL + hatR) / 2;
    stems.vinyl[i] = (vl + vr) / 2;
  }
  // The master: high-pass, warm low-pass (muffled through the intro on a start from the
  // top, as ambient.js schedules it), the hover dip (flat: no hover here), soft clip, fade.
  const clip = softClip(MIX.master.drive);
  /** How hard the soft clip works: its input's peak, and the share of samples it lowers by more than 1 dB. */
  const clipping = { inputPeakDb: -Infinity, overOneDb: 0 };
  const knee = 0.29; // tanh(2x) / 2 is 1 dB under x from |x| = 0.29
  const warmth = fadeIn ? introFilterPlan(from) : [[from, MIX.master.lowpassHz]];
  const warmAt = (/** @type {number} */ i) => planValue(/** @type {any} */ (warmth), at(i));
  for (const ch of [left, right]) {
    biquad(ch, sr, 'highpass', MIX.master.highpassHz, MIX.master.qDb);
    biquad(ch, sr, 'lowpass', warmAt, MIX.master.qDb);
    let peak = 0, over = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; if (a > knee) over++; }
    clipping.inputPeakDb = Math.max(clipping.inputPeakDb, 20 * Math.log10(peak || 1e-12));
    clipping.overOneDb += over / (2 * n);
    shape(ch, clip);
    if (fadeIn) for (let i = 0; i < n; i++) ch[i] *= Math.min(1, Math.max(0, (at(i) + LEAD_S) / MIX.master.fadeIn));
  }
  return { left: Float32Array.from(left), right: Float32Array.from(right), sampleRate: sr, from, stems, clipping };
}

// ---- measurements ---------------------------------------------------------------------

const db = (/** @type {number} */ x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);

/** The spectral bands the mix is judged in (Hz). */
export const BANDS = Object.freeze([[0, 120], [120, 500], [500, 2000], [2000, 6000], [6000, Infinity]]);

/**
 * Power in each band, by Welch's method (4096-point Hann frames, half overlap), as
 * fractions of the total.
 * @param {Float32Array | Float64Array} x @param {number} sr
 */
export function bandShares(x, sr) {
  const size = 4096, hop = 2048;
  const win = new Float64Array(size);
  for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos(TWO_PI * i / size);
  const power = new Float64Array(size / 2);
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let start = 0; start + size <= x.length; start += hop) {
    for (let i = 0; i < size; i++) { re[i] = x[start + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < size / 2; k++) power[k] += re[k] * re[k] + im[k] * im[k];
  }
  const total = power.reduce((a, b) => a + b, 0) || 1;
  return BANDS.map(([lo, hi]) => {
    let sum = 0;
    for (let k = 0; k < size / 2; k++) {
      const hz = k * sr / size;
      if (hz >= lo && hz < hi) sum += power[k];
    }
    return sum / total;
  });
}

/**
 * The tempo from the onsets: spectral flux (log magnitudes, 1024-point frames every
 * 10 ms), its autocorrelation, and the strongest lag between 60 and 170 bpm.
 * @param {Float32Array | Float64Array} x @param {number} sr
 */
export function detectTempo(x, sr) {
  const size = 1024, hop = Math.round(0.01 * sr);
  const win = new Float64Array(size);
  for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos(TWO_PI * i / size);
  const re = new Float64Array(size), im = new Float64Array(size);
  let prev = new Float64Array(size / 2);
  const flux = [];
  for (let start = 0; start + size <= x.length; start += hop) {
    for (let i = 0; i < size; i++) { re[i] = x[start + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const mag = new Float64Array(size / 2);
    let f = 0;
    for (let k = 1; k < size / 2; k++) {
      mag[k] = Math.log1p(1000 * Math.hypot(re[k], im[k]));
      f += Math.max(0, mag[k] - prev[k]);
    }
    flux.push(f);
    prev = mag;
  }
  const mean = flux.reduce((a, b) => a + b, 0) / flux.length;
  const o = flux.map(v => v - mean);
  const frameS = hop / sr;
  const acf = (/** @type {number} */ lag) => { let s = 0; for (let i = lag; i < o.length; i++) s += o[i] * o[i - lag]; return s; };
  let best = 0, bestLag = 0;
  const lo = Math.round(60 / 170 / frameS), hi = Math.round(60 / 60 / frameS);
  const values = [];
  for (let lag = lo; lag <= hi; lag++) values.push(acf(lag));
  values.forEach((v, i) => { if (v > best) { best = v; bestLag = lo + i; } });
  // Parabolic interpolation around the peak.
  const i = bestLag - lo;
  const [a, b, c] = [values[i - 1] ?? values[i], values[i], values[i + 1] ?? values[i]];
  const shift = a - 2 * b + c !== 0 ? 0.5 * (a - c) / (a - 2 * b + c) : 0;
  return 60 / ((bestLag + shift) * frameS);
}

/**
 * Peak, RMS, RMS on 400 ms windows (every 100 ms), DC offset and spectral balance of a
 * stereo signal; `skip` seconds at the start are left out of the windows (the fade in).
 * @param {Float32Array} left @param {Float32Array} right @param {number} sr @param {number} [skip]
 */
export function measure(left, right, sr, skip = 0) {
  let peak = 0, energy = 0, sumL = 0, sumR = 0;
  for (let i = 0; i < left.length; i++) {
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    energy += (left[i] * left[i] + right[i] * right[i]) / 2;
    sumL += left[i]; sumR += right[i];
  }
  const win = Math.round(0.4 * sr), hop = Math.round(0.1 * sr);
  const windows = [];
  for (let a = Math.round(skip * sr); a + win <= left.length; a += hop) {
    let e = 0;
    for (let i = a; i < a + win; i++) e += (left[i] * left[i] + right[i] * right[i]) / 2;
    windows.push(Math.sqrt(e / win));
  }
  windows.sort((a, b) => a - b);
  const mid = new Float32Array(left.length);
  for (let i = 0; i < left.length; i++) mid[i] = (left[i] + right[i]) / 2;
  return {
    peakDb: db(peak),
    rmsDb: db(Math.sqrt(energy / left.length)),
    windowsDb: { quietest: db(windows[0]), median: db(windows[windows.length >> 1]), loudest: db(windows[windows.length - 1]) },
    dc: [sumL / left.length, sumR / left.length],
    bands: bandShares(mid, sr),
    tempo: detectTempo(mid, sr),
  };
}

/** RMS in dBFS. @param {Float32Array} x */
export function rmsDb(x) {
  let e = 0;
  for (let i = 0; i < x.length; i++) e += x[i] * x[i];
  return db(Math.sqrt(e / x.length));
}

/** A 1/3-octave band around `hz`: two second-order high-passes and two low-passes at its edges, on a copy. @param {ArrayLike<number>} x @param {number} sr @param {number} hz */
function thirdOctave(x, sr, hz) {
  const y = Float64Array.from(x);
  for (let k = 0; k < 2; k++) biquad(y, sr, 'highpass', hz * 2 ** (-1 / 6), BUTTERWORTH_Q_DB);
  for (let k = 0; k < 2; k++) biquad(y, sr, 'lowpass', hz * 2 ** (1 / 6), BUTTERWORTH_Q_DB);
  return y;
}

/** Mean square of x[a..b). @param {ArrayLike<number>} x @param {number} a @param {number} b */
function meanSquare(x, a, b) {
  let e = 0;
  for (let i = a; i < b; i++) e += x[i] * x[i];
  return e / Math.max(1, b - a);
}

/**
 * The duck as ambient.js plays it, from a hover note at time 0: the music's gain and the
 * dip filter's gain (dB) at time t, each ramping in over the attack, held, and let go.
 * @param {number} t
 */
export function duckAt(t) {
  const D = MIX.duck;
  const f = t <= 0 ? 0 : t < D.attack ? t / D.attack : t < D.attack + D.hold ? 1 : Math.max(0, 1 - (t - D.attack - D.hold) / D.release);
  return { gain: 1 + (dbToGain(D.db) - 1) * f, dipDb: D.dipDb * f };
}

/**
 * How far each hover note (engine/audio/voices.js, at its own level) stands out of the
 * music under it, roughly as the ear's bands see it: the note's energy in the 1/3-octave
 * band at its fundamental and at its octave over its first 250 ms, against the music's in
 * the same band and window, the music ducked exactly as ambient.js ducks it (the dip
 * ramping in over 6 ms, the peaking filter's gain moving every 128 samples). One value per
 * note, band and position (seconds into the render).
 * @param {{ left: Float32Array, right: Float32Array, sampleRate: number }} render @param {number[]} at
 * @returns {{ name: string, hz: number, fundamental: number[], octave: number[] }[]}
 */
export function hoverMargins(render, at) {
  const sr = render.sampleRate;
  const n = Math.round(0.25 * sr), lead = Math.round(0.05 * sr);
  const mid = new Float64Array(render.left.length);
  for (let i = 0; i < mid.length; i++) mid[i] = (render.left[i] + render.right[i]) / 2;
  const out = HOVER_NOTES.map(note => ({ name: note.name, hz: note.hz, fundamental: /** @type {number[]} */ ([]), octave: /** @type {number[]} */ ([]) }));
  const bands = HOVER_NOTES.flatMap((note, k) => [[k, 'fundamental', note.hz], [k, 'octave', 2 * note.hz]]);
  const hover = bands.map(([k, , hz]) => meanSquare(thirdOctave(hoverVoice(/** @type {number} */ (k), sr), sr, /** @type {number} */ (hz)), 0, n));
  for (const t of at) {
    const a = Math.round(t * sr) - lead;
    if (a < 0 || a + lead + n > mid.length) continue;
    // The music from 50 ms before the note (the filters settle there, undipped), ducked from the note on.
    const seg = mid.slice(a, a + lead + n);
    for (let i = lead; i < seg.length; i++) seg[i] *= duckAt((i - lead) / sr).gain;
    biquad(seg, sr, 'peaking', MIX.duck.dipHz, MIX.duck.dipQ, i => duckAt((i - lead) / sr).dipDb);
    bands.forEach(([k, which, hz], b) => {
      const music = meanSquare(thirdOctave(seg, sr, /** @type {number} */ (hz)), lead, lead + n);
      out[/** @type {number} */ (k)][/** @type {'octave'} */ (which)].push(10 * Math.log10(hover[b] / Math.max(1e-30, music)));
    });
  }
  return out;
}

/** Rough speaker models: second-order high-passes, twice (24 dB per octave). */
export const SPEAKERS = Object.freeze({ laptop: 200, phone: 600 });
/** x through a speaker model, on a copy. @param {ArrayLike<number>} x @param {number} sr @param {number} hz */
export function speaker(x, sr, hz) {
  const y = Float64Array.from(x);
  for (let k = 0; k < 2; k++) biquad(y, sr, 'highpass', hz, BUTTERWORTH_Q_DB);
  return y;
}

/** A 16-bit stereo WAV with triangular dither. @param {Float32Array} left @param {Float32Array} right @param {number} sr */
export function wav(left, right, sr) {
  const n = left.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  let s = 22222;
  const rand = () => { s = (s * 1103515245 + 12345) >>> 0; return s / 4294967296; };
  for (let i = 0; i < n; i++) {
    for (const [ch, x] of [[0, left[i]], [1, right[i]]]) {
      const v = Math.max(-32768, Math.min(32767, Math.round(x * 32767 + rand() - rand())));
      buf.writeInt16LE(v, 44 + i * 4 + ch * 2);
    }
  }
  return buf;
}

// ---- the command ----------------------------------------------------------------------

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {Record<string, string>} */
  const out = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1];
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const seconds = Number(args.seconds ?? 60);
  const sampleRate = Number(args.rate ?? 44100);
  const from = Number(args.from ?? 0);
  const seed = args.seed ?? MUSIC_SEED;
  const out = resolve(HOME, args.out ?? '_dev/music/lofi-preview.wav');
  const started = Date.now();
  const render = renderLofi({ seconds, sampleRate, from, seed });
  const took = (Date.now() - started) / 1000;
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, wav(render.left, render.right, sampleRate));

  const f = (/** @type {number} */ x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : String(x));
  const intro = from === 0 ? INTRO_BARS * BAR_S : 0;
  const all = measure(render.left, render.right, sampleRate, from === 0 ? MIX.master.fadeIn : 0);
  const body = measure(render.left.subarray(Math.round(intro * sampleRate)), render.right.subarray(Math.round(intro * sampleRate)), sampleRate);
  const names = ['< 120 Hz', '120-500', '500-2k', '2k-6k', '> 6 kHz'];
  const lines = [
    `Rendered ${seconds} s of the lo-fi beat (seed ${seed}, song time ${from} s on) at ${sampleRate} Hz in ${f(took)} s -> ${out}`,
    `Peak ${f(all.peakDb, 2)} dBFS   RMS ${f(all.rmsDb)} dBFS   DC ${all.dc.map(v => v.toExponential(1)).join(' / ')}`,
    `RMS on 400 ms windows${from === 0 ? ' (after the 2 s fade in)' : ''}: median ${f(all.windowsDb.median)}, loudest ${f(all.windowsDb.loudest)}, quietest ${f(all.windowsDb.quietest)} dBFS`,
    from === 0 ? `  after the intro (from ${f(intro, 2)} s): median ${f(body.windowsDb.median)}, loudest ${f(body.windowsDb.loudest)}, quietest ${f(body.windowsDb.quietest)} dBFS, RMS ${f(body.rmsDb)}` : '',
    `Spectral balance (share of power): ${body.bands.map((share, i) => `${names[i]} ${f(100 * share)} %`).join('   ')}`,
    `Tempo from onsets: ${f(body.tempo, 1)} bpm (score: 76)`,
    `Soft clip: input peak ${f(render.clipping.inputPeakDb, 2)} dBFS, ${f(100 * render.clipping.overOneDb, 3)} % of samples lowered by more than 1 dB`,
    `Parts at the master's input (RMS dBFS, after the intro): ${Object.entries(render.stems).map(([name, x]) => `${name} ${f(rmsDb(x.subarray(Math.round(intro * sampleRate))))}`).join('   ')}`,
    `Parts by band (dB, after the intro):`,
    ...Object.entries(render.stems).map(([name, x]) => {
      const sub = x.subarray(Math.round(intro * sampleRate));
      const shares = bandShares(sub, sampleRate);
      const level = 10 * Math.log10(sub.reduce((a, v) => a + v * v, 0) / sub.length);
      return `  ${name.padEnd(6)} ${shares.map((s, i) => `${names[i]} ${f(level + 10 * Math.log10(s || 1e-30))}`).join('   ')}`;
    }),
  ];
  // Small speakers: each part, and the whole, through the laptop and phone models.
  const skip = Math.round(intro * sampleRate);
  const mid = Float64Array.from(render.left.subarray(skip), (v, i) => (v + render.right[skip + i]) / 2);
  const dbOf = (/** @type {ArrayLike<number>} */ x) => 10 * Math.log10(meanSquare(x, 0, x.length) || 1e-30);
  for (const [name, hz] of Object.entries(SPEAKERS)) {
    const parts = Object.entries(render.stems).filter(([k]) => k !== 'vinyl').map(([k, x]) => [k, meanSquare(speaker(x.subarray(skip), sampleRate, hz), 0, x.length - skip)]);
    const total = parts.reduce((a, [, e]) => a + /** @type {number} */ (e), 0);
    lines.push(`On a ${name} model (24 dB/oct under ${hz} Hz): output RMS ${f(dbOf(speaker(mid, sampleRate, hz)))} dBFS (full range ${f(dbOf(mid))}); share by part ${parts.map(([k, e]) => `${k} ${f(100 * /** @type {number} */ (e) / total, 0)} %`).join(', ')}`);
  }
  const at = [];
  for (let t = Math.max(intro + 0.5, 1); t < seconds - 0.4; t += 0.25) at.push(t);
  if (at.length) {
    const quant = (/** @type {number[]} */ v, /** @type {number} */ q) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; };
    const stat = (/** @type {number[]} */ v) => `median ${f(quant(v, 0.5))}, p10 ${f(quant(v, 0.1))}, under the music ${f(100 * v.filter(m => m < 0).length / v.length, 0)} %`;
    lines.push(`Each hover note over the ducked music (${MIX.duck.db} dB, and ${MIX.duck.dipDb} dB around ${MIX.duck.dipHz} Hz, in ${1000 * MIX.duck.attack} ms), 1/3-octave bands, first 250 ms, ${at.length} places:`);
    for (const note of hoverMargins(render, at)) lines.push(`  ${note.name.padEnd(3)} at ${f(note.hz, 0)} Hz: ${stat(note.fundamental)};  at ${f(2 * note.hz, 0)} Hz: ${stat(note.octave)}`);
  }
  console.log(lines.filter(Boolean).join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
