// The solar system's page side (§18, StorySolar.vue): everything the visitor does with it.
// - Labels: while the engine reports bodies on screen ('bodies:screen'), each section's link
//   sits beside its planet (its creature after the hatch), placed by utils/solar.js; in a
//   dive, the planet's moons get labels instead. Without positions (no WebGL, before the
//   engine reports) the links are a plain list (the component's fallback).
// - The drag surface: a press that moves more than DRAG_THRESHOLD px orbits the camera
//   (pointer capture, inertia in the engine), a shorter one is a click: what is under it
//   is asked of the engine (pickSceneBody); a planet or creature dives, a moon is followed.
//   touch-action pan-y keeps vertical swipes scrolling the page on phones, none in a dive.
//   The wheel scrolls the page (never taken) except in a dive, where it zooms, and pushing
//   out past the far end goes back.
// - A dive: the panel opens (focus moves into it), the page's scroll is held ('dive'), the
//   music card steps aside. Esc, Back, the wheel past the far end, focus leaving for another
//   section or the engine leaving the dive go back; focus returns to the body's label.
// - The hatch: a story gate at HATCH_U (useStoryMotion). Scrolling up to it the first time
//   holds the page ('hatch') while the eggs hatch, then lets go; a jump, keyboard scrolling
//   or reduced motion hatch at once and hold nothing. Both are read out politely.
// Nothing here can trap the page: every wait is capped by the bridge, and the holds are
// let go when the scene goes, when the section unmounts and when the page is left.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import content from '#build/site-content.mjs';
import { HOME_WEBGL } from '~~/contract.mjs';
import { HATCH_U } from '~~/engine/timeline/schedule.js';
import { bodiesScreen, bodyHot, diveScene, focusSceneBody, hatchScene, orbitScene, orbitSceneEnd, pickSceneBody, sceneRef, sceneState, solarState, zoomScene } from '~/composables/useScene.js';
import { canScrollWithin, holdScroll, releaseScroll, scrollHold } from '~/composables/useScrollHold.js';
import { playHover } from '~/composables/useSound.js';
import { spotifyCard } from '~/composables/useSpotify.js';
import { clearStoryGate, setStoryGate, storyState } from '~/composables/useStoryMotion.js';
import { TOUCH_DRAG_THRESHOLD, createPressTracker, moonKey, normaliseBodies, panelText, placeBodyLabels, solarItems, wheelPixels } from '~/utils/solar.js';

/** Fixed controls the labels keep clear of. */
const AVOID = '.static-switch, .music-chip, .music-card';
/** The hatch hold is let go after this whatever happens (ms); hatchScene() itself caps at 8 s. */
const HATCH_HOLD_CAP_MS = 10000;
/** After the wheel pushes out of a dive, the page stays still this long (ms), so the rest of that flick does not scroll it. */
const WHEEL_SETTLE_MS = 450;

/**
 * @param {{ index: number }} section the story section (props.section)
 */
