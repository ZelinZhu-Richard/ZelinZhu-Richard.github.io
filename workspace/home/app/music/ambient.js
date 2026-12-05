// The ambient music, played live from score.js with WebAudio. No audio files. It is a lo-fi
// beat whose every voice is an oscillator or a buffer that sounds.js renders in code.
// Browser globals are read only through createMusic()'s options, so node can drive it with
// fakes.
//
//   keys notes (FM pair + tine + hammer) -> keys bus -> warmth -> tremolo (auto-pan) -> pump
//                                                              \-> room send -> room -> pump
//   bass notes -> drive -> saturation -> low-pass -> level ------------------------------> pump
//   pump (dips under each kick) ----------------------------------------------------------\
//   kick, snare, rim -> drums (snare also -> room send) -----------------------------------+-> music
//   hats -> slightly right ----------------------------------------------------------------+
//   vinyl loop (hiss and crackle) --------------------------------------------------------/
//   music -> high-pass 32 Hz -> warm low-pass (1.6 kHz in the intro, then 5.2 kHz)
//         -> hover dip (a peaking filter, flat until a hover note) -> soft clip
//         -> master (fades) -> duck (dips for a hover note) -> out
//   wow: two slow LFOs on every keys oscillator's detune (tape drift)
//
// Rules:
// - It plays on an AudioContext the caller made inside a user gesture; it never makes one.
// - Every gain moves by ramps from the value it already has, and every voice stops only
//   once its own envelope or the master is at zero, so nothing clicks. That holds for any
//   run of presses: a press on during a fade out hurries that fade to zero (within 0.2 s)
//   and stops every voice there, then fades in; a stop while a start is still waiting
//   keeps the fade out, and the voices that were waiting never sound.
// - A look-ahead scheduler puts every note and hit on the audio clock up to 2 s ahead,
//   never closer to now than 40 ms. A late timer (a busy or throttled tab) never bunches:
//   a drum hit that would move more than 30 ms and a note that would move more than
//   100 ms are skipped.
// - The fixed graph is built once (30 nodes). A keys note is 4 nodes, its tine 2 and its
//   hammer 2 (both gone within 0.35 s), a bass note 2, a drum hit 2; each is disconnected
//   when it ends, and every keys oscillator is unhooked from the wow LFOs.
// - The buffers are rendered after the click, one slice of work per task (the vinyl in
//   about twenty), so no task blocks for long.
// - The output's peak never passes the soft clip's ceiling (-6.3 dBFS): only gains of at
//   most 1 follow it.
// - Hidden tab: it fades out and stops; visible again, it comes back if it was on.
// - play(), stop(), duck() and dispose() are safe in any order; after dispose() all are no-ops.
import { BAR_S, DRUM_PARTS, MIX, MUSIC_SEED, bassPlan, chokePlan, dbToGain, drumGain, events, introFilterPlan, keysPlans, pumpPlan } from './score.js';
import { BASS_WAVE, COSINE_WAVE, SOUND_NAMES, softClip, soundOf, soundSteps, warmCurve } from './sounds.js';

/** Scheduler period (ms) and how far ahead it schedules (s). */
const TICK_MS = 250;
const HORIZON_S = 2;
/** How far a late drum hit and a late note may move and still sound (s); later ones are skipped. */
const LATE_DRUM_S = 0.03;
const LATE_NOTE_S = 0.1;
/** Nothing is scheduled closer to now than this (s): an output that renders ahead of currentTime (Android, Bluetooth) still gets every attack. */
const SAFETY_S = 0.04;
/** The song starts this long after its fade in begins (s), so the first chord is heard. */
const LEAD_S = 0.6;
/** A press on during a fade out hurries it to zero within this (s). */
const REFADE_S = 0.2;
/** dispose() fades the master over this (s). */
const DISPOSE_FADE_S = 0.05;
/** After a fade out, the context suspends this much later (ms), unless the music came back. */
const SUSPEND_AFTER_MS = 300;
/** A guard far above the score's budget (tests/music.test.mjs): past it, new notes are dropped. */
const MAX_VOICES = 64;
const DRUMS = new Set(DRUM_PARTS);

