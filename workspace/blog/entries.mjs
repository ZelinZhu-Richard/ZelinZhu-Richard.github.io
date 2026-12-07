// Everything the blog publishes: the posts in posts.mjs and the tips in tips.mjs, marked kind 'tip'.
// The site, the feed, the sitemap and the homepage panel read this list; write in posts.mjs or tips.mjs.
import { POSTS as ESSAYS } from './posts.mjs';
import { TIPS } from './tips.mjs';

export const POSTS = [...ESSAYS, ...TIPS.map(tip => ({ ...tip, kind: 'tip' }))];
