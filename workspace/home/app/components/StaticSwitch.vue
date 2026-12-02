<script setup>
// "Switch to static page": a quiet line under the header's tools, on both pages, at every
// scroll position. A plain <a>, never a NuxtLink: /static/ is not part of this app, so the
// trip is an ordinary full page load. It is in the prerendered HTML and nothing hides it, so
// it works without JavaScript, without WebGL and under reduced motion. home.css places it.
import content from '#build/site-content.mjs';
import { STATIC_PAGE_PATH } from '~~/contract.mjs';

const { ui } = content;
</script>

<template>
  <a class="static-switch" :href="STATIC_PAGE_PATH">{{ ui.staticPage }}</a>
</template>
