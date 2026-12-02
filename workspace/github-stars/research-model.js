// The Research Stack's folders and filters, as the pages' script uses them (copied to /github/stars/, imported by
// research.js) and as the build does. Building and checking the catalog itself is research-catalog.mjs's, which runs at
// build time only, so nothing the page runs names another host (tools/verify.mjs).
import { filterRepos,stateFromSearch,searchFromState } from './model.js';

export const RESEARCH_DEFAULT_STATE = Object.freeze({query:'',type:'all',language:'all',sort:'newest'});
const pathPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

/** A folder's id: '' (the root) or lower-case words joined by hyphens, separated by slashes ("ai-ml/nlp"). */
export function isFolderPath(id) {
  return typeof id === 'string' && (id === '' || pathPattern.test(id));
}

export function folderUrl(id='') {
  if (!isFolderPath(id)) throw new Error(`Invalid research folder path: ${String(id)}`);
  return `/github/stars/research/${id ? `${id}/` : ''}`;
}

function getFolder(catalog,id) {
  const folder = catalog.folders.find(item=>item.id===id);
  if (!folder) throw new Error(`Unknown research folder: ${String(id)}`);
  return folder;
}

export function folderRepos(catalog,id='') {
  getFolder(catalog,id);
  const seen = new Set();
  return catalog.repos.filter(repo=> {
    if (seen.has(repo.id) || !repo.folder_ids.some(folderId=>id==='' || folderId===id || folderId.startsWith(`${id}/`))) return false;
    seen.add(repo.id);
    return true;
  });
}

export function folderChildren(catalog,id='') {
  getFolder(catalog,id);
  return catalog.folders.filter(folder=>folder.parent===id);
}

export function folderBreadcrumbs(catalog,id='') {
  const breadcrumbs = [];
  const seen = new Set();
  let folder = getFolder(catalog,id);
  while (folder) {
    if (seen.has(folder.id)) throw new Error('Cycle in research folder breadcrumbs.');
    seen.add(folder.id);
    breadcrumbs.unshift(folder);
    folder = folder.parent===null ? null : getFolder(catalog,folder.parent);
  }
  return breadcrumbs;
}

export function folderCount(catalog,id='') {
  return folderRepos(catalog,id).length;
}

export function researchStateFromSearch(search) {
  const {query,type,language,sort} = stateFromSearch(search);
  return {query,type,language,sort};
}

export function researchSearchFromState(state) {
  return searchFromState({...state,category:'all'});
}

export function filterResearchRepos(repos,{query='',type='all',language='all',sort='newest'}={}) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const matches = terms.length ? repos.filter(repo=> {
    const searchable = [repo.full_name,repo.description,repo.language,...repo.topics,repo.note].join(' ').toLocaleLowerCase();
    return terms.every(term=>searchable.includes(term));
  }) : repos;
  return filterRepos(matches,{query:'',type,language,sort,category:'all'});
}
