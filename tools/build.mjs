import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { relative, sep } from 'node:path';
import { pages } from '../site/pages.mjs';
import { verifyManifest } from './manifest.mjs';
import { buildFlash } from '../workspace/flash/build.mjs';
import { buildPaperPiano } from '../workspace/ppiano/build.mjs';
import { buildGym } from '../workspace/gym/build.mjs';
import { buildDomainExpansion } from '../workspace/domainexp/build.mjs';
import { buildSkills } from '../workspace/skills/build.mjs';
import { buildVideo } from '../workspace/video/build.mjs';
import { buildDemos } from '../workspace/demos/build.mjs';
import { projectPages } from '../workspace/demos/projects.mjs';
import { buildSpotify } from '../workspace/spotify/build.mjs';
import { buildRepolarisdm } from '../workspace/repolarisdm/build.mjs';
import { buildBlog } from '../workspace/blog/build.mjs';
import { POSTS } from '../workspace/blog/entries.mjs';
import { sitemapXml } from './sitemap.mjs';
import { buildChoices } from '../workspace/choices/build.mjs';
import { buildDaily } from '../workspace/daily/build.mjs';
import { buildHq } from '../workspace/hq/build.mjs';
import { buildSharkBackground } from '../workspace/ascii-sharks/build.mjs';
import { buildStars } from '../workspace/github-stars/build.mjs';
import { buildDukeStories } from '../workspace/duke-stories/build.mjs';
import { buildWork } from '../workspace/work/build.mjs';
import { buildPaper } from '../workspace/paper/build.mjs';
import { buildStones } from '../workspace/stones/build.mjs';
import { buildPortrait } from '../workspace/portrait/build.mjs';
import { buildTagBubbles } from '../workspace/tag-bubbles/build.mjs';
import { buildHeroName } from '../workspace/hero-name/build.mjs';
import { buildMusic } from '../workspace/music/build.mjs';
import { buildColophon, finishColophon } from '../workspace/colophon/build.mjs';
import { buildPalette } from '../workspace/palette/build.mjs';
import { buildOg } from '../workspace/og/build.mjs';
import { buildHome, shipsFromPublic } from '../workspace/home/build.mjs';
import { buildMotion } from '../workspace/motion/build.mjs';
import { buildCanvasUi } from '../workspace/canvasui/build.mjs';
import { buildSkyfield } from '../workspace/skyfield/build.mjs';
import { buildScenes } from '../workspace/scenes/build.mjs';
import { buildStatic } from '../workspace/static/build.mjs';
import { buildZoom } from '../workspace/zoom/build.mjs';
import { buildHeima } from '../workspace/heima/build.mjs';
import { buildBackprop } from '../workspace/backprop/build.mjs';
import { buildClaudes } from '../workspace/claudes/build.mjs';
import { siteIndex } from '../workspace/palette/index.mjs';
await verifyManifest();
await rm('dist', { recursive: true, force: true });
// public/ still holds the captured phoenix homepage (asset-manifest.json covers it), but / and /contacts/ are
// workspace/home's Nuxt release now: the old runtime stays out of dist/, and its two fonts, which every other
// page uses, keep shipping at their URLs.
await cp('public', 'dist', { recursive: true, filter: source => shipsFromPublic(relative('public', source).split(sep).join('/')) });
// The homepage and Contact page, with the site index (workspace/palette/index.mjs) at the end of both.
await buildHome('dist', { index: siteIndex() });
for (const [file, html] of pages()) {
  await mkdir(`dist/${file.substring(0, file.lastIndexOf('/') + 1)}`, { recursive: true });
  await writeFile(`dist/${file}`, html);
}
await buildWork('dist');
await buildPaper('dist');
await buildFlash('dist');
await buildPaperPiano('dist');
await buildGym('dist');
await buildDomainExpansion('dist');
await buildVideo('dist');
await buildDemos('dist');
// The Spotify player's script, config and card style (/spotify/), which the Fun page's Favourite songs chapter loads.
await buildSpotify('dist');
await buildPortrait('dist');
await buildTagBubbles('dist');
await buildClaudes('dist');
await buildSkills('dist');
await buildRepolarisdm('dist');
await buildBlog('dist');
await buildColophon('dist');
await buildChoices('dist');
await buildDaily('dist');
await buildHq('dist');
const researchUrls = await buildStars('dist');
await buildDukeStories('dist');
await buildStones('dist');
await buildHeroName('dist');
await buildMusic('dist');
// The instrument pages' motion (/motion/), Canvas UI effects (/canvasui/) and live sky (/skyfield/, which
// motion.js loads after the page; without it the pages keep their CSS sky), and their scene illustrations
// (/scenes/, the asset contract in workspace/scenes/build.mjs and SCENES in site/pages.mjs).
await buildMotion('dist');
await buildCanvasUi('dist');
await buildSkyfield('dist');
await buildScenes('dist');
// These two edit pages other steps wrote, so they come after every step that writes HTML.
await buildPalette('dist');
await buildSharkBackground('dist');
// The static page (/static/, workspace/static): written after the sharks' pass, because it loads nothing but its own
// stylesheet and one painting (tools/verify.mjs holds it to that), and before the share cards, which give it its own.
// Its paintings are made by another step: a missing or wrong one is reported at the very end, after everything else.
const staticProblems = await buildStatic('dist');
// "Richard, All the Way Down" (/art/zoom/, workspace/zoom): also after the sharks' pass (its page loads only its own
// stylesheet, the viewer and the scenes; tools/verify.mjs holds it to that) and before the share cards. Its scenes and
// scenes.json are made by another step: what is missing or wrong is reported at the very end, like the static page's.
const zoomProblems = await buildZoom('dist');
// "Dark Horses" (/art/heima/, workspace/heima): the ink film's own page, and the same film as the homepage's opening (added to
// dist/index.html outside the Nuxt root). Also after the sharks' pass and before the share cards.
await buildHeima('dist');
// "Beat Backprop" (/backprop/, workspace/backprop): the neural network bench Fun opens. Also after the sharks' pass and
// before the share cards.
await buildBackprop('dist');
await buildOg('dist');
await writeFile('dist/.nojekyll', '');
const urls = ['/', '/work/', '/projects/', '/about/', '/research/', '/research/qbench/', '/art/', '/art/zoom/', '/art/heima/', '/fun/', '/blog/', '/skills/', '/colophon/', '/daily/', '/daily/eggs/', '/video/', '/video/sunflower/', '/demos/', ...projectPages().map(p => p.path), '/contacts/', '/flash/', '/ppiano/', '/gym/', '/domainexp/', '/backprop/', '/github/stars/', ...researchUrls, '/static/'];
await writeFile('dist/sitemap.xml', sitemapXml(urls, POSTS));
await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: https://zelinzhu-richard.github.io/sitemap.xml\n');
// Last write: the Colophon's page, file and size counts are only right once everything else is in place.
await finishColophon('dist');
if (staticProblems.length) console.error(`The static page's paintings are not ready (workspace/static/README.md):\n${staticProblems.map(p => `  ${p}`).join('\n')}`);
if (zoomProblems.length) console.error(`Richard, All the Way Down (/art/zoom/) is not ready (workspace/zoom/README.md):\n${zoomProblems.map(p => `  ${p}`).join('\n')}`);
const check = spawnSync(process.execPath, ['tools/verify.mjs', 'dist'], { stdio: 'inherit' });
if (check.status !== 0 || staticProblems.length || zoomProblems.length) process.exit(check.status || 1);
console.log('Built dist/ for https://zelinzhu-richard.github.io/');
