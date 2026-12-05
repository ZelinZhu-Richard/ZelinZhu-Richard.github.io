// The Spotify card's markup, written at build time (site/pages.mjs puts it in the Fun page's "Favourite songs"
// chapter). It names no Spotify address but the plain link to the playlist: the player's address lives in
// config.mjs, and only widget.js uses it, when the visitor presses "Load player". Without JavaScript the button stays
// hidden (it ships with the hidden attribute, which widget.js lifts) and the link is the way in.
import { escape, link } from '../../site/instrument.mjs';
import { PLAYLIST_URL } from './config.mjs';
import { HOOKS, playerHeight } from './widget.js';

export const SPOTIFY_ASSETS = Object.freeze({ stylesheet: '/spotify/widget.css', script: '/spotify/widget.js' });
export const LOAD_LABEL = 'Load player';
export const OPEN_LABEL = 'Open playlist in Spotify';
export const SPOTIFY_NOTE = 'The player is Spotify’s own. It loads from Spotify, under Spotify’s privacy policy, only when you ask for it.';
export const NOSCRIPT_NOTE = 'It needs JavaScript; the link below opens the playlist on Spotify instead.';

/**
 * A click-to-load card for the player, then the plain link to the playlist under it (the site's new-tab convention:
 * ↗ and "(opens in a new tab)").
 * @param {{ id: string, size?: 'full' | 'compact' }} options id: the chapter's id, for the note's id; size: the
 *   player's height (352px with the track list, or the 152px bar)
 */
export function spotifyCard({ id, size = 'full' }) {
  if (!/^[a-z][\w-]*$/.test(id || '')) throw new Error(`spotifyCard: an id for the note, not ${id}`);
  const name = playerHeight(size) === 352 ? 'full' : 'compact';
  return `<div class="spotify-card" ${HOOKS.root}="${name}">
<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
<p class="spotify-note" id="${escape(id)}-note">${escape(SPOTIFY_NOTE)}</p>
<noscript><p class="spotify-note">${escape(NOSCRIPT_NOTE)}</p></noscript>
<div class="spotify-slot" ${HOOKS.slot}></div>
<div class="spotify-actions"><button type="button" class="spotify-load" ${HOOKS.load} aria-describedby="${escape(id)}-note" hidden>${escape(LOAD_LABEL)}</button></div>
</div>
<p class="chapter-more spotify-open">${link(PLAYLIST_URL, OPEN_LABEL)}</p>`;
}
