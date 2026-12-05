// The Spotify player, made only when the visitor asks for it (workspace/spotify/README.md). Served at
// /spotify/widget.js beside its config. Until "Load player" is pressed the page asks Spotify for nothing: no
// iframe, no script, no image, no preconnect. Each placeholder (card.mjs writes it) is
//   [data-spotify="full" | "compact"] > [data-spotify-slot] + .spotify-actions > button[data-spotify-load][hidden]
// The button ships hidden, so without this script (or before it runs) it is never shown and the page's plain
// link to the playlist is the way in. No dependencies, no cookies, no storage, no request of its own.
import { EMBED_URL } from './config.mjs';

export const PLAYER_TITLE = "Spotify playlist: Richard's favourite songs";
export const PLAYER_ALLOW = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
export const PLAYER_REFERRER = 'strict-origin-when-cross-origin';
// Spotify's two player heights: the compact bar, and the full player with its track list.
export const PLAYER_HEIGHTS = Object.freeze({ compact: 152, full: 352 });
export const HIDE_LABEL = 'Hide player';
// The attributes the markup carries (card.mjs writes them, this file reads them).
export const HOOKS = Object.freeze({ root: 'data-spotify', slot: 'data-spotify-slot', load: 'data-spotify-load', ready: 'data-spotify-ready' });

/** A placeholder's size ("full" or "compact"; anything else is the full player) as the player's height in CSS px. */
export const playerHeight = size => (Object.hasOwn(PLAYER_HEIGHTS, size) ? PLAYER_HEIGHTS[size] : PLAYER_HEIGHTS.full);

/**
 * The player's attributes, in order, as [name, value] pairs. The address is the config's embed address and nothing
 * else; the border is taken off in widget.css (frameborder is obsolete).
 * @param {string} [size] "full" (352px, with the track list) or "compact" (152px)
 */
export const playerAttributes = (size = 'full') => [
  ['src', EMBED_URL],
  ['title', PLAYER_TITLE],
  ['width', '100%'],
  ['height', String(playerHeight(size))],
  ['loading', 'lazy'],
  ['allow', PLAYER_ALLOW],
  ['referrerpolicy', PLAYER_REFERRER],
];

// One placeholder: show its button; on a press, put the player in the slot where the button was, move focus to the
// player (its title says what it is) and offer "Hide player", which takes the player out again (that stops it) and
// gives focus back to "Load player".
function wire(card, doc) {
  const load = card.querySelector(`[${HOOKS.load}]`);
  const slot = card.querySelector(`[${HOOKS.slot}]`);
  if (!load || !slot || card.hasAttribute(HOOKS.ready)) return false;
  card.setAttribute(HOOKS.ready, '');
  const size = card.getAttribute(HOOKS.root);
  const hide = doc.createElement('button');
  hide.setAttribute('type', 'button');
  hide.className = 'spotify-hide';
  hide.textContent = HIDE_LABEL;
  hide.hidden = true;
  load.after(hide);
  let player = null;
  load.addEventListener('click', () => {
    if (player) return;
    player = doc.createElement('iframe');
    for (const [name, value] of playerAttributes(size)) player.setAttribute(name, value);
    slot.append(player);
    load.hidden = true;
    hide.hidden = false;
    player.focus();
  });
  hide.addEventListener('click', () => {
    if (!player) return;
    player.remove();
    player = null;
    hide.hidden = true;
    load.hidden = false;
    load.focus();
  });
  load.hidden = false;
  return true;
}

/** Wires every placeholder in `doc` once. Returns how many it wired. */
export function mount(doc = globalThis.document) {
  let n = 0;
  for (const card of doc.querySelectorAll(`[${HOOKS.root}]`)) if (wire(card, doc)) n += 1;
  return n;
}

// A module script runs once the page is parsed. In Node (the tests) there is no document, and nothing runs.
if (typeof document !== 'undefined') mount(document);
