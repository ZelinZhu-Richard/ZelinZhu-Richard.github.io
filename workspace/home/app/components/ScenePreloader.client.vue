<script setup>
// A hairline at the top and a small mono count while the engine loads (scene.load's
// onProgress). It never covers text or takes input, and it only appears if loading takes
// longer than a moment (CSS delay). The count steps aside while the music card shows
// (on phones the card takes the bottom of the screen, where the count sits).
import { computed } from 'vue';
import content from '#build/site-content.mjs';
import { HOME_WEBGL } from '~~/contract.mjs';
import { sceneState } from '~/composables/useScene.js';
import { spotifyCard } from '~/composables/useSpotify.js';

const { ui } = content;
const visible = computed(() => sceneState.webgl === HOME_WEBGL.on && sceneState.loading);
const percent = computed(() => Math.round(sceneState.loadProgress * 100));
</script>

<template>
  <Transition name="preloader">
    <div v-if="visible" class="preloader" aria-hidden="true">
      <span class="preloader-bar" :style="{ transform: `scaleX(${sceneState.loadProgress})` }" />
      <span v-show="!spotifyCard.open" class="preloader-label">{{ ui.loading }} {{ percent }}%</span>
    </div>
  </Transition>
</template>
