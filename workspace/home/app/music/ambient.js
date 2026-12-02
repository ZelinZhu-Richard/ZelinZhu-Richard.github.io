// The ambient music, played live from score.js with WebAudio. No audio files. Browser
// globals are read only through createMusic()'s options, so node can drive it with fakes.
//
//   pad tones -> pad bus -> low-pass (1 kHz) -> master, reverb send
//   sub tones -> sub bus ---------------------> master
//   bells     -> bell bus -> master, reverb send,
//                          delay 0.45 s (feedback 0.35, darkened) -> master, reverb send
//   reverb (impulse response generated in code) -> master
//   master (fades) -> gentle compressor -> trim (its makeup gain taken back out) -> out
//
// Rules:
// - It plays on an AudioContext the caller made inside a user gesture; it never makes one.
// - Every gain moves by ramps from the value it already has, and every voice stops only
//   once its own envelope or the master is at zero, so nothing clicks. That holds for any
//   run of presses: a stop while a start is still waiting for an earlier fade out keeps
//   that fade (it ends sooner), and the voices that were waiting never sound.
// - Every pad and sub oscillator starts on a whole cycle of the song clock, so two copies
//   of one pitch are always in phase: a tone struck afresh over itself (score.js,
//   MAX_HOLD_CHORDS) sums with its old copy to a steady level instead of cancelling it.
// - A look-ahead scheduler puts each tone and bell on the audio clock up to 2 s ahead. A
//   late timer (a busy or throttled tab) never bursts: a tone that should already be
//   sounding fades in now, and a bell more than 0.25 s late is skipped.
// - The fixed graph is built once (15 nodes). A pad tone is 4 nodes, a sub tone 2, a bell
//   4, and each is disconnected when it ends.
// - Hidden tab: it fades out and stops; visible again, it comes back if it was on.
// - play(), stop() and dispose() are safe in any order; after dispose() all are no-ops.
import {
  CHORD_S, MAX_HOLD_CHORDS, MIX, MUSIC_SEED, bellFmPlan, bellPlan, bellStream, impulseResponse, mixGains, tonePlan, tonesAt,
} from './score.js';

/** Scheduler period (ms), how far ahead it schedules (s), and how late a bell may still sound (s). */
const TICK_MS = 250;
const HORIZON_S = 2;
const LATE_S = 0.25;
/** The song starts this long after play() (s), so the first events are not in the past. */
const START_DELAY_S = 0.05;
/** dispose() fades the master over this (s). */
const DISPOSE_FADE_S = 0.05;
/** After a fade out, the context suspends this much later (ms), unless the music came back. */
const SUSPEND_AFTER_MS = 300;

