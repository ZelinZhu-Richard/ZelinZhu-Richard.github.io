// Tests for /skills/ (../page.mjs, ../style.css). Run: node --test workspace/skills/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SKILLS_HERO, skillsPage } from '../page.mjs';
import { usedSkills } from '../content.mjs';

const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');

test('the body is a string, as site/pages.mjs passes it to frame()', () => {
  assert.equal(typeof skillsPage, 'string');
  assert.match(skillsPage, /^<nav class="page-scale" aria-label="Page scale">/, 'its blocks are <main>’s own children');
});

test('the opening: About · Agent skills, the title, the lede, the jump links, the illustration', () => {
  assert.ok(skillsPage.includes('<p class="eyebrow" data-reveal="eyebrow" data-trace="start"><a href="/about/">About</a> · Agent skills</p>\n<h1 id="skills-title" data-reveal="lines" data-parallax-top="14">Skills</h1>\n<p class="lede" data-reveal="rise" data-fill>The AI agent skills I use, and the ones I create.</p>'));
  assert.ok(skillsPage.includes('<nav class="chapter-more skills-jump" aria-label="On this page" data-reveal="rise"><a href="#skills-i-use">Skills I use <span aria-hidden="true">→</span></a><a href="#skills-i-create">Skills I create <span aria-hidden="true">→</span></a></nav>'));
  assert.deepEqual(SKILLS_HERO, { src: '/scenes/skills-hero.webp', sm: '/scenes/skills-hero-sm.webp', width: 1800, height: 1500, smWidth: 900, smHeight: 750 });
  assert.ok(skillsPage.includes('<img src="/scenes/skills-hero.webp" srcset="/scenes/skills-hero-sm.webp 900w, /scenes/skills-hero.webp 1800w" sizes="min(55vw, 108vh - 104px)" alt="" width="1800" height="1500" loading="eager" fetchpriority="high" decoding="async">'));
});

test('two chapters, 01 and 02, with their leads; one dense row per skill', () => {
  const chapters = [...skillsPage.matchAll(/<section id="([\w-]+)" class="chapter" aria-labelledby="\1-title" data-trace="stop">[\s\S]*?<span class="dial" data-count>(\d\d)<\/span> ([^<]+)<\/h2>/g)].map(m => [m[1], m[2], m[3]]);
  assert.deepEqual(chapters, [['skills-i-use', '01', 'Skills I use'], ['skills-i-create', '02', 'Skills I create']]);
  assert.ok(skillsPage.includes(`data-fill>${usedSkills.length === 1 ? 'One skill so far, with a link to its source.' : `${usedSkills.length}`}`));
  assert.ok(skillsPage.includes('data-fill>My own skills will appear here, with individual pages about how I design and test them.</p>'));
  assert.equal(skillsPage.split('<li id="').length - 1, usedSkills.length);
  for (const skill of usedSkills) {
    assert.ok(skillsPage.includes(`<li id="${skill.slug}">`));
    assert.ok(skillsPage.includes(`<a href="${skill.repository}" aria-label="GitHub repository for ${skill.name} (opens in a new tab)" target="_blank" rel="noopener noreferrer">GitHub repository <span aria-hidden="true">↗</span></a>`));
  }
  for (const href of ['/about/', '/github/stars/', '/github/stars/research/']) assert.ok(skillsPage.includes(`<a href="${href}">`), href);
});

test('the stylesheet uses the tokens, scopes its instrument rules and keeps to the look', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(plain, /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i, 'colours come from tokens');
  assert.doesNotMatch(plain, /--amber|--violet|box-shadow|text-shadow|backdrop-filter|border-radius|Neoris|font-style:italic/);
  const instrument = plain.slice(plain.indexOf('html[data-look="instrument"]'));
  for (const [, head] of instrument.matchAll(/(?:^|[{}])([^{}]+)\{/g)) {
    if (head.trim().startsWith('@')) continue;
    for (const selector of head.split(/,(?![^(]*\))/)) assert.match(selector.trim(), /^html(?:\.sky-live)?\[data-look="instrument"\]/, selector);
  }
  // Every class the page uses that is its own is styled, and nothing styled is gone from the page.
  const own = new Set([...plain.matchAll(/\.(skill[\w-]*)/g)].map(m => m[1]));
  for (const name of own) assert.ok(skillsPage.includes(name), `.${name} is styled but not on the page`);
});
