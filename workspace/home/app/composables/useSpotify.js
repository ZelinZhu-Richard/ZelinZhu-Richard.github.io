// The Spotify card's state, shared by the music chip (MusicChip.vue, which owns the card),
// the sound toggle (turning sound on unloads the player, so the page never plays two
// things at once) and the stones (their labels keep clear of the open card, and opening a
// stone's panel hides the card). Nothing here touches the DOM, and the server never
// changes it: on the server the card is closed.
import { reactive } from 'vue';

export const spotifyCard = reactive({
  /** The card shows. */
  open: false,
  /**
   * The Spotify iframe exists ("Load player" was pressed). Only then is anything asked of
   * Spotify. It stays while the card is hidden (the chip or Escape), so the playlist goes
   * on; only Close, or turning sound on, removes it.
   */
  loaded: false,
  /** The player shows its track list (352 px instead of 152 px). */
  tracks: false,
  /** One polite line for screen readers (MusicChip.vue renders it): when one sound source stops the other. */
  notice: '',
});

/** @type {ReturnType<typeof setTimeout> | undefined} */
let pending;
/**
 * Reads `text` out once, politely. The line is cleared first, so the same words are read
 * again the next time.
 * @param {string} text
 */
export function announce(text) {
  spotifyCard.notice = '';
  clearTimeout(pending);
  pending = setTimeout(() => { spotifyCard.notice = text; }, 60);
}
