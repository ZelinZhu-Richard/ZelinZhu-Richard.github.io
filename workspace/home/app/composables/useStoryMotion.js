// Scroll on the story page.
// - One ScrollTrigger over the story element (native scroll, no ScrollSmoother) turns
//   scroll into progress p, eased by a short time constant unless motion is reduced, and
//   hands it to the scene through the bridge.
// - Staging: with the scene (WebGL on), the story is "staged": every section's frame is
//   fixed over the viewport and shown in place at the opacity of its window
//   (utils/sections.js), at the same eased story time the scene draws. Lines rise into
//   place with SplitText as a frame fades in and lift away as it fades out.
// - Without JavaScript, and without WebGL, nothing is staged: the story is a plain,
//   compact page. Only JS ever hides text, and only once it has taken over.
// - Reduced motion (prefers-reduced-motion or ?nomotion=1): no easing, no SplitText, and
//   frames switch on and off at their windows instead of fading.
// - A gate (setStoryGate, utils/gate.js): one point in story time where the story stops
//   once, the first time the visitor scrolls up to it; the page scrolls back to it and the
//   gate's owner is told (StorySolar holds the page there while the eggs hatch). A ?at=
//   jump, a keyboard focus jump, keyboard scrolling or the first position after load past
//   it take the gate's instant path instead: nobody is held.
import { nextTick, onBeforeUnmount, onMounted, reactive, watch } from 'vue';
import { HOME_WEBGL } from '../../contract.mjs';
import { parseFlags } from '../utils/flags.js';
import { createStoryGate } from '../utils/gate.js';
import { schedule } from '../utils/schedule.js';
import { windowCentre, windowOpacity, windowPhase } from '../utils/sections.js';
import { sceneState, setStoryProgress, whenWebglDecided } from './useScene.js';

/** Time constant of the progress easing (the "scrub"), in ms. */
const SMOOTH_MS = 220;
/** How far a masked line travels as it enters (% of its height) and as it leaves. */
const RISE_IN = 105;
const RISE_OUT = 38;

/** Story state other components read: whether the page is staged, and the frame that is up. */
export const storyState = reactive({ staged: false, active: -1 });

/** The one gate on the story, and where the story last asked to be (u, NaN before any). */
const gate = createStoryGate();
let storyU = Number.NaN;

/**
 * Sets the story's gate at story time `u` (replacing any other). `onReach({ instant })` is
 * called once: `instant: false` when the visitor scrolled up to it and the story is now
 * held there (the page has been scrolled back to it), `instant: true` when the story got
 * past it any other way and goes on. With `hold: false` it is always instant. A gate set
 * while the story is already past it fires at once, instantly.
 * @param {number} u
 * @param {(reach: { instant: boolean }) => void} onReach
 * @param {{ hold?: boolean }} [options]
 */
export function setStoryGate(u, onReach, { hold = true } = {}) {
  gate.set(u, onReach, { hold, currentU: storyU });
}

/** Removes the gate, if any. */
export function clearStoryGate() {
  gate.clear();
}

const clamp01 = value => Math.min(1, Math.max(0, value));
const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * @typedef {{ el: HTMLElement, masked: boolean }} Rise
 * @typedef {{ section: HTMLElement, frame: HTMLElement, index: number, rises: Rise[], key: string }} Frame
 */

/**
 * @param {import('vue').Ref<HTMLElement | null>} storyRef the element that holds the sections
 */
