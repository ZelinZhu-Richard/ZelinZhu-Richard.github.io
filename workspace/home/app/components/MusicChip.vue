<script setup>
// "Music": a quiet chip just under the header on the left, the static-page link's twin on
// the right, on both pages.
// - In the prerendered HTML it is a plain link to Richard's playlist on Spotify ("Music:
//   open playlist in Spotify" to a screen reader), so it works without JavaScript.
// - Once the app runs it is a button (no address, so pressing it never makes the browser
//   reach for Spotify) that shows or hides a small card: "Favourite songs", a note that the
//   player is Spotify's own, a "Load player" button and the plain link "Open playlist in
//   Spotify". Nothing is asked of Spotify until "Load player" is pressed; only then is the
//   iframe made, 152 px tall, or 352 px with "Show tracks".
// - Hiding the card (the chip again, Escape, or opening a stone's panel) keeps a loaded
//   player, which plays on; the chip stays in the accent colour while it does. Close (the
//   card's x) removes the iframe, which stops the playlist.
// - Opening the card turns the page's own sound off (the lo-fi music fades out); turning
//   sound on again unloads the player (SoundToggle.vue), so two things never play at once.
//   Either change is read out politely to a screen reader.
// - Focus moves into the card when it opens (to "Load player", or to the card itself when
//   its player is already loaded), to the card after "Load player" (Tab goes on into the
//   player), and back to the chip when it hides or closes. The card is not modal. Escape
//   hides it while focus is on this page; once focus is inside Spotify's player, a page
//   of its own, the player gets the keys, so Tab back out or use the chip or Close.
// - On phones the card sits over the bottom of the page, so while it shows the page makes
//   that much room (--music-card-room, home.css). home.css places it; the stone labels
//   keep clear of it (StoryStones.vue).
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useNuxtApp } from '#imports';
import content from '#build/site-content.mjs';
import { announce, spotifyCard } from '~/composables/useSpotify.js';

const { ui, spotify } = content;
/** The player's heights (px): compact, and with the track list. */
const HEIGHT = Object.freeze({ compact: 152, tracks: 352 });
const CARD_ID = 'music-card';
const TITLE_ID = 'music-card-title';
const NOTE_ID = 'music-card-note';
/** Where the card sits over the bottom of the page (home.css). */
const PHONE = '(max-width: 40rem)';
const ROOM = '--music-card-room';

const nuxtApp = useNuxtApp();
/** The client plugin's API; absent on the server. */
const contract = () => /** @type {any} */ (nuxtApp).$homeContract;
/** Set after mount: from then on the chip is a button that shows and hides the card. */
const enhanced = ref(false);
const chip = ref(/** @type {HTMLElement | null} */ (null));
const card = ref(/** @type {HTMLElement | null} */ (null));
const loadButton = ref(/** @type {HTMLButtonElement | null} */ (null));

/** The page's own sound off, so the playlist never plays over the page's own music. */
function soundOff() {
  const api = contract();
  if (!api?.sound) return;
  api.setSound(false);
  announce(ui.soundOffNotice);
}

async function open() {
  if (spotifyCard.open) return;
  soundOff();
  spotifyCard.open = true;
  await nextTick();
  if (spotifyCard.loaded) card.value?.focus({ preventScroll: true });
  else loadButton.value?.focus({ preventScroll: true });
}

/** Hides the card; a loaded player stays and plays on. @param {boolean} restoreFocus */
function hide(restoreFocus) {
  if (!spotifyCard.open) return;
  spotifyCard.open = false;
  if (restoreFocus) chip.value?.focus({ preventScroll: true });
}

/** Closes the card and removes the player, which stops it. @param {boolean} restoreFocus */
function close(restoreFocus) {
  const shown = spotifyCard.open || spotifyCard.loaded;
  spotifyCard.open = false;
  spotifyCard.loaded = false;
  spotifyCard.tracks = false;
  if (shown && restoreFocus) chip.value?.focus({ preventScroll: true });
}

