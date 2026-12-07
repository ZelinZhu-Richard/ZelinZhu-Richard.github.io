<script setup>
// Section 18: the solar system inside the centre globe of the instrument on the desk. One planet per section of
// the site (content.solar); at HATCH_U the planets hatch into constellation creatures.
// - Placed: while the engine reports bodies on screen, each section's link is a small label
//   beside its planet (its creature after the hatch); drag turns the system, a click dives
//   to a body and opens its panel, whose moons are the section's subpages.
// - List: otherwise (no WebGL, before the engine reports) a plain list of the seven
//   sections, each with its planet, its creature and its moons as sub-links. It is what the
//   server renders, so the section reads without JavaScript.
// The logic is composables/useSolar.js; the words are content.solar.ui.
import { bodyName } from '~/utils/solar.js';
import { useSolar } from '~/composables/useSolar.js';

const props = defineProps({
  /** @type {import('vue').PropType<import('../utils/sections.js').StorySection>} */
  section: { type: Object, required: true },
});

const {
  words, items, root, surface, panelEl, hintEl, links, moonLinks, keep, status, hatch, reduced, placed,
  panelItem, panel, hotId, hint, hintShown, classes,
  onLabelClick, onLabelEnter, onLabelFocus, onLabelLeave, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, back, moonKey,
} = useSolar(props.section);
</script>

<template>
  <StorySection :section="section">
    <div ref="root" class="solar" :class="classes" :data-hatch="hatch" tabindex="-1">
      <div
        v-if="placed"
        ref="surface"
        class="solar-surface"
        aria-hidden="true"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @lostpointercapture="onPointerCancel"
      />
      <nav class="solar-nav" :aria-label="words.label">
        <ol class="solar-list">
          <li
            v-for="item in items"
            :key="item.id"
            class="solar-item"
            :class="{ 'is-hot': hotId === item.id, 'is-open': panelItem?.id === item.id }"
          >
            <a
              :ref="keep(links, item.id)"
              class="solar-link"
              :href="item.href"
              :data-body="item.id"
              @click="onLabelClick($event, item)"
              @pointerenter="onLabelEnter($event, item.id)"
              @pointerleave="onLabelLeave(item.id)"
              @focus="onLabelFocus(item.id)"
              @blur="onLabelLeave(item.id)"
            >
              <span class="solar-number">{{ item.number }}</span>
              <span class="solar-title">{{ item.title }}</span>
              <span v-if="placed" class="solar-name"><span class="solar-dot" aria-hidden="true">·</span>{{ bodyName(item, hatch) }}</span>
            </a>
            <template v-if="!placed">
              <p class="solar-subtitle">{{ item.subtitle }}</p>
              <p class="solar-pair">
                <span class="visually-hidden">{{ words.planet }}: </span>{{ item.planet }}
                <span aria-hidden="true"> · </span>
                <span class="visually-hidden">{{ words.creature }}: </span>{{ item.creature }}
                <span lang="zh" class="solar-zh">{{ item.creatureZh }}</span>
              </p>
              <ul v-if="item.moons.length" class="solar-moons" :aria-label="`${item.title}: ${words.moons}`">
                <li v-for="moon in item.moons" :key="moon.id">
                  <a class="solar-moon" :href="moon.href">{{ moon.title }}</a>
                </li>
              </ul>
            </template>
          </li>
        </ol>
      </nav>
      <div v-if="placed && panelItem" class="solar-moon-labels" aria-hidden="true">
        <a
          v-for="moon in panelItem.moons"
          :key="moon.id"
          :ref="keep(moonLinks, moonKey(panelItem.id, moon.id))"
          class="solar-moon-label"
          :href="moon.href"
          tabindex="-1"
          data-hidden
        >{{ moon.title }}</a>
      </div>
      <p v-if="placed" ref="hintEl" class="solar-hint" :data-hidden="hintShown ? undefined : ''">{{ hint }}</p>
      <Transition name="solar-panel" :css="!reduced">
        <aside
          v-if="panel && panelItem"
          ref="panelEl"
          class="solar-panel"
          tabindex="-1"
          aria-labelledby="solar-panel-title"
          data-scroll-hold-allow
        >
          <p class="solar-panel-number">
            {{ panel.number }}<span aria-hidden="true"> · </span>{{ panel.name }}
            <span v-if="panel.zh" lang="zh" class="solar-zh">{{ panel.zh }}</span>
          </p>
          <h2 id="solar-panel-title" class="solar-panel-title">{{ panel.title }}</h2>
          <p class="solar-panel-subtitle">{{ panel.subtitle }}</p>
          <template v-if="panel.moons.length">
            <h3 id="solar-panel-moons" class="solar-panel-moons-title">{{ panel.moonsHeading }}</h3>
            <ul class="solar-panel-moons" aria-labelledby="solar-panel-moons">
              <li v-for="moon in panel.moons" :key="moon.id">
                <a class="solar-panel-moon" :href="moon.href">{{ moon.title }}</a>
              </li>
            </ul>
          </template>
          <p v-else class="solar-panel-empty">{{ panel.empty }}</p>
          <a class="cue-link solar-panel-enter" :href="panelItem.href">
            {{ panel.enter }}<span class="cue-rule" aria-hidden="true" />
          </a>
          <button type="button" class="solar-panel-back" @click="back(true)">{{ panel.back }}</button>
        </aside>
      </Transition>
      <p class="visually-hidden" aria-live="polite">{{ status }}</p>
    </div>
  </StorySection>
</template>
