// The collection's rows and groups, as markup. The build writes every row into the page; stars.js and research.js
// (in the browser, from /github/stars/) write the filtered views with the same functions, so both read the same.
// On the instrument look (site/DESIGN.md): plain ledger rows, no icons and no badges; ↗ marks a link that leaves the
// site, and says so in words. Nothing here carries a data-reveal hook: what the scripts write after the page has loaded
// is never hidden waiting for a reveal that motion.js would not know about.
export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
// A link that leaves the site: the arrow for the eye, the words for assistive technology (site/DESIGN.md "Do").
export const OUT = '<span class="out" aria-hidden="true">↗</span><span class="visually-hidden"> (opens in a new tab)</span>';
// The icons the rows drew before the instrument look, now nothing. A visitor's browser may hold the last release's
// research-render.mjs for up to ten minutes (GitHub Pages' cache), and it imports these: without them its module
// graph would not load, and nor would search and filters. Remove them in the release after this one.
export const arrow = '';
export const star = '';
export const TYPE_LABELS = Object.freeze({
  application:'Applications',
  library:'Libraries & frameworks',
  cli:'CLI & developer tools',
  skill:'Agent skills & plugins',
  resource:'Learning & resources',
  model:'Models & datasets',
  research:'Research & experiments',
});
export const TYPE_DESCRIPTIONS = Object.freeze({
  application:'Ready-to-use apps, editors, and services, grouped by what they help you do.',
  library:'Reusable code and frameworks, organized by where they fit in a project.',
  cli:'Command-line tools and developer utilities, arranged by the work they support.',
  skill:'Skills and plugins that extend agents, grouped by the task they help with.',
  resource:'Courses, guides, and reference collections, arranged by subject and use.',
  model:'Models and datasets, grouped by the problems they address.',
  research:'Research implementations and experiments, organized by field and purpose.',
});
// A type's dial: its place among the catalog's types ("01" to "07"), the same in every filtered view.
export const typeDial = (types,id) => String(Math.max(0,types.findIndex(type=>type.id===id))+1).padStart(2,'0');

export function repoRow(repo,types,{research=false}={}) {
  const type = types.find(type => type.id === repo.type)?.label || repo.type;
  const source=research?`<span class="research-source ${repo.source==='starred'?'is-starred':'is-essential'}">${repo.source==='starred'?'Starred':'Suggested essential'}</span>`:'';
  const note=research&&repo.note?`<p class="research-use">${escape(repo.note)}</p>`:'';
  return `<li class="repo-row"><div class="repo-copy"><a class="repo-name" href="${escape(repo.url)}" target="_blank" rel="noopener noreferrer"><span class="repo-owner">${escape(repo.full_name.split('/')[0])} / </span><span class="repo-title">${escape(repo.name)}</span> ${OUT}</a><p dir="auto">${escape(repo.description || 'No description provided on GitHub.')}</p>${note}<p class="repo-meta">${source}<span>${escape(repo.language || 'Language unspecified')}</span><span class="repo-stars">${repo.stars.toLocaleString('en-US')} ${repo.stars===1?'star':'stars'}<span class="visually-hidden"> on GitHub</span></span>${repo.archived ? '<span class="archived">Archived</span>' : ''}${repo.topics.slice(0,2).map(topic => `<span class="repo-topic">${escape(topic)}</span>`).join('')}</p></div><span class="repo-type">${escape(type)}</span></li>`;
}

export function renderTypeGroups(groups,types,{overview=false,limits={},staticContent=false}={}) {
  return groups.map(group => {
    const typeId = escape(group.id);
    const typeLabel = TYPE_LABELS[group.id] || group.label;
    const openType = overview && !staticContent ? `<button class="view-pile" data-type="${typeId}" data-open-type="true" type="button">View all ${group.repos.length}<span class="visually-hidden"> ${escape(typeLabel)}</span><span aria-hidden="true"> →</span></button>` : '';
    const purposes = group.purposes.map(purpose => {
      const purposeId = escape(purpose.id);
      const id = `type-${typeId}-pile-${purposeId}`;
      const requested = Number(limits[purpose.id]);
      const limit = staticContent ? Infinity : overview ? 1 : Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 12;
      const shown = purpose.repos.slice(0,limit);
      const remaining = purpose.repos.length - shown.length;
      const openPurpose = overview && remaining && !staticContent ? `<button class="view-pile" data-type="${typeId}" data-purpose="${purposeId}" data-open-purpose="true" type="button">View all ${purpose.repos.length}<span class="visually-hidden"> in ${escape(purpose.label)} · ${escape(typeLabel)}</span><span aria-hidden="true"> →</span></button>` : '';
      const more = !overview && remaining && !staticContent ? `<button class="load-more" data-type="${typeId}" data-more="${purposeId}" type="button">Show ${Math.min(24,remaining)} more <span>(${remaining} remaining)</span><span class="visually-hidden"> in ${escape(purpose.label)} · ${escape(typeLabel)}</span></button>` : '';
      return `<section class="repo-pile" id="${id}" aria-labelledby="${id}-heading"><div class="pile-heading"><div><h3 id="${id}-heading">${escape(purpose.label)} <span class="pile-count">${purpose.repos.length}</span></h3><p>${escape(purpose.description)}</p></div>${openPurpose}</div><ul class="repo-list">${shown.map(repo=>repoRow(repo,types)).join('')}</ul>${more}</section>`;
    }).join('');
    return `<section class="repo-type-group" id="type-${typeId}" aria-labelledby="type-heading-${typeId}"><div class="type-heading"><div><h2 id="type-heading-${typeId}"><span class="dial">${typeDial(types,group.id)}</span> ${escape(typeLabel)} <span class="type-count">${group.repos.length}</span></h2><p>${escape(TYPE_DESCRIPTIONS[group.id] || group.description || '')}</p></div>${openType}</div><div class="type-purpose-list">${purposes}</div></section>`;
  }).join('');
}
