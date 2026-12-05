// The Research Stack's folder tree, subfolders and rows, as markup: the build writes them into every folder page and
// research.js (in the browser) writes the filtered rows with the same functions. On the instrument look: no icons; the
// tree's branches open on a drawn chevron, the current folder is marked with an aurora tick.
import { escape,repoRow } from './render.mjs';
import { folderUrl,folderChildren,folderCount } from './research-model.js';

// The two views of the collection, All Stars and Research Stack, the current one marked like the header's section.
export function collectionNavigation(active='all') {
  return `<nav class="collection-views" aria-label="Collection views" data-reveal="rise"><a href="/github/stars/"${active==='all'?' aria-current="page"':''}>All Stars</a><a href="/github/stars/research/"${active==='research'?' aria-current="page"':''}>Research Stack</a></nav>`;
}

function treeLink(catalog,folder,current,label=folder.label) {
  return `<a class="tree-link" data-folder-link="${escape(folder.id)}" href="${folderUrl(folder.id)}"${folder.id===current?' aria-current="page"':''}><span>${escape(label)}</span><span class="folder-count">${folderCount(catalog,folder.id)}</span></a>`;
}

export function renderFolderTree(catalog,current='') {
  const root=catalog.folders.find(folder=>folder.id==='');
  function branch(folder) {
    const children=folderChildren(catalog,folder.id);
    if(!children.length) return `<li>${treeLink(catalog,folder,current)}</li>`;
    const selected=current===folder.id || current.startsWith(`${folder.id}/`);
    const open=selected || (current==='' && folder.id==='general');
    return `<li><details class="tree-branch"${open?' open':''}><summary${selected?' class="contains-current"':''}><span class="tree-chevron" aria-hidden="true"></span><span>${escape(folder.label)}</span><span class="folder-count">${folderCount(catalog,folder.id)}</span></summary><ul><li>${treeLink(catalog,folder,current,`All ${folder.label}`)}</li>${children.map(branch).join('')}</ul></details></li>`;
  }
  return `<details class="research-tree-disclosure" open><summary>Browse folders<span class="disclosure-hint">Expand or collapse</span></summary><nav aria-label="Research folders">${treeLink(catalog,root,current,'All research tools')}<ul class="folder-tree">${folderChildren(catalog,'').map(branch).join('')}</ul></nav></details>`;
}

// A folder's subfolders, one row each (the shared .index-list): the name and how many tools it holds, what is in it,
// an aurora arrow; the whole row is the link.
export function renderChildFolders(catalog,current='') {
  const children=folderChildren(catalog,current);
  if(!children.length) return '';
  return `<section class="child-folders" aria-labelledby="child-folders-heading"><h2 id="child-folders-heading">Subfolders</h2><ul class="index-list" data-reveal="items">${children.map(folder=>`<li><a data-folder-link="${escape(folder.id)}" href="${folderUrl(folder.id)}"><span class="index-name">${escape(folder.label)} <span class="folder-count">${folderCount(catalog,folder.id)}<span class="visually-hidden"> tools</span></span></span> <span class="index-hint">${escape(folder.description)}</span> <span class="index-go" aria-hidden="true">→</span></a></li>`).join('')}</ul></section>`;
}

export function researchRepoRow(repo,types) {
  return repoRow(repo,types,{research:true});
}

export function renderResearchRows(repos,types) {
  return repos.map(repo=>researchRepoRow(repo,types)).join('');
}
