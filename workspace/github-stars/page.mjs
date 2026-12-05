// The GitHub stars pages on the instrument look (site/DESIGN.md; this folder's DESIGN.md): /github/stars/ and the
// Research Stack's 21 folder pages, each the site's frame (site/pages.mjs instrumentPage()) around one body:
//   an opening with the shelf hero (opening--compact: the lists are the point, so the opening is shorter than a
//   section page's), its eyebrow a trail on the Research Stack's pages and its title smaller on a folder's
//   (opening--folder); the two views of the collection at its foot;
//   the shelf: a graduated rule, then a rail (the type index, or the folder tree), sticky beside the list on wide
//   screens, and the list itself, every row in the markup, dense, in plain ledger rows;
//   the closing links.
// Build time only (not copied to the site): it imports the site's frame, which the browser never needs.
import { instrumentPage } from '../../site/pages.mjs';
import { SCENES, escape, link, opening, rule } from '../../site/instrument.mjs';
import { filterRepos,groupByType } from './model.js';
import { renderTypeGroups,TYPE_LABELS } from './render.mjs';
import { collectionNavigation,renderChildFolders,renderFolderTree,renderResearchRows } from './research-render.mjs';
import { folderBreadcrumbs,folderRepos,folderUrl } from './research-model.js';

// Every page here shows the same picture: one bay of the bookshelf (the asset contract in workspace/scenes).
export const STARS_HERO = SCENES.shelf;
const dateOf = iso => new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'America/New_York'}).format(new Date(iso));
const count = n => n.toLocaleString('en-US');
const plural = (n,one,many=`${one}s`) => `${count(n)} ${n===1?one:many}`;
const languages = repos => [...new Set(repos.map(repo=>repo.language||'Unspecified'))].sort();
const sorts = '<option value="newest">Recently starred</option><option value="popular">Most GitHub stars</option><option value="updated">Recently updated</option><option value="name">Name A–Z</option>';

/** /github/stars/: every starred repository, by type, then by purpose. catalog: data/stars.json. */
export function starsIndexBody(catalog) {
  const groups = groupByType(filterRepos(catalog.repos),catalog.types,catalog.categories);
  const date = dateOf(catalog.fetched_at);
  return `${opening({
    id: 'stars-title',
    eyebrow: `A reference shelf · ${plural(catalog.total,'repository','repositories')}`,
    title: 'GitHub stars',
    lede: 'Repositories I have starred on GitHub, sorted by what they are, then by what they do.',
    after: collectionNavigation('all'),
    art: STARS_HERO,
    modifier: 'opening--compact',
  })}
<section class="shelf" aria-labelledby="collection-title">
${rule('down')}
<div class="shelf-rail" data-reveal="rise">
<p class="shelf-label" id="pile-label">Browse by type</p>
<nav id="pile-navigation" aria-labelledby="pile-label"><a class="pile-link" href="#collection" data-type="all" aria-current="true"><span>All stars</span><span class="pile-count">${catalog.total}</span></a>${catalog.types.map(type=>`<a class="pile-link" href="#type-${escape(type.id)}" data-type="${escape(type.id)}"><span>${escape(TYPE_LABELS[type.id] || type.label)}</span><span class="pile-count">${catalog.repos.filter(repo=>repo.type===type.id).length}</span></a>`).join('')}</nav>
<a class="download-link" href="/github/stars/stars.json" download>Download stars.json</a>
</div>
<div class="shelf-body" id="collection">
<div class="collection-heading" data-reveal="rise"><h2 id="collection-title">The collection</h2><p>${catalog.types.length} types · ${catalog.categories.length} purposes <span aria-hidden="true">·</span> Snapshot <time datetime="${escape(catalog.fetched_at)}">${date}</time></p></div>
<p class="collection-note" data-reveal="lines">Each repository has one type, such as library or CLI tool, and one purpose pile, such as AI agents. The list is a dated snapshot of my stars. Pick a type to see its purpose piles. Filter by purpose or language, or search names, descriptions and topics. Stars are bookmarks, not endorsements.</p>
<noscript><p class="fallback-note">All ${catalog.total} repositories are listed below. Enable JavaScript for search, filters, and sorting.</p></noscript>
<div id="enhancement-status" role="status" class="enhancement-status" hidden>Loading search and filters…</div>
<form id="search-form" role="search" class="search-bar enhanced" hidden><label for="repo-search" class="visually-hidden">Search repositories, descriptions, and topics</label><input id="repo-search" type="search" name="q" placeholder="Search names, descriptions, topics…" autocomplete="off"><button id="clear-search" type="button" hidden>Clear search</button><button type="submit" class="visually-hidden">Search</button></form>
<div class="filter-bar enhanced" hidden><label>Purpose<select id="purpose-filter"><option value="all">All purposes</option>${catalog.categories.map(category=>`<option value="${escape(category.id)}">${escape(category.label)}</option>`).join('')}</select></label><label>Language<select id="language-filter"><option value="all">All languages</option>${languages(catalog.repos).map(language=>`<option>${escape(language)}</option>`).join('')}</select></label><label class="sort-label">Sort<select id="sort-filter">${sorts}</select></label></div>
<div class="results-summary"><p id="result-count" role="status" aria-live="polite" aria-atomic="true">${catalog.total} repositories in ${catalog.types.length} types</p><button type="button" id="reset-filters" hidden>Reset filters</button></div>
<div id="repository-results">${renderTypeGroups(groups,catalog.types,{staticContent:true})}</div>
</div>
</section>
<aside class="related" data-reveal="rise">
<p>More</p>${link(catalog.source,'My stars on GitHub, unsorted')}${link('/github/stars/research/','Research Stack')}<a href="/github/stars/stars.json" download>Download stars.json</a></aside>`;
}

