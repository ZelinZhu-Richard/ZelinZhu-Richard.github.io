<script setup>
// Sound on or off: the one toggle (aria-pressed) for everything the page plays, the stones'
// hover notes and the music (a lo-fi beat made in code, music/ambient.js). Off on every page
// load. A press turns both on (the music fades in over 2 s); the next press turns both off
// (it fades out over 1.5 s). The choice is written to localStorage (useSound.js,
// SOUND_KEY), but a new page never starts audio by itself. It goes through the window
// contract, so window.__home.setSound and this button always agree. Audio is unlocked
// inside the click itself, the one place browsers let it start.
// The page never plays two things at once: opening the Spotify card turns sound off
// (MusicChip.vue), and turning sound on here unloads the Spotify player (read out politely
// to a screen reader). Its description says what "on" plays: the music and the hover notes.
// Hidden without JavaScript (CSS).
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useNuxtApp } from '#imports';
import content from '#build/site-content.mjs';
import { HOME_EVENTS, HOME_GLOBAL } from '~~/contract.mjs';
import { sceneState } from '~/composables/useScene.js';
import { disposeMusic, setMusic, storeSound, unlockAudio } from '~/composables/useSound.js';
import { announce, spotifyCard } from '~/composables/useSpotify.js';

const { ui } = content;
const HINT_ID = 'sound-hint';
const on = ref(false);
const nuxtApp = useNuxtApp();
/** The client plugin's API; absent on the server. */
const contract = () => /** @type {any} */ (nuxtApp).$homeContract;

/** @param {boolean} value */
function apply(value) {
  on.value = value;
  storeSound(value);
  setMusic(value);
}

function toggle() {
  const next = !on.value;
  if (next) {
    unlockAudio();
    if (spotifyCard.loaded) announce(ui.playerClosedNotice);
    spotifyCard.loaded = false;
  }
  const api = contract();
  if (api) api.setSound(next);
  else apply(next);
}

/** @param {Event} event */
function onSound(event) {
  apply(!!(/** @type {CustomEvent} */ (event).detail?.sound));
}

onMounted(() => {
  window.addEventListener(HOME_EVENTS.sound, onSound);
  on.value = !!(/** @type {any} */ (window))[HOME_GLOBAL]?.sound;
  if (on.value) setMusic(true);
});
onBeforeUnmount(() => {
  window.removeEventListener(HOME_EVENTS.sound, onSound);
  disposeMusic();
});
</script>

<template>
  <button
    type="button"
    class="sound-toggle"
    :class="{ 'is-still': sceneState.reducedMotion }"
    :aria-pressed="on ? 'true' : 'false'"
    :aria-describedby="HINT_ID"
    @click="toggle"
  >
    <span class="sound-label">{{ ui.sound }}</span>
    <span class="sound-bars" aria-hidden="true"><span /><span /><span /></span>
  </button>
  <span :id="HINT_ID" class="visually-hidden">{{ ui.soundHint }}</span>
</template>
