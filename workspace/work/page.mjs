// /work/ body on the instrument look's markup (site/DESIGN.md "Markup contract"): an opening beside the page's
// illustration, every project as a readout of links, then one chapter per group with its giant numeral and pinned
// heading, its projects as dense rows (the large type is for the opening and the chapter heads, not every row).
// Every fact comes from site/content.mjs. site/pages.mjs wraps workPage() in the site frame; it imports this module,
// so the shared markup comes from site/instrument.mjs, a leaf module, never from site/pages.mjs.
// A row's parts are the ones /projects/, /fun/ and /art/ use for a project (the facts as a spec, the links as a
// chapter's links, a screenshot on a plate, a code excerpt on the inset), so a project reads the same on every page.
import { LINKS, PROJECTS } from '../../site/content.mjs';
import { pageScale } from '../../site/ornament.mjs';
import { artifact, chapter, escape, heroScene, link, opening, rule, shot, two, word } from '../../site/instrument.mjs';

// The opening's illustration (the asset contract in workspace/scenes).
export const WORK_HERO = heroScene('work');
const counts = projects => ({
  total: word(projects.length),
  research: word(projects.filter(p => p.group === 'research').length),
  site: word(projects.filter(p => p.group === 'site').length),
});
// The totals come from the data, so adding a project cannot leave a wrong total behind (the page's description too).
export const WORK_COUNTS = Object.freeze(counts(PROJECTS));
// The groups, in page order: [group, chapter id, heading, lead]. Work is not one of the seven sections, so its
// chapters are read plainly (01, 02).
export const WORK_GROUPS = Object.freeze([
  ['research', 'quant', 'Quant and AI evaluation', 'Longer projects. All Python.'],
  ['site', 'on-this-site', 'On this site', 'Things that live on this site. Open them.'],
]);

const facts = p => `<dl class="spec spec--facts" data-reveal="items">
<div><dt>Year</dt><dd>${escape(p.year)}</dd></div>
<div><dt>Role</dt><dd>${escape(p.role)}</dd></div>
<div><dt>Stack</dt><dd>${escape(p.stack)}</dd></div>
<div><dt>Status</dt><dd>${escape(p.status)}</dd></div>
</dl>`;
// The project's artifact: a screenshot (the first picture on a page is above the fold, so not lazy) or a code excerpt.
const media = (p, n) => p.image ? shot(p.image, { eager: n === 1 }) : p.artifact ? artifact(p.artifact) : '';

/**
 * One project as a dense row: its number, name and context; the one-liner, the write-up, the facts and its links;
 * then its artifact. h: the heading level (h3 under a group's chapter heading).
 */
export const workItem = (p, n, { h = 'h3' } = {}) => `<article class="work-item work-item--${p.group}" id="${escape(p.id)}">
<header class="work-head">
<p class="work-num">${two(n)}</p>
<${h}>${escape(p.name)}</${h}>
<p class="work-context">${escape(p.context)}</p>
</header>
<div class="work-body">
<p class="work-summary" data-reveal="rise">${escape(p.oneLiner)}</p>
<p class="work-desc" data-reveal="lines">${escape(p.desc)}</p>
${facts(p)}
<p class="chapter-more" data-reveal="rise">${link(p.live, p.liveLabel || 'Open')}${link(p.repo, 'Source', `Source for ${p.name}`)}</p>
</div>${media(p, n) ? `\n${media(p, n)}` : ''}
</article>`;

/** The /work/ body. projects: the list to show (site/content.mjs unless a test passes one). */
export function workPage(projects = PROJECTS) {
  const c = counts(projects);
  // Numbered across the page in the order of the groups, as the readout lists them.
  const ordered = WORK_GROUPS.flatMap(([group]) => projects.filter(p => p.group === group));
  const number = new Map(ordered.map((p, i) => [p.id, i + 1]));
  const groups = WORK_GROUPS.map(([group, id, title, lead], i) => ({ id, title, lead, dial: two(i + 1), list: projects.filter(p => p.group === group) })).filter(g => g.list.length);
  return `${pageScale(groups.map(g => ({ id: g.id, n: g.dial, name: g.title })))}
${opening({
    id: 'work-title',
    eyebrow: 'Things I’ve built · 2025–2026',
    title: 'Work',
    lede: `${c.total} projects. ${c.research} are quant and AI evaluation work. ${c.site} live on this site: three camera toys, a short film and a habit game. The source for all of them is on GitHub.`,
    art: WORK_HERO,
  })}
<nav class="work-index" aria-label="Projects on this page">
${rule('down')}
<ol data-reveal="items">${ordered.map(p => `<li><a href="#${escape(p.id)}"><span class="dial" aria-hidden="true">${two(number.get(p.id))}</span> <span class="work-index-name">${escape(p.name)}</span> <span class="work-index-year">${escape(p.year)}</span></a></li>`).join('')}</ol>
</nav>
${groups.map(g => chapter(g.dial, g.id, escape(g.title), `<div class="work-list">
${g.list.map(p => workItem(p, number.get(p.id))).join('\n')}
</div>`, { lead: g.lead })).join('\n')}
<aside class="related" data-reveal="rise">
<p>More context</p>${link('/research/', 'Research')}${link('/about/', 'About me')}${link(LINKS.resume, 'CV (PDF)')}</aside>`;
}