// The trail above a folder: GitHub stars, the Research Stack and the folders down to this one (this one last, not a link).
const crumbsFor = (catalog,id) => [
  { href: '/github/stars/', label: 'GitHub stars' },
  ...folderBreadcrumbs(catalog,id).map((folder,i,all) => (i === all.length - 1 ? { label: folder.label } : { href: folderUrl(folder.id), label: folder.label, attrs: `data-folder-link="${escape(folder.id)}"` })),
];

/** One Research Stack page: its folder tree, its subfolders and every tool in it. catalog: research-catalog.mjs's. */
export function researchBody(catalog,folder) {
  const repos = folderRepos(catalog,folder.id);
  const starred = repos.filter(repo=>repo.source==='starred').length;
  const root = folder.id === '';
  return `${opening({
    id: 'research-stack-title',
    crumbs: crumbsFor(catalog,folder.id),
    title: root ? 'Research Stack' : escape(folder.label),
    lede: root ? 'Tools for each step from a research question to a paper.' : escape(folder.description),
    after: collectionNavigation('research'),
    art: STARS_HERO,
    modifier: root ? 'opening--compact' : 'opening--compact opening--folder',
  })}
<section class="shelf shelf--research" aria-label="Folders and tools">
${rule('down')}
<div class="shelf-rail research-index" data-reveal="rise">${renderFolderTree(catalog,folder.id)}<p class="tree-note">A tool can belong in several folders. Each folder counts it once.</p></div>
<div class="shelf-body research-content" id="folder-contents">
${root ? '<p class="research-about" data-reveal="lines">Libraries, tools, agent skills and references, filed by field and by task. Some come from my GitHub stars; the rest are suggested essentials I added.</p>\n' : ''}${renderChildFolders(catalog,folder.id)}
<section class="research-tools" aria-labelledby="tools-heading"><div class="collection-heading" data-reveal="rise"><h2 id="tools-heading">${root?'All research tools':'Tools in this folder'}</h2><p>${plural(repos.length,'tool')} <span aria-hidden="true">·</span> ${count(starred)} starred <span aria-hidden="true">·</span> ${plural(repos.length-starred,'suggested essential')}</p></div>
<p class="research-legend" data-reveal="lines">Starred tools come from my GitHub bookmarks. Suggested essentials are additional tools selected for this collection.</p>
<p id="research-status" class="enhancement-status" role="status" hidden>Loading search and filters…</p>
<form class="search-bar enhanced" id="research-search-form" role="search" hidden><label class="visually-hidden" for="research-query">Search research tools</label><input id="research-query" type="search" placeholder="Search tools, descriptions, and uses…" autocomplete="off"><button type="button" id="research-clear" hidden>Clear search</button><button type="submit" class="visually-hidden">Search</button></form>
<div class="filter-bar enhanced research-filters" hidden><label>Type<select id="research-type"><option value="all">All types</option>${catalog.types.map(type=>`<option value="${escape(type.id)}">${escape(TYPE_LABELS[type.id]||type.label)}</option>`).join('')}</select></label><label>Language<select id="research-language"><option value="all">All languages</option>${languages(catalog.repos).map(language=>`<option>${escape(language)}</option>`).join('')}</select></label><label class="sort-label">Sort<select id="research-sort">${sorts}</select></label></div>
<div class="results-summary"><p id="research-count" role="status" aria-live="polite" aria-atomic="true">${repos.length} tools in ${root?'Research Stack':'this folder'}</p><button type="button" id="research-reset" hidden>Reset filters</button></div>
<div id="research-results"><ul class="repo-list">${renderResearchRows(repos,catalog.types)}</ul></div>
<noscript><p class="fallback-note">All tools in this folder are listed above. Search and filters are available with JavaScript; folder browsing works without it.</p></noscript>
</section>
<p class="shelf-note">Suggested essential metadata checked <time datetime="${escape(catalog.fetched_at)}">${dateOf(catalog.fetched_at)}</time>.</p>
</div>
</section>
<aside class="related" data-reveal="rise">
<p>More</p>${link('/github/stars/','All GitHub stars')}<a href="/github/stars/research.json" download>Download the research collection</a></aside>`;
}

const STARS_DESCRIPTION = total => `${total} repositories from Richard Zhu’s GitHub stars, sorted by type and purpose: AI agents, developer tools, research code, creative projects and more.`;

/**
 * Every GitHub stars page, as a Map of its file in the built site ('github/stars/index.html') to its HTML.
 * stars: data/stars.json; research: createResearchCatalog()'s (research-catalog.mjs).
 */
export function starsPages(stars,research) {
  const files = new Map([['github/stars/index.html', instrumentPage('/github/stars/','GitHub Stars',STARS_DESCRIPTION(stars.total),starsIndexBody(stars),{ stylesheet: '/github/stars/stars.css', script: '/github/stars/stars.js', bodyClass: 'stars-page' })]]);
  for (const folder of research.folders) {
    const path = folderUrl(folder.id);
    const title = folder.id === '' ? 'Research Stack' : `${folder.label} — Research Stack`;
    files.set(`${path.slice(1)}index.html`, instrumentPage(path,title,folder.description,researchBody(research,folder),{ stylesheet: ['/github/stars/stars.css','/github/stars/research.css'], script: '/github/stars/research.js', bodyClass: 'stars-page research-page', bodyAttrs: `data-research-folder="${escape(folder.id)}"` }));
  }
  return files;
}