/**
 * @typedef {{
 *   play(): void,
 *   stop(): void,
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
 * @typedef {{ nodes: AudioNode[], sources: AudioScheduledSourceNode[], end: number }} Voice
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
  const gains = mixGains();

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
  /** Context time of song time 0, and the song time the next start picks up from. */
  let songOffset = 0;
  let songPos = 0;
  let nextChord = 0;
  /** While a start waits for an earlier fade out to finish: the context time its fade in begins. */
  /** @type {number | null} */
  let waitFrom = null;
  const bells = bellStream(seed);
  let nextBell = bells.next();
  /** @type {Set<Voice>} */
  const voices = new Set();
  let liveNodes = 0;
  /** The master gain's own automation, so a fade starts exactly where the gain is. */
  /** @type {[number, number][]} */
  let masterPlan = [[0, 0]];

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
  /** @param {number} hz @param {number} qDb */
  function lowpass(hz, qDb) {
    const node = ctx.createBiquadFilter();
    node.type = 'lowpass';
    node.frequency.value = hz;
    node.Q.value = qDb;
    liveNodes++;
    return node;
  }

  function build() {
    const master = gain(0);
    const comp = ctx.createDynamicsCompressor();
    liveNodes++;
    for (const key of /** @type {const} */ (['threshold', 'knee', 'ratio', 'attack', 'release'])) comp[key].value = MIX.compressor[key];
    const trim = gain(gains.trim);
    master.connect(comp);
    comp.connect(trim);
    trim.connect(ctx.destination);

    const padBus = gain(gains.pad);
    const filter = lowpass(MIX.filter.hz, MIX.filter.qDb);
    padBus.connect(filter);
    filter.connect(master);

    const subBus = gain(gains.sub);
    subBus.connect(master);

    const bellBus = gain(gains.bell);
    bellBus.connect(master);
    const delaySend = gain(gains.bellDelay);
    const delay = ctx.createDelay(1);
    liveNodes++;
    delay.delayTime.value = MIX.delay.seconds;
    const tone = lowpass(MIX.delay.toneHz, MIX.delay.toneQDb);
    const feedback = gain(MIX.delay.feedback);
    bellBus.connect(delaySend);
    delaySend.connect(delay);
    delay.connect(tone);
    tone.connect(feedback);
    feedback.connect(delay);
    tone.connect(master);

    const reverb = ctx.createConvolver();
    liveNodes++;
    reverb.normalize = false;
    const padSend = gain(gains.padReverb);
    const bellSend = gain(gains.bellReverb);
    const echoSend = gain(gains.delayReverb);
    filter.connect(padSend);
    bellBus.connect(bellSend);
    tone.connect(echoSend);
    for (const send of [padSend, bellSend, echoSend]) send.connect(reverb);
    reverb.connect(master);

    // The impulse response takes a few milliseconds to compute (more on a slow phone):
    // render it in a later task, not inside the click. The music fades in over 3 s and the
    // reverb is only its tail, so it is in place long before it is heard.
    setTimer(() => {
      if (disposed) return;
      try {
        const [left, right] = impulseResponse(ctx.sampleRate, seed);
        reverb.buffer = toBuffer([left, right]);
      } catch { /* no reverb: the dry piece still plays */ }
    }, 0);
    return { master, comp, trim, padBus, filter, subBus, bellBus, delaySend, delay, tone, feedback, reverb, padSend, bellSend, echoSend };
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
   * @param {AudioParam} param @param {import('./score.js').Plan} plan
   */
  function apply(param, plan) {
    plan.forEach(([t, v, kind], i) => {
      const at = songOffset + t;
      if (i === 0) param.setValueAtTime(v, at);
      else if (kind === 'exp') param.exponentialRampToValueAtTime(v, at);
      else param.linearRampToValueAtTime(v, at);
    });
  }

  /** The master gain's value at context time t, from its own plan. @param {number} t */
  function masterAt(t) {
    let value = masterPlan[0][1];
    for (let i = 0; i < masterPlan.length; i++) {
      const [t1, v1] = masterPlan[i];
      if (t >= t1) { value = v1; continue; }
      if (i === 0) return value;
      const [t0, v0] = masterPlan[i - 1];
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
        const value = masterAt(t);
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

  // ---- voices ---------------------------------------------------------------------------

  /** @param {Voice} voice */
  function retire(voice) {
    if (!voices.delete(voice)) return;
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
      src.stop(voice.end);
    }
  }

  /**
   * The context time of the first whole cycle of an oscillator of `hz`, counted from song
   * time 0, at or after song time `at`: less than one cycle (20 ms at most, for the lowest
   * sub) after the tone's gain begins to rise from zero.
   * @param {number} at @param {number} hz
   */
  const onCycle = (at, hz) => songOffset + Math.ceil(at * hz) / hz;

  /** A pad or sub tone, picked up at song time `at`. @param {import('./score.js').ToneEvent} tone @param {number} at */
  function startTone(tone, at) {
    const plan = tonePlan(tone, at);
    if (!plan || !graph) return;
    try {
      const from = plan[0][0];
      const env = gain(0);
      const sine = osc('sine', tone.hz);
      sine.connect(env);
      /** @type {AudioNode[]} */
      const nodes = [sine, env];
      /** @type {[AudioScheduledSourceNode, number][]} */
      const starts = [];
      if (tone.part === 'pad') {
        const cents = MIX.pad.detuneCents;
        sine.detune.value = -cents;
        starts.push([sine, onCycle(from, tone.hz * 2 ** (-cents / 1200))]);
        const tri = osc('triangle', tone.hz);
        tri.detune.value = cents;
        const triGain = gain(MIX.pad.triangle);
        tri.connect(triGain);
        triGain.connect(env);
        nodes.push(tri, triGain);
        starts.push([tri, onCycle(from, tone.hz * 2 ** (cents / 1200))]);
      } else {
        starts.push([sine, onCycle(from, tone.hz)]);
      }
      env.connect(tone.part === 'pad' ? graph.padBus : graph.subBus);
      apply(env.gain, plan);
      const end = songOffset + plan[plan.length - 1][0] + 0.02;
      launch({ nodes, sources: starts.map(([src]) => src), end }, starts);
    } catch { /* one tone fewer */ }
  }

  /** @param {import('./score.js').BellEvent} bell @param {number} at song time */
  function startBell(bell, at) {
    if (!graph) return;
    try {
      const plan = bellPlan(bell, at);
      const carrier = osc('sine', bell.hz);
      const modulator = osc('sine', bell.hz * MIX.bell.fmRatio + MIX.bell.fmBeatHz);
      const depth = gain(0);
      const env = gain(0);
      modulator.connect(depth);
      depth.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(graph.bellBus);
      apply(depth.gain, bellFmPlan(bell, at));
      apply(env.gain, plan);
      const end = songOffset + plan[plan.length - 1][0] + 0.02;
      const begin = songOffset + at;
      launch({ nodes: [carrier, modulator, depth, env], sources: [carrier, modulator], end }, [[carrier, begin], [modulator, begin]]);
    } catch { /* one bell fewer */ }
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
      while (nextChord * CHORD_S < until) {
        for (const tone of tonesAt(nextChord)) startTone(tone, Math.max(song, tone.start));
        nextChord++;
      }
      while (nextBell.time < until) {
        if (nextBell.time >= song - LATE_S) startBell(nextBell, Math.max(nextBell.time, song + 0.02));
        nextBell = bells.next();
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
    // If a fade out is still running, wait for its end: the old voices stop exactly there.
    const last = masterPlan[masterPlan.length - 1];
    const quietAt = last[1] === 0 && last[0] > now ? last[0] + 0.01 : now;
    waitFrom = quietAt === now ? null : quietAt;
    songOffset = quietAt + START_DELAY_S - songPos;
    const at = songPos;
    // The tones already sounding at this point of the song (held from earlier chords) join with a short fade.
    const k = Math.floor(at / CHORD_S);
    for (let c = Math.max(0, k - MAX_HOLD_CHORDS + 1); c <= k; c++) for (const tone of tonesAt(c)) startTone(tone, Math.max(at, tone.start));
    nextChord = k + 1;
    while (nextBell.time < at) nextBell = bells.next();
    fadeMaster(gains.master, MIX.master.fadeIn, waitFrom ?? undefined);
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
    for (const voice of voices) {
      voice.end = Math.min(voice.end, end);
      for (const src of voice.sources) {
        try { src.stop(voice.end); } catch { /* already stopped */ }
      }
    }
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