export function useSolar(section) {
  const words = /** @type {any} */ (content).solar?.ui || {};
  const items = solarItems(content.stones, /** @type {any} */ (content).solar);
  const byId = new Map(items.map(item => [item.id, item]));
  const indexOf = new Map(items.map((item, index) => [item.id, index]));

  const root = ref(/** @type {HTMLElement | null} */ (null));
  const surface = ref(/** @type {HTMLElement | null} */ (null));
  const panelEl = ref(/** @type {HTMLElement | null} */ (null));
  const hintEl = ref(/** @type {HTMLElement | null} */ (null));

  /** The body the panel shows (the dive the visitor asked for), or null. */
  const panelId = ref(/** @type {string | null} */ (null));
  /** The label under the pointer or keyboard focus. */
  const hovered = ref(/** @type {string | null} */ (null));
  const dragging = ref(false);
  /** One polite line for screen readers. */
  const status = ref('');
  /** The labels have been placed once since the layout was switched on (their fades may run). */
  const ready = ref(false);

  const hatch = computed(() => solarState.hatch);
  /** Reduced motion (the OS setting or ?nomotion=1): the panel comes and goes at once. */
  const reduced = computed(() => sceneState.reducedMotion);
  const hatching = computed(() => solarState.hatch === 'hatching');
  /** The solar frame is up: staged, it is the active frame; unstaged, it is part of the page. */
  const inView = computed(() => (storyState.staged ? storyState.active === section.index : true));

  const points = computed(() => normaliseBodies(bodiesScreen.value, items));
  /** Set once the engine has reported bodies; an empty report later keeps the placed layout (all hidden). */
  const everPlaced = ref(false);
  const placed = computed(() => sceneState.webgl === HOME_WEBGL.on && !!points.value && (points.value.bodies.length > 0 || everPlaced.value));
  const anyVisible = computed(() => !!points.value?.bodies.some(point => point.visible));
  const panelItem = computed(() => (panelId.value ? byId.get(panelId.value) || null : null));
  const panel = computed(() => (panelItem.value ? panelText(panelItem.value, solarState.hatch, words) : null));
  /** What is under the canvas pointer, as a label key (a stone id, or a moon's key). */
  const canvasHot = computed(() => {
    const hit = bodyHot.value;
    if (!hit || !placed.value || hatching.value) return null;
    return hit.kind === 'moon' ? moonKey(hit.body, hit.id) : hit.body;
  });
  const hotId = computed(() => panelId.value ?? hovered.value ?? (canvasHot.value && byId.has(canvasHot.value) ? canvasHot.value : null));
  const hint = computed(() => {
    if (hatching.value) return words.hatching;
    if (panelId.value) return words.zoom;
    return solarState.hatch === 'hatched' ? words.hintHatched : words.hintEgg;
  });
  const hintShown = computed(() => placed.value && inView.value && (hatching.value || !!panelId.value || anyVisible.value));
  const classes = computed(() => [
    placed.value ? 'is-placed' : 'is-list',
    {
      'is-ready': ready.value,
      'is-live': !!panelId.value || anyVisible.value,
      'is-dived': !!panelId.value,
      'is-dragging': dragging.value,
      'is-hatching': hatching.value,
      'is-held': scrollHold.held,
      'is-pointing': !!canvasHot.value && !dragging.value,
    },
  ]);

  /** @type {Map<string, HTMLAnchorElement>} */ const links = new Map();
  /** @type {Map<string, HTMLAnchorElement>} */ const moonLinks = new Map();
  /** @param {Map<string, any>} map @param {string} id */
  const keep = (map, id) => (/** @type {any} */ el) => { if (el) map.set(id, el); else map.delete(id); };

  /** @type {Map<string, [number, number]> | null} */
  let sizes = null;
  /** @type {Map<string, import('../utils/solar.js').Side>} */
  let sides = new Map();
  let frame = 0;
  let disposed = false;
  let diveToken = 0;
  let hatchHeld = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let hatchTimer;
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let statusTimer;
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let settleTimer;
  const press = createPressTracker();
  /** @type {(() => void)[]} */
  const offs = [];

  // ---- announcements ----------------------------------------------------------------------

  /** Reads `text` out once, politely (cleared first, so the same words are read again). @param {string} text */
  function say(text) {
    status.value = '';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { status.value = text || ''; }, 60);
  }

  // ---- placement --------------------------------------------------------------------------

  function requestLayout() {
    if (!frame && !disposed && typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(layout);
  }

  function measure() {
    sizes = new Map();
    for (const [id, link] of links) sizes.set(id, [Math.ceil(link.offsetWidth), Math.ceil(link.offsetHeight)]);
    for (const [key, link] of moonLinks) sizes.set(key, [Math.ceil(link.offsetWidth), Math.ceil(link.offsetHeight)]);
  }

  /** @param {Element | null | undefined} el */
  const boxOf = el => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
  };

  /** @param {HTMLElement} el @param {boolean} shown */
  function setShown(el, shown) {
    if (shown) delete el.dataset.hidden;
    else el.dataset.hidden = '';
  }

  function clearPlacement() {
    for (const link of [...links.values(), ...moonLinks.values()]) {
      link.style.transform = '';
      delete link.dataset.hidden;
    }
  }

  /** Puts each label beside its body; positions are viewport px, converted to this frame. */
  function layout() {
    frame = 0;
    const host = root.value;
    const found = points.value;
    if (!host || !placed.value || !found) return;
    if (!sizes) measure();
    const rect = host.getBoundingClientRect();
    const width = window.innerWidth;
    const height = window.innerHeight;
    const top = document.querySelector('.masthead')?.getBoundingClientRect().bottom || 0;
    /** @type {{ x: number, y: number, w: number, h: number }[]} */
    const avoid = [];
    for (const el of document.querySelectorAll(AVOID)) {
      const box = boxOf(el);
      if (box) avoid.push(box);
    }
    if (hintShown.value) {
      const box = boxOf(hintEl.value);
      if (box) avoid.push(box);
    }
    let bottom = 0;
    const sheet = boxOf(panelEl.value);
    if (sheet) {
      // A bottom sheet (phones) shortens the frame; a side panel is one more box to avoid.
      if (sheet.y + sheet.h >= height - 2 && sheet.w >= width * 0.8) bottom = Math.max(0, height - sheet.y);
      else avoid.push(sheet);
    }
    const view = { width, height, top, bottom, avoid };
    const dive = panelId.value;
    const showBodies = inView.value && !hatching.value && !dive;
    // Labels keep out of the sun's glow, where white text would wash out.
    const sun = found.sun ? [found.sun] : [];
    const bodyBoxes = showBodies ? placeBodyLabels(found.bodies, /** @type {Map<string, [number, number]>} */ (sizes), { ...view, circles: sun }, sides) : new Map();
    const moons = dive && inView.value ? found.moons.filter(point => point.body === dive) : [];
    // Moon labels keep off the planet the dive is at, too.
    const circles = [...found.bodies.filter(point => point.key === dive && point.visible), ...sun];
    const moonBoxes = moons.length ? placeBodyLabels(moons, /** @type {Map<string, [number, number]>} */ (sizes), { ...view, circles }, sides) : new Map();
    const next = new Map();
    for (const [key, box] of [...bodyBoxes, ...moonBoxes]) next.set(key, box.side);
    sides = next;
    const place = (/** @type {HTMLElement} */ link, /** @type {{ x: number, y: number } | undefined} */ box) => {
      setShown(link, !!box);
      if (box) link.style.transform = `translate3d(${(box.x - rect.left).toFixed(1)}px, ${(box.y - rect.top).toFixed(1)}px, 0)`;
    };
    for (const [id, link] of links) place(link, bodyBoxes.get(id));
    for (const [key, link] of moonLinks) place(link, moonBoxes.get(key));
    if (!ready.value) requestAnimationFrame(() => { if (placed.value) ready.value = true; });
  }

  watch(points, found => {
    if (found?.bodies.length) everPlaced.value = true;
    requestLayout();
  });
  // Placed (or not) in the same frame the class changes: no label is ever painted at the
  // frame's corner, and fades start only once every label has a place (is-ready).
  watch(placed, on => {
    sizes = null;
    sides = new Map();
    ready.value = false;
    cancelAnimationFrame(frame);
    frame = 0;
    if (on) layout();
    else clearPlacement();
  }, { flush: 'post' });
  // The words change (planet to creature), the moons come and go, the panel opens: measure again.
  watch([hatch, panelId], async () => {
    sizes = null;
    await nextTick();
    requestLayout();
  });
  watch([inView, hintShown], () => requestLayout());
  watch(() => [spotifyCard.open, spotifyCard.loaded, spotifyCard.tracks], async () => {
    await nextTick();
    if (placed.value && inView.value) requestLayout();
  });

  // ---- hover, focus, sound ----------------------------------------------------------------

  watch(hovered, id => focusSceneBody(id));
  const soundKey = computed(() => hovered.value ?? canvasHot.value);
  watch(soundKey, (key, previous) => {
    if (!key || key === previous || !inView.value) return;
    const body = key.includes('/') ? key.slice(0, key.indexOf('/')) : key;
    const index = indexOf.get(body) ?? 0;
    const moon = key.includes('/') ? (byId.get(body)?.moons.findIndex(m => moonKey(body, m.id) === key) ?? -1) + 1 : 0;
    playHover((index + moon) % 7, sceneRef.value);
  });

  /** @param {PointerEvent} event @param {string} id */
  function onLabelEnter(event, id) {
    if (event.pointerType !== 'touch') hovered.value = id;
  }
  /** Keyboard focus on a label lights its body like hover does. @param {string} id */
  function onLabelFocus(id) {
    hovered.value = id;
  }
  /** @param {string} id */
  function onLabelLeave(id) {
    if (hovered.value === id) hovered.value = null;
  }

  // ---- dives --------------------------------------------------------------------------------

  /**
   * Flies to a body and opens its panel. Resolves once the engine has landed (or refused).
   * @param {string} id a stone id
   */
  async function dive(id) {
    if (!byId.has(id) || hatching.value || !sceneRef.value) return;
    const token = ++diveToken;
    clearTimeout(settleTimer);
    const changed = panelId.value !== id;
    panelId.value = id;
    hovered.value = null;
    // The music card steps aside (a loaded player plays on), so it never covers the panel.
    spotifyCard.open = false;
    holdScroll('dive');
    if (changed) {
      await nextTick();
      panelEl.value?.focus({ preventScroll: true });
    }
    await diveScene(id);
    if (token !== diveToken || disposed) return;
    // Refused (out of the explore stretch, the hatch) or never started: nothing to show.
    if (solarState.dive !== id) back(true);
  }

  /**
   * Back to the system: the panel closes, the scroll is let go (`settle`: a moment later),
   * focus returns to the label.
   * @param {boolean} restoreFocus
   * @param {{ settle?: boolean }} [options]
   */
  function back(restoreFocus, { settle = false } = {}) {
    const id = panelId.value;
    diveToken++;
    clearTimeout(settleTimer);
    if (settle && id) settleTimer = setTimeout(() => releaseScroll('dive'), WHEEL_SETTLE_MS);
    else releaseScroll('dive');
    if (!id) return;
    panelId.value = null;
    // Always: the engine may have taken the wish before it reported the flight.
    void diveScene(null);
    if (restoreFocus) links.get(id)?.focus({ preventScroll: true });
  }

  /** Focus that is in this section (or nowhere in particular) goes back with the panel. */
  const focusIsOurs = () => {
    const active = document.activeElement;
    return !active || active === document.body || !!root.value?.contains(active);
  };

  /**
   * The hatch hides every label (and breaks the planets they name): focus on one of them, or
   * anywhere else in the section's labels, moves to the section itself, so no focus ring is
   * left on screen pointing at a shattered planet. While the hatch holds the page the labels
   * cannot take focus, so the next Tab leaves the section; onFocusIn then lets the hold go
   * (keyboard users are never held).
   */
  function parkFocus() {
    const active = document.activeElement;
    if (!root.value || !active || active === root.value || !root.value.contains(active)) return;
    root.value.focus({ preventScroll: true });
  }

  /** @param {MouseEvent} event */
  const modified = event => event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

  /**
   * A section's label: with the scene it dives (the link is still a real link).
   * @param {MouseEvent} event
   * @param {import('../utils/solar.js').SolarItem} item
   */
  function onLabelClick(event, item) {
    // Only when the engine can take the dive (the system is in view and not hatching, or a
    // dive is open); otherwise the link is followed like any link.
    if (!sceneRef.value || !placed.value || modified(event) || hatching.value || !(panelId.value || anyVisible.value)) return;
    event.preventDefault();
    if (panelId.value === item.id) panelEl.value?.focus({ preventScroll: true });
    else void dive(item.id);
  }

  /** The moon a hit names, from content. @param {string} body @param {string} id */
  const moonOf = (body, id) => byId.get(body)?.moons.find(moon => moon.id === id) || null;

  /** A click on the sky: ask the engine what is under it. @param {number} x @param {number} y */
  function onSkyClick(x, y) {
    if (hatching.value) return;
    const hit = pickSceneBody(x, y);
    if (!hit) return;
    if (hit.kind === 'moon') {
      const moon = moonOf(hit.body, hit.id);
      if (moon) window.location.assign(moon.href);
      return;
    }
    const id = byId.has(hit.body) ? hit.body : hit.id;
    if (id === panelId.value) return;
    void dive(id);
  }

  // ---- the drag surface ---------------------------------------------------------------------

  /** @param {PointerEvent} event */
  function onPointerDown(event) {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    press.down(event.pointerId, event.clientX, event.clientY, event.pointerType === 'touch' ? TOUCH_DRAG_THRESHOLD : undefined);
    try {
      surface.value?.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that is already gone.
    }
  }

  /** @param {PointerEvent} event */
  function onPointerMove(event) {
    const step = press.move(event.pointerId, event.clientX, event.clientY);
    if (!step) return;
    // A finger that sets off mostly up or down is scrolling the page (the browser takes it
    // with touch-action: pan-y): let it go rather than tilt the system on the way.
    if (step.started && event.pointerType === 'touch' && Math.abs(step.dy) >= Math.abs(step.dx)) {
      press.cancel();
      return;
    }
    if (step.started) dragging.value = true;
    if (!panelId.value && !hatching.value) orbitScene(step.dx, step.dy);
  }

  /** @param {PointerEvent} event */
  function onPointerUp(event) {
    const kind = press.up(event.pointerId);
    if (!kind) return;
    try {
      surface.value?.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
    if (kind === 'drag') {
      dragging.value = false;
      orbitSceneEnd();
    } else onSkyClick(event.clientX, event.clientY);
  }

  /** The browser took the pointer (a vertical swipe became a page scroll on a phone). */
  function onPointerCancel() {
    if (press.cancel()) orbitSceneEnd();
    dragging.value = false;
  }

  // ---- keys, wheel, focus, page -------------------------------------------------------------

  /** @param {KeyboardEvent} event */
  function onKeydown(event) {
    if (event.key !== 'Escape' || !panelId.value || event.defaultPrevented) return;
    event.preventDefault();
    back(focusIsOurs());
  }

  /** In a dive the wheel zooms (the page is held); past the far end it goes back. @param {WheelEvent} event */
  function onWheel(event) {
    if (!panelId.value || event.ctrlKey || event.target?.closest?.(AVOID)) return;
    const delta = wheelPixels(event, window.innerHeight);
    if (canScrollWithin(event.target, delta)) return;
    if (zoomScene(delta)) back(focusIsOurs(), { settle: true });
  }

  /**
   * Focus moving to another section of the story (a keyboard jump) leaves the dive, and lets
   * a hatch hold go: keyboard users are never held, so the jump stands and the hatch plays
   * on in the scene. This runs in the same focus event as the story's own jump (its
   * listener is on the story, nearer the target), before the hold's scroll guard would
   * snap the page back.
   * @param {FocusEvent} event
   */
  function onFocusIn(event) {
    const target = /** @type {Element | null} */ (event.target);
    if (!target?.closest || !root.value || root.value.contains(target) || !target.closest('.story')) return;
    if (hatchHeld) endHatchHold();
    if (panelId.value) back(false);
  }

  const onScroll = () => {
    if (placed.value && inView.value) requestLayout();
  };
  const onResize = () => {
    sizes = null;
    requestLayout();
  };
  /** Back/forward cache: the page comes back as it was left; start it from the system. */
  function onPageShow(/** @type {PageTransitionEvent} */ event) {
    if (!event.persisted) return;
    back(false);
    hovered.value = null;
  }
  /** Leaving the page: nothing stays held (the panel stays as it is until pageshow). */
  function onPageHide() {
    endHatchHold();
    clearTimeout(settleTimer);
    releaseScroll('dive');
  }

  // ---- the hatch ------------------------------------------------------------------------------

  /** @param {{ instant: boolean }} reach */
  async function onGate({ instant }) {
    if (solarState.hatch !== 'egg' || disposed) return;
    if (instant || sceneState.reducedMotion) {
      await hatchScene({ instant: true });
      if (!disposed) say(words.hatched);
      return;
    }
    // focus in the panel (about to close) or on a label (about to hide) waits on the section
    parkFocus();
    back(false);
    hatchHeld = true;
    holdScroll('hatch');
    hatchTimer = setTimeout(endHatchHold, HATCH_HOLD_CAP_MS);
    say(words.hatching);
    await hatchScene();
    endHatchHold();
    if (!disposed) say(words.hatched);
  }

  function endHatchHold() {
    clearTimeout(hatchTimer);
    if (!hatchHeld) return;
    hatchHeld = false;
    releaseScroll('hatch');
  }

  /** The gate is up while the eggs are unhatched and the scene runs; reduced motion never holds. */
  function syncGate() {
    if (disposed) return;
    // Only with a scene that can play the hatch: while the engine loads (or after it failed)
    // nobody is held for nothing. A gate set once it loads, with the story already past it,
    // fires at once on the instant path.
    const ready = sceneState.webgl === HOME_WEBGL.on && !!sceneRef.value && sceneState.loaded && !sceneState.failed;
    if (ready && solarState.hatch === 'egg') setStoryGate(HATCH_U, onGate, { hold: !sceneState.reducedMotion });
    else clearStoryGate();
  }

  /** Lets every hold go and closes the dive (the scene went, the page is left). */
  function letGo() {
    endHatchHold();
    back(false);
  }

  watch(() => [sceneState.webgl, sceneState.reducedMotion, solarState.hatch, sceneRef.value, sceneState.loaded, sceneState.failed], () => {
    syncGate();
    if (sceneState.webgl === HOME_WEBGL.on) return;
    // The scene went (a lost context): the section becomes the list, and focus that was in
    // the panel goes to the section's link, which the list keeps.
    endHatchHold();
    back(focusIsOurs());
  });

  // The engine left the dive by itself (scrolled out of the explore stretch, the hatch).
  watch(() => solarState.dive, (now, before) => {
    if (now === null && before !== null && panelId.value && panelId.value === before) back(focusIsOurs());
  });

  watch(hatching, on => {
    if (on) parkFocus();
  });

  watch(inView, on => {
    if (on) return;
    back(false);
    hovered.value = null;
  });

  onMounted(() => {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('focusin', onFocusIn);
    offs.push(() => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('keydown', onKeydown);
      document.removeEventListener('focusin', onFocusIn);
    });
    // Labels are measured in their font: once it has loaded, measure again.
    document.fonts?.ready.then(() => onResize(), () => {});
    syncGate();
    if (placed.value) requestLayout();
  });

  onBeforeUnmount(() => {
    letGo();
    disposed = true;
    cancelAnimationFrame(frame);
    clearTimeout(statusTimer);
    for (const off of offs) off();
    clearStoryGate();
    focusSceneBody(null);
  });

  return {
    words,
    items,
    root,
    surface,
    panelEl,
    hintEl,
    links,
    moonLinks,
    keep,
    status,
    hatch,
    reduced,
    placed,
    panelItem,
    panel,
    hotId,
    hint,
    hintShown,
    classes,
    onLabelClick,
    onLabelEnter,
    onLabelFocus,
    onLabelLeave,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    back,
    moonKey,
  };
}
