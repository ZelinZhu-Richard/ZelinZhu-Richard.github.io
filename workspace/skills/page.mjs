// /skills/ body (site/pages.mjs wraps it in the site frame), on the instrument look's markup (site/DESIGN.md
// "Markup contract"; site/instrument.mjs writes it: a leaf module, so importing it makes no cycle with site/pages.mjs).
// It stays a string, not a function: site/pages.mjs passes it to frame() as the body. Its blocks are <main>'s own
// children (no wrapper), so the drawn line finds the chapters and loops round their dials.
import { pageScale } from '../../site/ornament.mjs';
import { chapter, escape, heroScene, link, opening, word } from '../../site/instrument.mjs';
import { usedSkills } from './content.mjs';

// The opening's illustration (the asset contract in workspace/scenes).
export const SKILLS_HERO = heroScene('skills');
// Skills sits under About, outside the seven sections, so its chapters are read plainly: 01, 02.
const CHAPTERS = [['skills-i-use', '01', 'Skills I use'], ['skills-i-create', '02', 'Skills I create']];

// One dense row per skill: its name (a link to its own row), who wrote it, what it does, and its source.
const skillRow = skill => `<li id="${escape(skill.slug)}">
<div class="skill-heading"><h3><a href="#${escape(skill.slug)}" aria-label="Link to ${escape(skill.name)}">${escape(skill.name)}</a></h3><span class="skill-author">${escape(skill.author)}</span></div>
<p>${escape(skill.description)}</p>
<p class="chapter-more">${link(skill.repository, 'GitHub repository', `GitHub repository for ${skill.name}`)}</p>
</li>`;

const used = usedSkills.length;
export const skillsPage = `${pageScale(CHAPTERS.map(([id, n, name]) => ({ id, n, name })))}
${opening({
  id: 'skills-title',
  eyebrow: '<a href="/about/">About</a> · Agent skills',
  title: 'Skills',
  lede: 'The AI agent skills I use, and the ones I create.',
  after: `<nav class="chapter-more skills-jump" aria-label="On this page" data-reveal="rise">${CHAPTERS.map(([id, , name]) => `<a href="#${id}">${name} <span aria-hidden="true">→</span></a>`).join('')}</nav>`,
  art: SKILLS_HERO,
})}
${chapter('01', 'skills-i-use', 'Skills I use', `<ul class="skill-list" data-reveal="items">${usedSkills.map(skillRow).join('')}</ul>`, { lead: used === 1 ? 'One skill so far, with a link to its source.' : `${word(used)} skills so far, each with a link to its source.` })}
${chapter('02', 'skills-i-create', 'Skills I create', '', { lead: 'My own skills will appear here, with individual pages about how I design and test them.' })}
<aside class="related" data-reveal="rise"><p>More</p><a href="/about/">About me</a><a href="/github/stars/">GitHub stars</a><a href="/github/stars/research/">Research Stack</a></aside>`;