async function load() {
  soundOff();
  spotifyCard.loaded = true;
  await nextTick();
  // Focus stays on this page, on the card (its name is read out); Tab goes on into the
  // player. Inside Spotify's frame, Escape would no longer reach the page.
  card.value?.focus({ preventScroll: true });
}

function toggle() {
  if (spotifyCard.open) hide(true);
  else open();
}

/** Focus is in the card, on the chip, or nowhere: hiding may move it back to the chip. */
function focusIsOurs() {
  const active = document.activeElement;
  return !active || active === document.body || active === chip.value || !!card.value?.contains(active);
}

/** Escape hides the card, unless the menu or the stone panel took this Escape first. @param {KeyboardEvent} event */
function onKeydown(event) {
  if (event.key !== 'Escape' || !spotifyCard.open || event.defaultPrevented) return;
  event.preventDefault();
  hide(focusIsOurs());
}

/** On phones, the room the shown card takes at the bottom of the page; none otherwise. */
function makeRoom() {
  const root = document.documentElement;
  const el = card.value;
  const room = spotifyCard.open && el && window.matchMedia(PHONE).matches ? Math.ceil(window.innerHeight - el.getBoundingClientRect().top) : 0;
  if (room > 0) root.style.setProperty(ROOM, `${room}px`);
  else root.style.removeProperty(ROOM);
}

watch(() => [spotifyCard.open, spotifyCard.loaded, spotifyCard.tracks], async () => {
  await nextTick();
  makeRoom();
});

onMounted(() => {
  enhanced.value = true;
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', makeRoom);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('resize', makeRoom);
  close(false);
  document.documentElement.style.removeProperty(ROOM);
});
</script>

<template>
  <button
    v-if="enhanced"
    ref="chip"
    type="button"
    class="music-chip"
    :class="{ 'is-playing': spotifyCard.loaded }"
    :aria-expanded="spotifyCard.open ? 'true' : 'false'"
    :aria-controls="spotifyCard.open ? CARD_ID : undefined"
    @click="toggle"
  >{{ ui.music }}<span class="visually-hidden">: {{ ui.musicHint }}</span></button>
  <a v-else ref="chip" class="music-chip" :href="spotify.playlistUrl">{{ ui.music }}<span class="visually-hidden">: {{ ui.musicLinkHint }}</span></a>
  <section
    v-if="spotifyCard.open || spotifyCard.loaded"
    v-show="spotifyCard.open"
    :id="CARD_ID"
    ref="card"
    class="music-card"
    role="dialog"
    aria-modal="false"
    :aria-labelledby="TITLE_ID"
    tabindex="-1"
  >
    <div class="music-card-body" data-scroll-hold-allow>
      <p :id="TITLE_ID" class="music-card-title">{{ ui.musicTitle }}</p>
      <template v-if="!spotifyCard.loaded">
        <p :id="NOTE_ID" class="music-card-note">{{ ui.playerNote }}</p>
        <button ref="loadButton" type="button" class="music-load" :aria-describedby="NOTE_ID" @click="load">
          {{ ui.loadPlayer }}<span class="cue-rule" aria-hidden="true" />
        </button>
      </template>
      <template v-else>
        <iframe
          class="music-frame"
          :src="spotify.embedUrl"
          :title="ui.playerTitle"
          width="100%"
          :height="spotifyCard.tracks ? HEIGHT.tracks : HEIGHT.compact"
          loading="lazy"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          referrerpolicy="strict-origin-when-cross-origin"
        />
        <button type="button" class="music-tracks" :aria-pressed="spotifyCard.tracks ? 'true' : 'false'" @click="spotifyCard.tracks = !spotifyCard.tracks">
          {{ ui.showTracks }}
        </button>
      </template>
      <a class="music-card-link" :href="spotify.playlistUrl">{{ ui.openPlaylist }}</a>
    </div>
    <button type="button" class="music-card-close" :aria-label="ui.close" @click="close(true)">
      <span aria-hidden="true">×</span>
    </button>
  </section>
  <p class="visually-hidden" aria-live="polite">{{ spotifyCard.notice }}</p>
</template>