/**
 * @typedef {{
 *   play(): void,
 *   stop(): void,
 *   duck(): void,
 *   readonly playing: boolean,
 *   readonly wanted: boolean,
 *   stats(): { playing: boolean, wanted: boolean, voices: number, nodes: number, song: number },
 *   dispose(): void,
 * }} AmbientMusic
 *
 * @typedef {{
 *   context: BaseAudioContext & { resume?: () => Promise<void>, suspend?: () => Promise<void> },
 *   document?: { visibilityState?: string, addEventListener?: Function, removeEventListener?: Function } | null,
 *   setTimer?: (fn: () => void, ms: number) => any,
 *   clearTimer?: (id: any) => void,
 *   seed?: number | string,
 *   suspendWhenIdle?: boolean,
 * }} MusicOptions
 *
 * @typedef {{ nodes: AudioNode[], sources: AudioScheduledSourceNode[], links: [AudioNode, AudioParam][], end: number }} Voice
 * @typedef {import('./score.js').Plan} Plan
 */

/**
 * @param {MusicOptions} options
 *   context: the AudioContext to play on (made and resumed by the caller inside a gesture).
 *   document: for the visibility rule (default: globalThis.document).
 *   setTimer, clearTimer: setTimeout-like, for tests (default: the browser's).
 *   seed: the piece's seed (default MUSIC_SEED).
 *   suspendWhenIdle: suspend the context once a fade out has finished (default true).
 * @returns {AmbientMusic}
 */