export function useStoryMotion(storyRef) {
  let disposed = false;
  let reduced = false;
  /** @type {any} */ let gsap = null;
  /** @type {any} */ let ScrollTrigger = null;
  /** @type {any} */ let context = null;
  /** @type {any} */ let trigger = null;
  /** @type {any[]} */ let splits = [];
  /** @type {Frame[]} */ let frames = [];
  /** @type {(() => void)[]} */ let cleanups = [];
  let target = 0;
  let current = 0;
  let primed = false;
  let lastU = 0;
  /** A jump (?at=, keyboard focus) is moving the page: the gate takes its instant path. */
  let jumping = false;
  /**
   * The last input that could move the page was a key (keyboard users are never held). It
   * starts true: until the first wheel, touch or press, a move is not the visitor's own (the
   * browser restoring the scroll position on a reload or Back), so it takes the gate's
   * instant path instead of being held.
   */
  let keyed = true;

  // ---- progress -------------------------------------------------------------------------

  /** @param {number} p */
  function commit(p) {
    setStoryProgress(p);
    lastU = schedule.progressToU(p);
    render(lastU);
  }

  /**
   * The story wants to be at progress p: past the gate, the gate decides (it may hold the
   * story at the gate and scroll the page back to it).
   * @param {number} p
   * @param {import('../utils/gate.js').GateMove} move
   * @returns {number} the progress to show
   */
  function passGate(p, move) {
    const u = schedule.progressToU(p);
    if (!gate.active) {
      storyU = u;
      return p;
    }
    const pass = gate.pass(u, move);
    storyU = pass.u;
    if (!pass.held) {
      pass.reach?.();
      return p;
    }
    const held = schedule.uToProgress(pass.u);
    const root = storyRef.value;
    if (root) scrollToProgress(held, root);
    pass.reach?.();
    return held;
  }

  /** @param {number} p */
  function push(p) {
    target = passGate(clamp01(p), jumping || keyed || !primed ? 'jump' : 'scroll');
    if (reduced || !primed) {
      primed = true;
      current = target;
      commit(current);
    }
  }

  /** gsap.ticker callback: eases `current` toward `target`. */
  function tick(_time, deltaTime) {
    if (current === target) return;
    const k = 1 - Math.exp(-(deltaTime || 16.7) / SMOOTH_MS);
    current += (target - current) * k;
    if (Math.abs(target - current) < 2e-5) current = target;
    commit(current);
  }

  /** Jumps straight to the target, skipping the easing. */
  function snap() {
    current = target;
    primed = true;
    commit(current);
  }

  /** @param {HTMLElement} root */
  function progressFromDom(root) {
    const rect = root.getBoundingClientRect();
    const span = rect.height - window.innerHeight;
    return span > 0 ? clamp01(-rect.top / span) : 0;
  }

  // ---- frames -----------------------------------------------------------------------------

  /** @param {HTMLElement} root */
  function collect(root) {
    frames = [];
    for (const section of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(':scope > .story-section'))) {
      const frame = /** @type {HTMLElement | null} */ (section.querySelector(':scope > .story-frame'));
      if (!frame) continue;
      const rises = /** @type {HTMLElement[]} */ ([...frame.querySelectorAll('.js-rise')]).map(el => ({ el, masked: false }));
      frames.push({ section, frame, index: Number(section.dataset.index), rises, key: '' });
    }
  }

  /**
   * Shows each frame at its window's opacity for story time u, rises its lines, and marks
   * the frame that is up (it alone takes pointer input).
   * @param {number} u
   */
  function render(u) {
    if (!storyState.staged) return;
    let active = -1;
    let best = 0;
    for (const f of frames) {
      const win = schedule.windows[f.index];
      if (!win) continue;
      const opacity = reduced ? (u >= win.u0 && u < win.u1 ? 1 : 0) : windowOpacity(win, u);
      const { enter, leave } = reduced ? { enter: 1, leave: 1 } : windowPhase(win, u);
      const key = opacity === 0 ? '0' : `${opacity.toFixed(3)}|${enter.toFixed(3)}|${leave.toFixed(3)}`;
      if (opacity > best) {
        best = opacity;
        active = f.index;
      }
      if (key === f.key) continue;
      f.key = key;
      f.frame.style.opacity = opacity === 1 ? '1' : opacity.toFixed(3);
      const n = f.rises.length;
      if (!n || opacity === 0) continue;
      const step = n > 1 ? Math.min(0.14, 0.5 / (n - 1)) : 0;
      const span = 1 - step * (n - 1);
      f.rises.forEach((rise, k) => {
        const tin = smooth(clamp01((enter - k * step) / span));
        const tout = smooth(clamp01((leave - k * step) / span));
        const y = (1 - tin) * RISE_IN - (1 - tout) * RISE_OUT;
        rise.el.style.transform = y === 0 ? '' : `translate3d(0, ${(rise.masked ? y : y * 0.3).toFixed(2)}%, 0)`;
      });
    }
    if (storyState.active === active) return;
    for (const f of frames) {
      if (f.index === active) f.frame.dataset.active = '';
      else if (f.index === storyState.active) delete f.frame.dataset.active;
    }
    storyState.active = active;
  }

  /** @param {any} SplitText */
  function split(SplitText) {
    for (const f of frames) {
      const parts = [...f.frame.querySelectorAll('.js-split')];
      if (!parts.length) continue;
      const plain = f.rises.filter(rise => !rise.masked);
      splits.push(SplitText.create(parts, {
        type: 'lines',
        mask: 'lines',
        linesClass: 'split-line',
        aria: 'none',
        autoSplit: true,
        onSplit(/** @type {any} */ self) {
          f.rises = [...self.lines.map((/** @type {HTMLElement} */ el) => ({ el, masked: true })), ...plain];
          f.key = '';
          render(lastU);
        },
      }));
    }
  }

  // ---- jumps --------------------------------------------------------------------------------

  /**
   * The page scroll (px) where the story is at progress p.
   * @param {number} p
   * @param {HTMLElement} root
   */
  function scrollFor(p, root) {
    const start = trigger ? trigger.start : root.getBoundingClientRect().top + window.scrollY;
    const end = trigger ? trigger.end : start + root.offsetHeight - window.innerHeight;
    return start + p * (end - start);
  }

  /**
   * Scrolls the page to progress p at once (the gate's hold).
   * @param {number} p
   * @param {HTMLElement} root
   */
  function scrollToProgress(p, root) {
    const y = Math.max(0, Math.round(scrollFor(p, root)));
    window.scrollTo({ top: y, left: 0, behavior: /** @type {ScrollBehavior} */ ('instant') });
  }

  /**
   * Scrolls so the story is at section-unit position u. Staged, this uses the schedule
   * (the engine's u is then the one asked for); unstaged, the sections' own boxes.
   * @param {number} u
   * @param {HTMLElement} root
   */
  function jumpTo(u, root) {
    const v = Math.min(schedule.count, Math.max(0, u));
    let y;
    if (storyState.staged) {
      y = scrollFor(schedule.uToProgress(v), root);
    } else {
      const sections = /** @type {HTMLElement[]} */ ([...root.querySelectorAll(':scope > .story-section')]);
      if (!sections.length) return;
      const i = Math.min(sections.length - 1, Math.floor(v));
      const top = sections[i].getBoundingClientRect().top + window.scrollY;
      y = top + (v - i) * sections[i].offsetHeight;
    }
    jumping = true;
    try {
      window.scrollTo({ top: Math.max(0, Math.round(y)), left: 0, behavior: /** @type {ScrollBehavior} */ ('instant') });
      if (ScrollTrigger) ScrollTrigger.update();
      target = passGate(trigger ? clamp01(trigger.progress) : progressFromDom(root), 'jump');
    } finally {
      jumping = false;
    }
    snap();
  }

  /** Keyboard focus landing in a frame that is not up brings that section into view. */
  function onFocusIn(/** @type {FocusEvent} */ event) {
    if (!storyState.staged) return;
    const section = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest?.('.story-section'));
    const root = storyRef.value;
    if (!section || !root) return;
    const index = Number(section.dataset.index);
    const win = schedule.windows[index];
    if (!win || index === storyState.active) return;
    jumpTo(windowCentre(win, index), root);
  }

  // ---- lifecycle ----------------------------------------------------------------------------

  /** Keys move the page for keyboard users; a wheel, touch or press means a pointer. */
  function listenForInput() {
    const onKey = () => { keyed = true; };
    const onPointer = () => { keyed = false; };
    const options = { capture: true, passive: true };
    window.addEventListener('keydown', onKey, options);
    for (const type of ['wheel', 'touchstart', 'pointerdown']) window.addEventListener(type, onPointer, options);
    cleanups.push(() => {
      window.removeEventListener('keydown', onKey, options);
      for (const type of ['wheel', 'touchstart', 'pointerdown']) window.removeEventListener(type, onPointer, options);
    });
  }

  /** @param {HTMLElement} root */
  async function stage(root) {
    storyState.staged = true;
    await nextTick();
    if (disposed) return;
    collect(root);
    root.addEventListener('focusin', onFocusIn);
    cleanups.push(() => root.removeEventListener('focusin', onFocusIn));
  }

  /** @param {HTMLElement} root */
  function listenWithoutGsap(root) {
    const update = () => push(progressFromDom(root));
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    cleanups.push(() => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    });
    update();
  }

  onMounted(async () => {
    const root = storyRef.value;
    if (!root) return;
    const flags = parseFlags(window.location.search);
    reduced = flags.nomotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /** @type {any[] | null} */
    let modules = null;
    const [webgl] = await Promise.all([
      whenWebglDecided(),
      Promise.all([import('gsap'), import('gsap/ScrollTrigger'), import('gsap/SplitText')]).then(
        loaded => { modules = loaded; },
        error => console.error('Story motion failed to load', error),
      ),
    ]);
    if (disposed) return;
    if (webgl !== HOME_WEBGL.off) await stage(root);
    if (disposed) return;
    listenForInput();
    if (!modules) {
      reduced = true;
      listenWithoutGsap(root);
    } else {
      gsap = modules[0].gsap;
      ScrollTrigger = modules[1].ScrollTrigger;
      const SplitText = modules[2].SplitText;
      gsap.registerPlugin(ScrollTrigger, SplitText);
      context = gsap.context(() => {
        trigger = ScrollTrigger.create({
          trigger: root,
          start: 'top top',
          end: 'bottom bottom',
          onUpdate: (/** @type {any} */ self) => push(self.progress),
          onRefresh: (/** @type {any} */ self) => push(self.progress),
        });
        if (storyState.staged && !reduced) split(SplitText);
      }, root);
      gsap.ticker.add(tick);
      cleanups.push(() => gsap.ticker.remove(tick));
      // The page re-measures if the scene goes away or comes back.
      cleanups.push(watch(() => sceneState.webgl, () => ScrollTrigger.refresh()));
      ScrollTrigger.refresh();
      target = clamp01(trigger.progress);
    }
    if (flags.at !== null) jumpTo(flags.at, root);
    else snap();
  });

  onBeforeUnmount(() => {
    disposed = true;
    for (const cleanup of cleanups) cleanup();
    cleanups = [];
    // Put the original text back before Vue removes the nodes it rendered.
    for (const split of splits) split.revert();
    splits = [];
    context?.revert();
    context = null;
    trigger = null;
    for (const f of frames) {
      f.frame.style.opacity = '';
      delete f.frame.dataset.active;
      for (const rise of f.rises) rise.el.style.transform = '';
    }
    frames = [];
    storyState.staged = false;
    storyState.active = -1;
    storyU = Number.NaN;
  });
}
