// Holding the page's scroll still, for a reason: 'hatch' (the solar system's eggs hatch,
// §19) or 'dive' (the camera is at a planet and the wheel zooms instead). Reasons nest:
// the page is held while any reason holds, and each reason is held or not (holding it again
// changes nothing; one release lets it go).
//
// While held, the wheel, touch moves and the scrolling keys are stopped (non-passive
// listeners, preventDefault), and if the scroll position moves anyway (a scrollbar drag,
// momentum, find-in-page) it is put back. The page's own size never changes: no
// overflow: hidden on html or body, which would resize the page and break ScrollTrigger.
// html[data-scroll-held] lets the stylesheet stop overscroll bounce. An element marked
// data-scroll-hold-allow that can itself scroll (the solar panel on a short phone) keeps
// its own wheel and touch scrolling.
//
// Nothing happens at import or on the server; the listeners go on with the first hold.
import { reactive } from 'vue';

/** The reasons the page holds its scroll for. */
export const HOLD_REASONS = Object.freeze(['hatch', 'dive']);
/** Keys that scroll the page. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar']);
/** Marks an element that keeps its own scrolling while the page is held. */
export const HOLD_ALLOW = 'data-scroll-hold-allow';
/** On html while the page is held. */
export const HOLD_ATTR = 'data-scroll-held';

/** What the page shows: whether it is held, and for which reasons (for classes and tests). */
export const scrollHold = reactive({ held: false, /** @type {string[]} */ reasons: [] });

/**
 * The element that may scroll by itself under `target`, if it can move in direction `dy`
 * (0: either way).
 * @param {any} target
 * @param {number} [dy]
 * @returns {boolean}
 */
export function canScrollWithin(target, dy = 0) {
  const el = target && typeof target.closest === 'function' ? target.closest(`[${HOLD_ALLOW}]`) : null;
  if (!el) return false;
  const room = el.scrollHeight - el.clientHeight;
  if (!(room > 1)) return false;
  if (dy < 0) return el.scrollTop > 0;
  if (dy > 0) return el.scrollTop < room - 1;
  return true;
}

/** A key event that belongs to a field (typing) or a control that Space presses. @param {any} event */
function ownKey(event) {
  const el = event.target;
  if (!el || typeof el.closest !== 'function') return false;
  if (el.isContentEditable || el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true;
  return (event.key === ' ' || event.key === 'Spacebar') && !!el.closest('button, summary, [role="button"]');
}

/**
 * The hold over one window. `win` needs addEventListener, removeEventListener, scrollX,
 * scrollY, scrollTo and (optionally) document.documentElement.
 * @param {any} win
 * @param {{ held: boolean, reasons: string[] }} [state] where to report (defaults to a private object)
 */
export function createScrollHold(win, state = { held: false, reasons: [] }) {
  /** @type {Set<string>} */
  const reasons = new Set();
  let x = 0;
  let y = 0;
  let on = false;

  const report = () => {
    state.held = reasons.size > 0;
    state.reasons = [...reasons];
  };

  /** @param {any} event */
  const onWheel = event => {
    if (event.ctrlKey) return; // pinch-zoom on a trackpad: the browser's, not a scroll
    if (canScrollWithin(event.target, Number(event.deltaY) || 0)) return;
    if (event.cancelable !== false) event.preventDefault();
  };
  /** @param {any} event */
  const onTouchMove = event => {
    if (event.touches && event.touches.length > 1) return; // pinch-zoom
    if (canScrollWithin(event.target)) return;
    if (event.cancelable !== false) event.preventDefault();
  };
  /** @param {any} event */
  const onKey = event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!SCROLL_KEYS.has(event.key) || ownKey(event)) return;
    // A focused panel that overflows scrolls with the keys too (until its end: the page
    // stays held).
    const up = event.key === 'ArrowUp' || event.key === 'PageUp' || event.key === 'Home' || ((event.key === ' ' || event.key === 'Spacebar') && event.shiftKey);
    if (canScrollWithin(event.target, up ? -1 : 1)) return;
    event.preventDefault();
  };
  const onScroll = () => {
    if (!reasons.size) return;
    if (Math.abs((win.scrollY || 0) - y) > 1 || Math.abs((win.scrollX || 0) - x) > 1) put();
  };
  const put = () => {
    try {
      win.scrollTo({ left: x, top: y, behavior: 'instant' });
    } catch {
      win.scrollTo(x, y);
    }
  };

  function start() {
    if (on) return;
    on = true;
    x = win.scrollX || 0;
    y = win.scrollY || 0;
    win.addEventListener('wheel', onWheel, { passive: false });
    win.addEventListener('touchmove', onTouchMove, { passive: false });
    win.addEventListener('keydown', onKey);
    win.addEventListener('scroll', onScroll, { passive: true });
    win.document?.documentElement?.setAttribute(HOLD_ATTR, '');
  }

  function stop() {
    if (!on) return;
    on = false;
    win.removeEventListener('wheel', onWheel, { passive: false });
    win.removeEventListener('touchmove', onTouchMove, { passive: false });
    win.removeEventListener('keydown', onKey);
    win.removeEventListener('scroll', onScroll, { passive: true });
    win.document?.documentElement?.removeAttribute(HOLD_ATTR);
  }

  return {
    /** @param {string} reason */
    hold(reason) {
      if (reasons.has(reason)) return;
      reasons.add(reason);
      start();
      report();
    },
    /** @param {string} reason */
    release(reason) {
      if (!reasons.delete(reason)) return;
      if (!reasons.size) stop();
      report();
    },
    releaseAll() {
      reasons.clear();
      stop();
      report();
    },
    /** @param {string} [reason] */
    isHeld(reason) {
      return reason === undefined ? reasons.size > 0 : reasons.has(reason);
    },
    /** Where the page is held (CSS px from the top), or null. */
    get at() {
      return on ? y : null;
    },
  };
}

/** @type {ReturnType<typeof createScrollHold> | null} */
let shared = null;
const page = () => {
  if (!shared && typeof window !== 'undefined') shared = createScrollHold(window, scrollHold);
  return shared;
};

/** Holds the page's scroll for `reason` ('hatch' or 'dive'). No-op on the server. @param {string} reason */
export const holdScroll = reason => page()?.hold(reason);
/** Lets `reason` go; the page scrolls again once no reason holds it. @param {string} reason */
export const releaseScroll = reason => page()?.release(reason);
/** @param {string} [reason] */
export const isScrollHeld = reason => !!page()?.isHeld(reason);

/** The composable: the shared hold, for components. */
export function useScrollHold() {
  return { hold: holdScroll, release: releaseScroll, isHeld: isScrollHeld, state: scrollHold };
}
