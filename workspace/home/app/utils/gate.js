// A gate on the story: one point in story time (u) where the page may hold the scroll
// once, the first time the visitor scrolls up to it (the solar system's hatch, §19).
// useStoryMotion owns one and asks it about every new story position; StorySolar sets it.
// Pure: plain node can test it.
//
// - Scrolling up to the gate from below: the story stops at the gate (the page scrolls back
//   to it) and onReach({ instant: false }) is called once. The caller holds the page there.
// - Arriving past it any other way (a ?at= jump, a keyboard focus jump, keyboard scrolling,
//   the first position after load, a gate set while the story is already past it):
//   onReach({ instant: true }), and the story goes on where it is. Nobody is held.
// - With `hold: false` the gate never holds: reaching it any way is instant.
// Either way the gate then clears itself: it fires once.

/**
 * @typedef {{ instant: boolean }} GateReach
 * @typedef {'scroll' | 'jump'} GateMove how the story got to its new position
 * @typedef {{ u: number, held: boolean, reach: (() => void) | null }} GatePass
 *   `u` is where the story should be (the gate itself when held); call `reach` (if any)
 *   once the page is there
 */

export function createStoryGate() {
  /** @type {{ u: number, onReach: (reach: GateReach) => void, hold: boolean, below: boolean | null } | null} */
  let gate = null;

  /** @param {(reach: GateReach) => void} fn @param {boolean} instant */
  const caller = (fn, instant) => () => {
    try {
      fn({ instant });
    } catch (error) {
      console.error('Story gate callback failed', error);
    }
  };

  return {
    /**
     * Sets (or replaces) the gate. `currentU` is where the story is now, if known: at or
     * past the gate, it fires at once, instantly.
     * @param {number} u
     * @param {(reach: GateReach) => void} onReach
     * @param {{ hold?: boolean, currentU?: number }} [options]
     * @returns {boolean} true when it fired at once
     */
    set(u, onReach, { hold = true, currentU = Number.NaN } = {}) {
      if (!Number.isFinite(u) || typeof onReach !== 'function') {
        gate = null;
        return false;
      }
      if (Number.isFinite(currentU) && currentU >= u) {
        gate = null;
        caller(onReach, true)();
        return true;
      }
      gate = { u, onReach, hold, below: Number.isFinite(currentU) ? true : null };
      return false;
    },
    clear() {
      gate = null;
    },
    get active() {
      return !!gate;
    },
    /** The gate's story time, or null. */
    get u() {
      return gate ? gate.u : null;
    },
    /**
     * The story wants to be at `u`. Returns where it should be and whether it is held.
     * @param {number} u
     * @param {GateMove} move
     * @returns {GatePass}
     */
    pass(u, move) {
      if (!gate || !Number.isFinite(u)) return { u, held: false, reach: null };
      if (u < gate.u) {
        gate.below = true;
        return { u, held: false, reach: null };
      }
      const { u: at, onReach, hold, below } = gate;
      gate = null;
      const held = hold && move === 'scroll' && below === true;
      return { u: held ? at : u, held, reach: caller(onReach, !held) };
    },
  };
}