export function createMusic(options) {
  const ctx = options?.context;
  if (!ctx || typeof ctx.createGain !== 'function') throw new TypeError('createMusic: an AudioContext is required');
  const g = /** @type {any} */ (globalThis);
  const doc = options.document !== undefined ? options.document : g.document || null;
  const setTimer = options.setTimer || ((fn, ms) => g.setTimeout(fn, ms));
  const clearTimer = options.clearTimer || (id => g.clearTimeout(id));
  const seed = options.seed ?? MUSIC_SEED;
  const suspendWhenIdle = options.suspendWhenIdle !== false;

  let wanted = false;
  let running = false;
  let disposed = false;
  let hidden = isHidden();
  /** Bumped on every start and stop, so a stale deferred suspend does nothing. */
  let generation = 0;
  /** @type {any} */
  let timer = null;
  /** @type {ReturnType<typeof build> | null} */
  let graph = null;
  /** Context time of song time 0; the song time the next start picks up from; how far the scheduler has gone. */
  let songOffset = 0;
  let songPos = 0;
  let cursor = 0;
  /** While a start waits for an earlier fade out to finish: the context time its fade in begins. */
  /** @type {number | null} */
  let waitFrom = null;
  /** @type {Set<Voice>} */
  const voices = new Set();
  let liveNodes = 0;
  /** @type {Record<string, AudioBuffer>} */
  const buffers = {};
  /** @type {{ cosine: PeriodicWave, bass: PeriodicWave } | null} */
  let waves = null;
  /** @type {Voice | null} */
  let vinyl = null;
  /** The master's, the duck's and the dip's own automation, so a ramp starts exactly where the param is. */
  /** @type {[number, number][]} */
  let masterPlan = [[0, 0]];
  /** @type {[number, number][]} */
  let duckPlan = [[0, 1]];
  /** @type {[number, number][]} */
  let dipPlan = [[0, 0]];
  /** The pump's last dip ends here (context time); the next starts after it, so they never overlap. */
  let pumpUntil = -Infinity;

  function isHidden() { return !!doc && doc.visibilityState === 'hidden'; }
  function onVisibility() {
    const next = isHidden();
    if (next === hidden) return;
    hidden = next;
    if (hidden) halt(MIX.master.fadeOut);
    else start();
  }
  if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', onVisibility);

  // ---- graph ----------------------------------------------------------------------------

  /** @param {number} value */
  function gain(value) {
    const node = ctx.createGain();
    node.gain.value = value;
    liveNodes++;
    return node;
  }
  /** @param {OscillatorType} type @param {number} hz */
  function osc(type, hz) {
    const node = ctx.createOscillator();
    node.type = type;
    node.frequency.value = hz;
    liveNodes++;
    return node;
  }
  /** @param {PeriodicWave} wave @param {number} hz */
  function custom(wave, hz) {
    const node = ctx.createOscillator();
    node.setPeriodicWave(wave);
    node.frequency.value = hz;
    liveNodes++;
    return node;
  }
  /** @param {BiquadFilterType} type @param {number} hz @param {number} q */
  function filter(type, hz, q) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    liveNodes++;
    return node;
  }
  /** @param {Float32Array} curve */
  function shaper(curve) {
    const node = ctx.createWaveShaper();
    node.curve = /** @type {Float32Array<ArrayBuffer>} */ (curve);
    node.oversample = 'none';
    liveNodes++;
    return node;
  }
  /** @param {number} pan */
  function panner(pan) {
    if (typeof ctx.createStereoPanner !== 'function') return null;
    const node = ctx.createStereoPanner();
    node.pan.value = pan;
    liveNodes++;
    return node;
  }
  /** @param {AudioBuffer} buffer */
  function source(buffer) {
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    liveNodes++;
    return node;
  }
  /** @param {{ real: readonly number[], imag: readonly number[] }} wave */
  function periodic(wave) {
    return ctx.createPeriodicWave(Float32Array.from(wave.real), Float32Array.from(wave.imag), { disableNormalization: true });
  }

  function build() {
    const q = MIX.master.qDb;
    const duck = gain(1);
    duck.connect(ctx.destination);
    const master = gain(0);
    master.connect(duck);
    const clip = shaper(softClip(MIX.master.drive));
    clip.connect(master);
    // The hover dip: a peaking filter, flat (0 dB) until duck() pulls it down. It sits before
    // the clip, so the output's ceiling still holds.
    const dip = filter('peaking', MIX.duck.dipHz, MIX.duck.dipQ);
    dip.gain.value = 0;
    dip.connect(clip);
    const warm = filter('lowpass', MIX.master.lowpassHz, q);
    warm.connect(dip);
    const low = filter('highpass', MIX.master.highpassHz, q);
    low.connect(warm);
    const music = gain(1);
    music.connect(low);
    const pump = gain(1);
    pump.connect(music);

    /** @type {Record<string, AudioNode>} */
    const lfos = {};
    const t = ctx.currentTime;
    // Keys, through the suitcase's preamp (a touch of even harmonics) and its stereo tremolo.
    const keys = gain(dbToGain(MIX.keys.db));
    const keysWarm = shaper(warmCurve(MIX.keys.warmth));
    keys.connect(keysWarm);
    const pan = panner(0);
    let keysOut = /** @type {AudioNode} */ (keysWarm);
    if (pan) {
      const lfo = osc('sine', MIX.tremolo.hz);
      const depth = gain(MIX.tremolo.depth);
      lfo.connect(depth);
      depth.connect(pan.pan);
      keysWarm.connect(pan);
      keysOut = pan;
      lfo.start(t);
      Object.assign(lfos, { tremolo: lfo, tremoloDepth: depth, pan });
    }
    keysOut.connect(pump);
    // Tape wow: the sum of two slow sines, in cents, on every keys oscillator's detune.
    const wow = gain(1);
    MIX.wow.forEach(({ hz, cents }, i) => {
      const lfo = osc('sine', hz);
      const depth = gain(cents);
      lfo.connect(depth);
      depth.connect(wow);
      lfo.start(t);
      lfos[`wow${i}`] = lfo;
      lfos[`wowDepth${i}`] = depth;
    });
    // The room (keys and snare).
    const room = ctx.createConvolver();
    liveNodes++;
    room.normalize = false;
    const keysSend = gain(dbToGain(MIX.reverb.keysDb));
    const snareSend = gain(dbToGain(MIX.reverb.snareDb));
    const roomOut = gain(dbToGain(MIX.reverb.returnDb));
    keysOut.connect(keysSend);
    keysSend.connect(room);
    snareSend.connect(room);
    room.connect(roomOut);
    roomOut.connect(pump);
    // Bass: driven into a soft saturation, its top rolled off.
    const bassIn = gain(MIX.bass.drive);
    const bassClip = shaper(softClip(1));
    const bassTone = filter('lowpass', MIX.bass.toneHz, q);
    const bassOut = gain(dbToGain(MIX.bass.db));
    bassIn.connect(bassClip);
    bassClip.connect(bassTone);
    bassTone.connect(bassOut);
    bassOut.connect(pump);
    // Drums, hats a little to the right, the record under everything.
    const drums = gain(1);
    drums.connect(music);
    const hats = gain(1);
    const hatPan = panner(MIX.hat.pan);
    if (hatPan) {
      hats.connect(hatPan);
      hatPan.connect(music);
    } else hats.connect(music);
    const vinylBus = gain(dbToGain(MIX.vinyl.db));
    vinylBus.connect(music);

    waves = { cosine: periodic(COSINE_WAVE), bass: periodic(BASS_WAVE) };

    // The buffers take a few milliseconds each (more on a slow phone): render them after the
    // click, one slice of work per task, the keys' hammer first. The keys play alone for the
    // first two bars, so the drums are ready long before they come in.
    let next = 0;
    /** @type {{ name: string, job: Generator<void, Float32Array[], void> } | null} */
    let work = null;
    const renderNext = () => {
      if (disposed) return;
      if (!work) {
        const name = SOUND_NAMES[next++];
        if (!name) return;
        work = { name, job: soundSteps(name, ctx.sampleRate, seed) };
      }
      const { name, job } = work;
      try {
        const step = job.next();
        if (step.done) {
          work = null;
          const buffer = toBuffer(step.value);
          if (name === 'room') room.buffer = buffer;
          else buffers[name] = buffer;
          if (name === 'vinyl' && running) startVinyl(Math.max(ctx.currentTime + SAFETY_S, waitFrom ?? 0));
        }
      } catch {
        work = null; // that sound stays silent
      }
      setTimer(renderNext, 0);
    };
    setTimer(renderNext, 0);
    return { duck, master, clip, dip, warm, low, music, pump, keys, keysWarm, wow, room, keysSend, snareSend, roomOut, bassIn, bassClip, bassTone, bassOut, drums, hats, ...(hatPan ? { hatPan } : {}), vinylBus, ...lfos };
  }

  /** @param {Float32Array[]} channels */
  function toBuffer(channels) {
    const buffer = ctx.createBuffer(channels.length, channels[0].length, ctx.sampleRate);
    channels.forEach((data, i) => {
      if (typeof buffer.copyToChannel === 'function') buffer.copyToChannel(/** @type {Float32Array<ArrayBuffer>} */ (data), i);
      else buffer.getChannelData(i).set(data);
    });
    return buffer;
  }

  // ---- automation -----------------------------------------------------------------------

  /**
   * Applies a score plan (song time) to a param on the audio clock.
   * @param {AudioParam} param @param {Plan} plan
   */
  function apply(param, plan) {
    plan.forEach(([t, v, kind], i) => {
      const at = songOffset + t;
      if (i === 0) param.setValueAtTime(v, at);
      else if (kind === 'exp') param.exponentialRampToValueAtTime(v, at);
      else param.linearRampToValueAtTime(v, at);
    });
  }

  /** A linear plan's value at context time t. @param {[number, number][]} plan @param {number} t */
  function linearAt(plan, t) {
    let value = plan[0][1];
    for (let i = 0; i < plan.length; i++) {
      const [t1, v1] = plan[i];
      if (t >= t1) { value = v1; continue; }
      if (i === 0) return value;
      const [t0, v0] = plan[i - 1];
      return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
    }
    return value;
  }

  /**
   * Ramps the master from where it is now to `target` over `seconds`, or, with `from`,
   * from silence at that later time (a start that waits for a fade out to finish).
   * @param {number} target @param {number} seconds @param {number} [from]
   */
  function fadeMaster(target, seconds, from) {
    if (!graph) return;
    const param = graph.master.gain;
    try {
      if (from === undefined) {
        const t = ctx.currentTime;
        const value = linearAt(masterPlan, t);
        param.cancelScheduledValues(t);
        param.setValueAtTime(value, t);
        param.linearRampToValueAtTime(target, t + seconds);
        masterPlan = [[t, value], [t + seconds, target]];
      } else {
        param.setValueAtTime(0, from);
        param.linearRampToValueAtTime(target, from + seconds);
        masterPlan = [...masterPlan.filter(([t]) => t < from), [from, 0], [from + seconds, target]];
      }
    } catch { /* a closed context */ }
  }

  /** Drops the master's fade in from `from` on, keeping the fade out before it. @param {number} from */
  function dropFadeIn(from) {
    if (!graph) return;
    try { graph.master.gain.cancelScheduledValues(from); } catch { /* a closed context */ }
    masterPlan = masterPlan.filter(([t]) => t < from);
  }

  /**
   * The warm low-pass for a start at context time `at` (the master is at zero there):
   * muffled through the intro and opening as the beat comes in, or open at once.
   * @param {number} at @param {number} pos the song time the start plays from
   */
  function setWarmth(at, pos) {
    if (!graph) return;
    const param = graph.warm.frequency;
    try {
      param.cancelScheduledValues(at);
      const plan = introFilterPlan(pos);
      plan.forEach(([t, hz, kind], i) => {
        const when = Math.max(at, songOffset + t);
        if (i === 0) param.setValueAtTime(hz, at);
        else if (kind === 'exp') param.exponentialRampToValueAtTime(hz, when);
        else param.setValueAtTime(hz, when);
      });
    } catch { /* the filter stays where it is */ }
  }

  /**
   * Dips a param from where it is to `low` over the duck's attack, holds, and brings it back
   * to `rest`; returns the new plan.
   * @param {AudioParam} param @param {[number, number][]} plan @param {number} low @param {number} rest
   * @returns {[number, number][]}
   */
  function dipParam(param, plan, low, rest) {
    const D = MIX.duck;
    const t = ctx.currentTime;
    const value = linearAt(plan, t);
    const a = t + D.attack, h = a + D.hold, r = h + D.release;
    try {
      param.cancelScheduledValues(t);
      param.setValueAtTime(value, t);
      param.linearRampToValueAtTime(low, a);
      param.linearRampToValueAtTime(low, h);
      param.linearRampToValueAtTime(rest, r);
    } catch { return plan; /* a closed context */ }
    return [[t, value], [a, low], [h, low], [r, rest]];
  }

  /** The sidechain dip for a kick at context time t, unless the last one is still running. @param {number} t */
  function pumpAt(t) {
    if (!graph || t <= pumpUntil) return;
    try {
      apply(graph.pump.gain, pumpPlan(t - songOffset));
      pumpUntil = t + MIX.pump.attack + MIX.pump.release;
    } catch { /* no pump this time */ }
  }

  // ---- voices ---------------------------------------------------------------------------

  /** @param {Voice} voice */
  function retire(voice) {
    if (!voices.delete(voice)) return;
    for (const [from, param] of voice.links) {
      try { from.disconnect(param); } catch { /* already gone */ }
    }
    for (const node of voice.nodes) {
      try { node.disconnect(); } catch { /* already gone */ }
    }
    liveNodes -= voice.nodes.length;
  }

  /** @param {Voice} voice @param {[AudioScheduledSourceNode, number][]} starts each source and when it starts */
  function launch(voice, starts) {
    voices.add(voice);
    starts[0][0].onended = () => retire(voice);
    for (const [src, when] of starts) {
      src.start(when);
      if (Number.isFinite(voice.end)) src.stop(voice.end);
    }
  }

  /** Moves every voice's stop to `end` at the latest (the master is at zero there). @param {number} end */
  function stopAllBy(end) {
    for (const voice of voices) {
      voice.end = Math.min(voice.end, end);
      for (const src of voice.sources) {
        try { src.stop(voice.end); } catch { /* already stopped */ }
      }
    }
  }

  /** One keys note: the FM body, the tine's ping and the hammer. @param {import('./score.js').KeysEvent} ev */
  function startKeys(ev) {
    if (!graph || !waves) return;
    const p = keysPlans(ev);
    const t = songOffset + ev.time;
    const { keys, wow } = graph;
    try {
      const carrier = osc('sine', ev.hz);
      const modulator = custom(waves.cosine, ev.hz);
      const depth = gain(0);
      const env = gain(0);
      modulator.connect(depth);
      depth.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(keys);
      wow.connect(carrier.detune);
      wow.connect(modulator.detune);
      apply(depth.gain, p.depth);
      apply(env.gain, p.amp);
      launch({ nodes: [carrier, modulator, depth, env], sources: [carrier, modulator], links: [[wow, carrier.detune], [wow, modulator.detune]], end: songOffset + /** @type {[number, number]} */ (p.amp.at(-1))[0] + 0.02 }, [[carrier, t], [modulator, t]]);

      const tine = osc('sine', p.tineHz);
      const ping = gain(0);
      tine.connect(ping);
      ping.connect(keys);
      wow.connect(tine.detune);
      apply(ping.gain, p.tine);
      launch({ nodes: [tine, ping], sources: [tine], links: [[wow, tine.detune]], end: songOffset + /** @type {[number, number]} */ (p.tine.at(-1))[0] + 0.02 }, [[tine, t]]);

      if (buffers.thump) {
        const hammer = source(buffers.thump);
        hammer.playbackRate.value = p.thump.rate;
        const level = gain(p.thump.gain);
        hammer.connect(level);
        level.connect(keys);
        launch({ nodes: [hammer, level], sources: [hammer], links: [], end: t + buffers.thump.duration / p.thump.rate + 0.02 }, [[hammer, t]]);
      }
    } catch { /* one note fewer */ }
  }

  /** @param {import('./score.js').BassEvent} ev */
  function startBass(ev) {
    if (!graph || !waves) return;
    try {
      const plan = bassPlan(ev);
      const tone = custom(waves.bass, ev.hz);
      const env = gain(0);
      tone.connect(env);
      env.connect(graph.bassIn);
      apply(env.gain, plan);
      launch({ nodes: [tone, env], sources: [tone], links: [], end: songOffset + /** @type {[number, number]} */ (plan.at(-1))[0] + 0.02 }, [[tone, songOffset + ev.time]]);
    } catch { /* one note fewer */ }
  }

  /** @param {import('./score.js').DrumEvent} ev */
  function startDrum(ev) {
    const buffer = buffers[soundOf(ev)];
    if (!graph || !buffer) return;
    try {
      const t = songOffset + ev.time;
      const src = source(buffer);
      const level = gain(drumGain(ev));
      src.connect(level);
      level.connect(ev.part === 'hat' || ev.part === 'open' ? graph.hats : graph.drums);
      if (ev.part === 'snare') level.connect(graph.snareSend);
      const choke = chokePlan(ev);
      if (choke) apply(level.gain, choke);
      const ring = t + buffer.duration;
      const end = (choke ? Math.min(ring, songOffset + /** @type {[number, number]} */ (choke.at(-1))[0]) : ring) + 0.01;
      launch({ nodes: [src, level], sources: [src], links: [], end }, [[src, t]]);
      if (ev.part === 'kick') pumpAt(t);
    } catch { /* one hit fewer */ }
  }

  /** The record's loop, faded in from `at` (context time). @param {number} at */
  function startVinyl(at) {
    if (!graph || !buffers.vinyl || vinyl) return;
    try {
      const src = source(buffers.vinyl);
      src.loop = true;
      const env = gain(0);
      src.connect(env);
      env.connect(graph.vinylBus);
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(1, at + MIX.vinyl.fade);
      /** @type {Voice} */
      const voice = { nodes: [src, env], sources: [src], links: [], end: Infinity };
      vinyl = voice;
      launch(voice, [[src, at]]);
      src.onended = () => {
        if (vinyl === voice) vinyl = null;
        retire(voice);
      };
    } catch { /* no crackle */ }
  }

  /** @param {import('./score.js').MusicEvent} ev @param {number} song the song time now */
  function play(ev, song) {
    if (voices.size >= MAX_VOICES) return;
    const due = song + SAFETY_S;
    let e = ev;
    if (ev.time < due) {
      if (due - ev.time > (DRUMS.has(ev.part) ? LATE_DRUM_S : LATE_NOTE_S)) return;
      e = { ...ev, time: due };
    }
    if (e.part === 'keys') startKeys(e);
    else if (e.part === 'bass') startBass(e);
    else startDrum(e);
  }

  /** Drops voices whose end has long passed (a browser that never fired 'ended'). @param {number} now */
  function sweep(now) {
    for (const voice of [...voices]) if (voice.end < now - 1) retire(voice);
  }

  // ---- scheduler ------------------------------------------------------------------------

  function tick() {
    timer = null;
    if (!running || disposed) return;
    if (ctx.state === 'running') {
      const now = ctx.currentTime;
      const song = now - songOffset;
      const until = song + HORIZON_S;
      // After a long stall, everything more than a second old would be skipped anyway.
      cursor = Math.max(cursor, song - 1);
      if (until > cursor) {
        for (const ev of events(cursor, until, seed)) play(ev, song);
        cursor = until;
      }
      sweep(now);
    } else if (ctx.state === 'suspended') {
      safe(() => ctx.resume?.());
    } else if (ctx.state === 'closed') {
      running = false;
      return;
    }
    timer = setTimer(tick, TICK_MS);
  }

  function start() {
    if (running || disposed || !wanted || hidden) return;
    try {
      graph ||= build();
    } catch {
      graph = null;
      return;
    }
    running = true;
    generation++;
    if (ctx.state !== 'running') safe(() => ctx.resume?.());
    const now = ctx.currentTime;
    sweep(now);
    // If a fade out is still running, hurry it: from where the master is to zero within
    // REFADE_S, every voice stopping there. The fade in begins once it is silent.
    const last = masterPlan[masterPlan.length - 1];
    let quietAt = now;
    if (last[1] === 0 && last[0] > now) {
      const end = Math.min(last[0], now + REFADE_S);
      if (end < last[0]) {
        fadeMaster(0, end - now);
        stopAllBy(end);
        songPos = Math.max(0, Math.min(songPos, end - songOffset));
      }
      quietAt = end + 0.01;
    }
    waitFrom = quietAt === now ? null : quietAt;
    // From the top the first time; after a stop, from the next bar line.
    const pos = Math.ceil(songPos / BAR_S - 1e-9) * BAR_S;
    songOffset = quietAt + LEAD_S - pos;
    cursor = pos;
    setWarmth(quietAt, pos);
    fadeMaster(1, MIX.master.fadeIn, waitFrom ?? undefined);
    startVinyl(quietAt);
    tick();
  }

  /**
   * Fades out over `seconds` and stops every voice when the master reaches zero. A start
   * that is still waiting for an earlier fade out has not sounded yet: that fade is kept
   * (it reaches zero sooner), the fade in after it is dropped, every voice stops where it
   * ends, and the song goes on later from where that earlier stop left it.
   * @param {number} seconds
   */
  function halt(seconds) {
    if (!running) return;
    running = false;
    generation++;
    if (timer !== null) clearTimer(timer);
    timer = null;
    const now = ctx.currentTime;
    let end;
    if (waitFrom !== null && now < waitFrom) {
      dropFadeIn(waitFrom);
      end = Math.max(now, masterPlan[masterPlan.length - 1][0]);
    } else {
      end = now + seconds;
      songPos = Math.max(0, end - songOffset);
      fadeMaster(0, seconds);
    }
    waitFrom = null;
    stopAllBy(end);
    // The record stops with the rest; a start after this makes a new one.
    vinyl = null;
    if (!suspendWhenIdle || disposed) return;
    const mine = generation;
    setTimer(() => {
      if (mine === generation && !running && !disposed && ctx.state === 'running') safe(() => ctx.suspend?.());
    }, (end - now) * 1000 + SUSPEND_AFTER_MS);
  }

  return {
    play() {
      if (disposed) return;
      wanted = true;
      start();
    },
    stop() {
      if (disposed) return;
      wanted = false;
      halt(MIX.master.fadeOut);
    },
    /**
     * The music makes room for a hover note: it dips MIX.duck.db, and MIX.duck.dipDb more
     * around the hover notes' band, within 6 ms, for a moment, and comes back. Never louder.
     */
    duck() {
      if (disposed || !running || !graph) return;
      duckPlan = dipParam(graph.duck.gain, duckPlan, dbToGain(MIX.duck.db), 1);
      dipPlan = dipParam(graph.dip.gain, dipPlan, MIX.duck.dipDb, 0);
    },
    get playing() { return running; },
    get wanted() { return wanted; },
    stats() {
      return { playing: running, wanted, voices: voices.size, nodes: liveNodes, song: running ? ctx.currentTime - songOffset : songPos };
    },
    dispose() {
      if (disposed) return;
      wanted = false;
      running = false;
      disposed = true;
      generation++;
      if (timer !== null) clearTimer(timer);
      timer = null;
      if (doc && typeof doc.removeEventListener === 'function') doc.removeEventListener('visibilitychange', onVisibility);
      const fixed = graph;
      if (!fixed) return;
      // From wherever the master is (playing, or part-way through a fade), to zero, quickly.
      fadeMaster(0, DISPOSE_FADE_S);
      graph = null;
      const end = ctx.currentTime + DISPOSE_FADE_S;
      for (const voice of voices) {
        for (const src of voice.sources) {
          try { src.stop(Math.min(voice.end, end)); } catch { /* already stopped */ }
        }
      }
      for (const node of Object.values(fixed)) {
        const lfo = /** @type {any} */ (node);
        if (typeof lfo.stop === 'function') {
          try { lfo.stop(end); } catch { /* already stopped */ }
        }
      }
      // Disconnect once the fade has reached zero; the context itself belongs to the caller.
      setTimer(() => {
        for (const voice of [...voices]) retire(voice);
        for (const node of Object.values(fixed)) {
          try { node.disconnect(); } catch { /* already gone */ }
          liveNodes--;
        }
      }, (DISPOSE_FADE_S + 0.05) * 1000);
    },
  };
}

/**
 * Runs a context call that may throw or return a rejecting promise; never rejects.
 * @param {() => any} fn
 */
function safe(fn) {
  try {
    return Promise.resolve(fn()).then(() => {}, () => {});
  } catch {
    return Promise.resolve();
  }
}
