import { readFile } from 'node:fs/promises';
import { FOX_BORROWS, FOX_FILES } from '../workspace/fox/build.mjs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inventory } from './manifest.mjs';
// The Spotify player's two addresses, as written (workspace/spotify/config.mjs; the Spotify rule below).
const SPOTIFY_SOURCE = new URL('../workspace/spotify/config.mjs', import.meta.url);
const { PLAYLIST_ID, EMBED_URL, PLAYLIST_URL } = await import(SPOTIFY_SOURCE.href);
const root = process.argv[2] || 'dist';
const files = await inventory(root);
const names = new Set(files.map(x => x.file));
const errors = [];
const seen = new Map();
const documents = new Map();
// Richard requested these direct-link story pages remain unlisted (2026-11-16).
const unlistedDukePages = new Set(['duke/index.html', 'duke/becoming-blue/index.html', 'duke/the-night-duke-lost-its-blue/index.html']);
// The static page (workspace/static) loads nothing but its own stylesheet, one painting and life.js with that
// painting's life files: no sharks (tools/build.mjs writes it after their pass), no other host. Its own checks are below.
const STATIC_PAGE = 'static/index.html';
// "Richard, All the Way Down" (workspace/zoom) likewise: its page loads its own stylesheet, its viewer (which imports
// geometry.js) and its scenes, and nothing else. Its own checks are below.
const ZOOM_PAGE = 'art/zoom/index.html';
// "Dark Horses" (workspace/heima) likewise loads only its own files, on its page and as the homepage's opening.
const HEIMA_PAGE = 'art/heima/index.html';
// "Thirty-Second Fox" (workspace/fox): only its own files and Domain Expansion's hand tracking.
const FOX_PAGE = 'fox/index.html';
for (const { file } of files) {
  const folded = file.toLowerCase();
  if (seen.has(folded)) errors.push(`Case-sensitive filename collision: ${file}`);
  seen.set(folded, file);
  if (/(^|\/)(?:\.env(?:\.|$)|node_modules|\.git|\.DS_Store|\.cache)(?:\/|$)/.test(file)) errors.push(`Private/development file in output: ${file}`);
  if (['.html', '.css', '.js', '.mjs', '.json', '.xml', '.txt'].includes(extname(file))) documents.set(file, await readFile(`${root}/${file}`, 'utf8'));
}
function localReference(ref, from) {
  if (!ref || ref.startsWith('//') || /^[\w+.-]+:/.test(ref) || ref.includes('${')) return;
  let url;
  const base = from.endsWith('index.html') ? from.slice(0, -10) : from;
  try { url = new URL(ref.replaceAll('&amp;', '&'), `https://local.test/${base}`); } catch { errors.push(`Invalid URL in ${from}`); return; }
  let path;
  try { path = decodeURIComponent(url.pathname).slice(1); } catch { errors.push(`Invalid URL encoding in ${from}`); return; }
  const target = names.has(path) ? path : `${path.replace(/\/$/, '')}${path ? '/' : ''}index.html`;
  if (!names.has(target)) { errors.push(`Missing local target: ${ref} in ${from}`); return; }
  if (url.hash && target.endsWith('.html')) {
    const html = documents.get(target) || '';
    const id = decodeURIComponent(url.hash.slice(1));
    if (!html.includes(`id="${id}"`) && !html.includes(`id='${id}'`)) errors.push(`Missing anchor ${ref} in ${from}`);
  }
}

// A srcset attribute's value: comma-separated candidates, each a URL and an optional width or density descriptor.
const srcsetUrls = value => value.split(',').map(candidate => candidate.trim().split(/\s+/)[0]).filter(Boolean);
// A WebP's pixel size from its first chunk (VP8X canvas, lossy VP8 frame or lossless VP8L), or null if it is not one.
function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') { const bits = buf.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
  return null;
}

// Choices is intentionally unlisted: its URL must not be advertised by other pages.
function choicesLink(ref, from) {
  if (from === 'choices/index.html') return false;
  try {
    const url = new URL(ref.replaceAll('&amp;', '&'), `https://zelinzhu-richard.github.io/${from}`);
    return url.origin === 'https://zelinzhu-richard.github.io'
      && /^\/choices(?:\/|\/index\.html)?$/.test(decodeURIComponent(url.pathname));
  } catch { return false; }
}
// Owner-approved exemption (2026-10-24): the vendored supabase-js bundle carries auth-js's default URL
// http://localhost:9999. Only that literal, only in that file, and only while the file's sha256 matches the
// pinned daily/vendor/manifest.json entry; any other edit to the bundle fails the build.
const VENDORED_SUPABASE = { file: 'daily/vendor/supabase.js', manifest: 'daily/vendor/manifest.json', entry: 'vendor/supabase.js', literal: 'http://localhost:9999' };
async function devPathText(file, text) {
  if (file !== VENDORED_SUPABASE.file) return text;
  let pinned;
  try { pinned = JSON.parse(documents.get(VENDORED_SUPABASE.manifest) || '').files.find(f => f.file === VENDORED_SUPABASE.entry); } catch { /* reported below */ }
  const actual = createHash('sha256').update(await readFile(`${root}/${file}`)).digest('hex');
  if (!pinned || pinned.sha256 !== actual) { errors.push(`Vendored supabase-js does not match ${VENDORED_SUPABASE.manifest}: ${file}`); return text; }
  return text.split(VENDORED_SUPABASE.literal).join('');
}
// A JWT whose payload says role: service_role (Supabase's legacy secret key) must never ship.
function serviceRoleJwt(text) {
  for (const m of text.matchAll(/\beyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g)) {
    try { if (JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')).role === 'service_role') return true; } catch { /* not a JWT */ }
  }
  return false;
}
for (const [file, text] of documents) {
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/.test(text)) errors.push(`Possible secret material in ${file}`);
  if (/\bsb_secret_[A-Za-z0-9_-]{10,}|\bsk-ant-[A-Za-z0-9_-]{10,}/.test(text) || serviceRoleJwt(text)) errors.push(`Possible secret material in ${file}`);
  if (/https?:\/\/(?:localhost|127\.0\.0\.1):\d+|\/Users\/|\/src\/main\.jsx/.test(await devPathText(file, text))) errors.push(`Development path in ${file}`);
  // The captured agency homepage is retired: nothing built may name it (THIRD_PARTY.md and asset-manifest.json do not ship).
  if (/noomo/i.test(text) || /\/cases\/|videos\/cases/.test(text)) errors.push(`Obsolete agency content in ${file}`);
  if (file.endsWith('.html')) {
    if (file === FOX_PAGE || file === HEIMA_PAGE || file === STATIC_PAGE || file === ZOOM_PAGE) { if (/ascii-sharks/.test(text)) errors.push(`${file === ZOOM_PAGE ? 'The zoom piece' : file === HEIMA_PAGE ? 'Dark Horses' : file === FOX_PAGE ? 'Thirty-Second Fox' : 'The static page'} must not load the shark background: ${file}`); }
    else if (!text.includes('id="ascii-sharks-background"') || !text.includes('href="/ascii-sharks/background.css"') || !text.includes('src="/ascii-sharks/background.js"')) errors.push(`Shared shark background missing: ${file}`);
    // The owner requested Choices remain unlisted, alongside the existing private HQ shell.
    if (file === 'hq/index.html' || file === 'choices/index.html') { if (!/<meta name="robots" content="noindex, nofollow">/.test(text)) errors.push(`Unlisted page must be noindex: ${file}`); }
    else if (unlistedDukePages.has(file)) { if (!/<meta name="robots" content="noindex, follow">/.test(text)) errors.push(`Unlisted Duke page must be noindex: ${file}`); }
    else if (/noindex/.test(text)) errors.push(`Incorrect production metadata or analytics: ${file}`);
    if (file === 'choices/index.html' && !/<meta name="referrer" content="no-referrer">/.test(text)) errors.push('Unlisted Choices page must omit referrers');
    if (/gtag:\{enabled:true/.test(text)) errors.push(`Incorrect production metadata or analytics: ${file}`);
    if (!text.includes('https://zelinzhu-richard.github.io')) errors.push(`Production metadata missing: ${file}`);
    // (poster= also catches data-poster=, the film's poster that portfolio.js sets when the player comes near.)
    for (const m of text.matchAll(/(?:src|href|poster)=["']([^"']+)["']/g)) {
      localReference(m[1], file);
      if (choicesLink(m[1], file)) errors.push(`Unlisted Choices page linked from ${file}`);
    }
    // A <picture>'s <source srcset> is fetched as surely as an <img src> (the small scene under 900px, for one).
    for (const m of text.matchAll(/\ssrcset=["']([^"']+)["']/g)) for (const url of srcsetUrls(m[1])) localReference(url, file);
    // A share image on this site must be a file the build produced: a missing one shows as a blank link preview.
    for (const [tag] of text.matchAll(/<meta\b[^>]*>/g)) {
      if (!/["'](?:og:image|twitter:image)["']/.test(tag)) continue;
      const image = /content=["']https:\/\/zelinzhu-richard\.github\.io\/([^"']+)["']/.exec(tag)?.[1];
      if (image && !names.has(decodeURIComponent(image))) errors.push(`Missing share image /${image} in ${file}`);
    }
  }
  if (file.endsWith('.css')) for (const m of text.matchAll(/url\(["']?([^"')\s]+)["']?\)/g)) localReference(m[1], file);
  if (file.endsWith('.js')) {
    const check = spawnSync(process.execPath, ['--check', `${root}/${file}`], { encoding: 'utf8' });
    if (check.status !== 0) errors.push(`JavaScript syntax error: ${file}\n${check.stderr}`);
    for (const m of text.matchAll(/(?:from\s*|import\s*\(?)["'](\.[^"']+)["']/g)) localReference(m[1], file);
    for (const m of text.matchAll(/["'`]((?:\/(?:_home|home-assets|_nuxt|audio|images|models|textures|timelines|libs)\/)[^"'`\s]+\.[a-zA-Z0-9]+)["'`]/g)) localReference(m[1], file);
  }
}
for (const file of ['skills/index.html', 'skills/style.css', 'video/index.html', 'video/style.css', 'video/assets/neon-rain.mp4', 'video/assets/neon-rain-poster.jpg', 'video/assets/neon-rain-poster.webp', 'video/sunflower/index.html', 'video/assets/sunflower.mp4', 'video/assets/sunflower-poster.jpg', 'video/assets/sunflower-card.jpg', 'index.html', 'hero-name/ibarra-real-nova-italic.woff2', 'hero-name/OFL.txt', 'work/index.html', 'about/index.html', 'research/index.html', 'research/qbench/index.html', 'research/qbench/style.css', 'research/qbench/zhu-2026-qbench.pdf', 'research/qbench/zhu-2026-qbench-poster.pdf', 'contacts/index.html', 'domainexp/index.html', 'domainexp/style.css', 'domainexp/app.js', 'domainexp/camera.js', 'domainexp/geometry.js', 'domainexp/render.js', 'domainexp/dust.js', 'domainexp/fireball.js', 'domainexp/vision.js', 'domainexp/vision-worker.js', 'domainexp/vendor/hand_landmarker.task', 'domainexp/vendor/mediapipe/vision_bundle.mjs', 'domainexp/vendor/mediapipe/wasm/vision_wasm_internal.js', 'domainexp/vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'domainexp/vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js', 'domainexp/vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm', 'domainexp/vendor/MEDIAPIPE-LICENSE.txt', 'gym/index.html', 'gym/app.js', 'gym/camera.js', 'gym/vision-worker.js', 'gym/vendor/pose_landmarker_lite.task', 'gym/vendor/mediapipe/vision_bundle.mjs', 'gym/vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'ppiano/index.html', 'ppiano/app.js', 'ppiano/camera.js', 'ppiano/vision-worker.js', 'ppiano/vendor/hand_landmarker.task', 'ppiano/vendor/opencv.js', 'ppiano/assets/samples.json', 'flash/index.html', 'flash/editor.js', 'flash/renderer.js', 'flash/card.css', 'flash/export-assets.js', '404.html', 'Zelin_Zhu_CV.pdf', '.nojekyll', 'robots.txt', 'sitemap.xml']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
if (!(await readFile(`${root}/Zelin_Zhu_CV.pdf`)).subarray(0, 5).equals(Buffer.from('%PDF-'))) errors.push('CV is not a valid PDF file');
// The homepage and Contact page are workspace/home's Nuxt release (html[data-home]) with the site index the build adds.
for (const file of ['index.html', 'contacts/index.html']) {
  const text = documents.get(file) || '';
  if (!/<html\b[^>]*\sdata-home="(?:story|contact)"/.test(text)) errors.push(`Homepage shell missing (no html[data-home]): ${file}`);
  if (!text.includes('<nav id="home-index" aria-label="Site index">')) errors.push(`Site index missing: ${file}`);
  if (/href=["'](?:https:\/\/zelinzhu-richard\.github\.io)?\/(?:choices|duke|hq|repolarisdm)(?:[\/"'#?])/.test(text)) errors.push(`Unlisted page linked from ${file}`);
  // The way to the static page, as on every inner page (workspace/home writes its own, in its header).
  if ((text.match(/<a\b[^>]*\shref="\/static\/"[^>]*>Switch to static page<\/a>/g) || []).length !== 1) errors.push(`The homepage shell needs exactly one "Switch to static page" link: ${file}`);
}
if (![...names].some(name => name.startsWith('_home/'))) errors.push('Homepage build assets missing: _home/');
// The captured phoenix runtime stays in public/ but never ships; its two fonts keep their URLs for every other page.
for (const file of ['_nuxt/TTNeorisTrialRegular.CykOY4gR.ttf', '_nuxt/fonnts.com-theseasons-it.CUCq9ttA.otf']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
for (const file of names) if (/^_nuxt\/[^/]+\.(?:js|css)$|^_nuxt\/builds\/|^(?:start\.js|local\.css|story\.js)$/.test(file)) errors.push(`Retired phoenix runtime file in output: ${file}`);
for (const file of ['art/index.html', 'fun/index.html', 'blog/index.html', 'blog/style.css', 'tag-bubbles/bubbles.js', 'tag-bubbles/physics.js', 'tag-bubbles/bubbles.css', 'daily/index.html', 'daily/eggs/index.html', 'daily/vendor/supabase.js', 'daily/vendor/SUPABASE-LICENSE.txt', 'daily/vendor/manifest.json', 'daily/app/cloud.js', 'daily/app/cloud-config.js', 'hq/index.html']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
// The ten Claudes (workspace/claudes): the script and what it imports, the style, and a still of each scene.
for (const file of ['claudes.js', 'scenes.js', 'days.js', 'claudes.css', ...['snowman', 'telescope', 'piano', 'pushups', 'noodles', 'sunflower', 'coding', 'fishing', 'sleeping', 'painting'].map(id => `stills/${id}.png`)]) if (!names.has(`claudes/${file}`)) errors.push(`Required output missing: claudes/${file}`);
// Now and Experiments were retired when the menu became About, Projects, Research, Art, Fun, Blog, Daily.
for (const dir of ['now/', 'experiments/']) if ([...names].some(n => n.startsWith(dir))) errors.push(`Retired page still built: /${dir}`);
for (const file of ['choices/index.html', 'choices/style.css', 'choices/tree.js']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
// The palette, the colophon it falls back to, the share cards and the feed.
for (const file of ['palette/palette.js', 'palette/search.js', 'palette/notfound.js', 'palette/palette.css', 'palette/index.js', 'colophon/index.html', 'colophon/style.css', 'og/site.png', 'og/about.png', 'og/projects.png', 'og/research.png', 'og/fun.png', 'og/flash.png', 'og/blog.png', 'og/daily.png', 'og/work.png', 'og/skills.png', 'og/stars.png', 'og/research-stack.png', 'og/colophon.png', 'blog/feed.xml']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
// The index the palette ships must never point at an unlisted page (it is JavaScript, so the HTML link checks do not
// see it). Destinations only: a blog post may have "duke" in its title or slug.
if (/"href":\s*"\/(?:choices|duke|hq|repolarisdm)(?:[\/?#"])/.test(documents.get('palette/index.js') || '')) errors.push('Unlisted page listed in palette/index.js');
if (/data-stat="[^"]*">[^<0-9]/.test(documents.get('colophon/index.html') || '')) errors.push('Colophon numbers were not filled in');
if (documents.get('sitemap.xml')?.includes('/hq/') || documents.get('robots.txt')?.includes('/hq/')) errors.push('Private page listed in sitemap or robots.txt: /hq/');
for (const file of unlistedDukePages) if (!names.has(file)) errors.push(`Unlisted Duke page missing: ${file}`);
if (documents.get('sitemap.xml')?.includes('/duke/')) errors.push('Unlisted Duke story listed in sitemap');
for (const [file, text] of documents) {
  if (file.endsWith('.html') && !file.startsWith('duke/') && /href=["'](?:https:\/\/zelinzhu-richard\.github\.io)?\/duke(?:[\/"'#?])/.test(text)) errors.push(`Public page links to unlisted Duke stories: ${file}`);
}
if (/\/choices(?:[\/<\s]|$)/.test(`${documents.get('sitemap.xml') || ''}\n${documents.get('robots.txt') || ''}`)) errors.push('Unlisted page listed in sitemap or robots.txt: /choices/');
for (const file of ['repolarisdm/index.html', 'repolarisdm/placement/index.html', 'repolarisdm/cards/index.html', 'repolarisdm/agent-patch-audit/index.html', 'repolarisdm/grader-validity/index.html', 'repolarisdm/defend-it/index.html', 'repolarisdm/capstone/index.html', 'repolarisdm/tracker/index.html', 'repolarisdm/assets/style.css', 'repolarisdm/assets/app.js']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
for (const file of ['github/stars/index.html', 'github/stars/stars.css', 'github/stars/stars.js', 'github/stars/model.js', 'github/stars/render.mjs', 'github/stars/stars.json']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
for (const file of ['github/stars/research/index.html', 'github/stars/research/general/index.html', 'github/stars/research/ai-ml/index.html', 'github/stars/research/finance/index.html', 'github/stars/research/ai-ml/computer-vision/index.html', 'github/stars/research/finance/econometrics/index.html', 'github/stars/research.css', 'github/stars/research.js', 'github/stars/research-model.js', 'github/stars/research-render.mjs', 'github/stars/research.json']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
// The instrument pages' motion, Canvas UI and live sky (site/DESIGN.md "Motion"; workspace/canvasui/vendor/README.md;
// workspace/skyfield/README.md).
for (const file of ['motion/motion.js', 'canvasui/adapter.js', 'canvasui/vendor/ripple.js', 'canvasui/vendor/glass.js', 'canvasui/vendor/LICENSE.md', 'skyfield/skyfield.js']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
// The Spotify player (workspace/spotify): its script, the config it imports, and the card's style.
for (const file of ['spotify/widget.js', 'spotify/config.mjs', 'spotify/widget.css']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
// The licence asks for its notice in every copy: each vendored component starts with it.
for (const file of ['canvasui/vendor/ripple.js', 'canvasui/vendor/glass.js']) {
  const text = documents.get(file) || '';
  if (!text.startsWith('/*') || !text.includes('MIT + Commons Clause License Condition v1.0') || !text.includes('Copyright (c) 2026 David Haz') || !text.includes('do not sell, sublicense, or redistribute the components themselves')) errors.push(`Canvas UI licence notice missing: ${file}`);
}
// The scene illustrations (workspace/scenes/build.mjs, SCENES in site/pages.mjs) and the static page's paintings
// (workspace/static/build.mjs STATIC_ART). A page that shows one names its large file (<img src>) and its small one
// (<source srcset>, and both in the <img srcset> with width descriptors): each must ship, and be a WebP whose own size is
// the width and height the tag declares (a candidate with a width descriptor: that width, at the declared proportions),
// so the page reserves the right box and nothing is stretched.
for (const [file, text] of documents) {
  if (!file.endsWith('.html')) continue;
  for (const [tag] of text.matchAll(/<(?:img|source)\b[^>]*>/g)) {
    const attr = name => new RegExp(`\\s${name}=["']([^"']*)["']`).exec(tag)?.[1];
    const candidates = (attr('srcset') || '').split(',').map(c => c.trim().split(/\s+/)).filter(([url]) => url).map(([url, d]) => [url, /^\d+w$/.test(d || '') ? parseInt(d, 10) : null]);
    for (const [ref, w] of [[attr('src'), null], ...candidates].filter(([ref]) => /^\/(?:scenes|static\/art|art\/zoom\/scenes)\//.test(ref || ''))) {
      const path = ref.slice(1);
      if (!names.has(path)) { errors.push(`Missing ${ref.startsWith('/static/') ? 'painting' : 'scene image'} ${ref} in ${file}`); continue; }
      const size = webpSize(await readFile(`${root}/${path}`));
      const declared = `${attr('width')}x${attr('height')}`;
      const expected = w === null ? declared : `${w}x${Math.round((w * +attr('height')) / +attr('width'))}`;
      if (!size) errors.push(`Scene image is not a WebP: ${ref} in ${file}`);
      else if (`${size.width}x${size.height}` !== expected) errors.push(`Scene image ${ref} is ${size.width}x${size.height}, but ${file} declares ${expected}${w === null ? '' : ` (${w}w at ${declared})`}`);
    }
  }
}
// motion.js loads these by absolute path, which the module-path check above does not follow.
const motionImports = [...(documents.get('motion/motion.js') || '').matchAll(/import\(\s*["'](\/[^"']+)["']\s*\)/g)].map(m => m[1]);
for (const path of motionImports) if (!names.has(path.slice(1))) errors.push(`Missing module ${path} imported by motion/motion.js`);
for (const path of ['/skyfield/skyfield.js', '/canvasui/adapter.js']) if (!motionImports.includes(path)) errors.push(`motion/motion.js no longer loads ${path}`);
// The presets the shipped sky knows: a canvas naming another one would be refused in the browser.
let skyPresets = [];
try { skyPresets = (await import(pathToFileURL(`${root}/skyfield/skyfield.js`).href)).SKYFIELD_PRESET_NAMES || []; } catch (error) { errors.push(`skyfield/skyfield.js does not load as a module: ${error.message}`); }
// Nothing on an instrument page fetches from another host: every script and stylesheet it names is on this site,
// and the code it runs (those scripts, inline ones, and every module they import, including what motion.js and the
// Canvas UI adapter load later) names no other host and makes no request of its own (fetch, XHR, sockets, beacons,
// workers): it loads only modules from this site. Comments may say where vendored code came from.
// (An XML namespace such as http://www.w3.org/2000/svg names a vocabulary; nothing fetches it.)
const code = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/https?:\/\/www\.w3\.org\/[\w/.#-]*/g, '');
// A link's destination (an href, like the palette's entries) is followed by the visitor, not fetched by the page.
const REMOTE = /(?<!\bhref["']?\s*[:=]\s*)["'`(]\s*(?:https?:)?\/\/[\w-]+(?:\.[\w-]+)+/;
const REQUESTS = /\b(?:fetch|importScripts|sendBeacon)\s*\(|\bnew\s+(?:XMLHttpRequest|WebSocket|EventSource|Worker|SharedWorker)\b/;
const instrumentRuntime = new Set([...names].filter(n => /^(?:motion|canvasui|skyfield)\/.+\.js$/.test(n)));
const instrumentStyles = new Set();
for (const [file, text] of documents) {
  if (!file.endsWith('.html') || !/<html\b[^>]*\sdata-look="instrument"/.test(text)) continue;
  if (!text.includes('<script type="module" src="/motion/motion.js"></script>') || !text.includes("h.classList.add('motion')")) errors.push(`Motion missing on an instrument page: ${file}`);
  const canvas = /<canvas class="skyfield" aria-hidden="true" data-preset="([\w-]+)"(?: data-seed="\d+")?><\/canvas>/.exec(text);
  if (!canvas) errors.push(`Sky canvas missing on an instrument page: ${file}`);
  else if (skyPresets.length && !skyPresets.includes(canvas[1])) errors.push(`Unknown sky preset "${canvas[1]}" on ${file} (skyfield has ${skyPresets.join(', ')})`);
  for (const m of text.matchAll(/<(?:script|img|iframe|source|audio|video|embed)\b[^>]*\ssrc=["']([^"']+)["']|<link\b[^>]*\srel=["'](?:stylesheet|preload|modulepreload|prefetch|preconnect|dns-prefetch|icon|manifest)["'][^>]*\shref=["']([^"']+)["']/g)) {
    const url = (m[1] || m[2]).replaceAll('&amp;', '&');
    if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(url) && !/^data:/i.test(url)) { errors.push(`External request from an instrument page: ${url} in ${file}`); continue; }
    const path = new URL(url, `https://local.test/${file}`).pathname.slice(1);
    if (path.endsWith('.js') || path.endsWith('.mjs')) instrumentRuntime.add(path);
    if (path.endsWith('.css')) instrumentStyles.add(path);
  }
  for (const m of text.matchAll(/<(?:img|source)\b[^>]*\ssrcset=["']([^"']+)["']/g)) for (const candidate of srcsetUrls(m[1])) {
    const url = candidate.replaceAll('&amp;', '&');
    if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(url) && !/^data:/i.test(url)) errors.push(`External request from an instrument page: ${url} in ${file}`);
  }
  for (const [, inline] of text.matchAll(/<script(?![^>]*\ssrc=)(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)) {
    if (REMOTE.test(code(inline)) || REQUESTS.test(code(inline))) errors.push(`Inline script on an instrument page requests another host: ${file}`);
  }
}
// An address written out as this site's: a path from the root, or a file beside the module (new URL('./x',
// import.meta.url)). A request for one asks this site, not another host.
const SITE_ADDRESS = String.raw`\(\s*(?:["']\/(?!\/)[^"'\s]*["']|new\s+URL\(\s*["']\.\.?\/[^"'\s]*["']\s*,\s*import\.meta\.url\s*\))\s*(?=[,)])`;
const SITE_REQUEST = new RegExp(String.raw`\b(?:fetch|importScripts)\s*${SITE_ADDRESS}|\bnew\s+(?:Shared)?Worker\s*${SITE_ADDRESS}`, 'g');
// ...and every module those import, static or dynamic, relative or by absolute path, and every script they start as a
// worker or pull in with importScripts from such an address (the apps' vision workers, Paper Piano's OpenCV).
for (const queue = [...instrumentRuntime]; queue.length;) {
  const file = queue.pop();
  const text = code(documents.get(file) || '');
  const refs = [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([./][^"']+)["']/g), ...text.matchAll(/\b(?:new\s+(?:Shared)?Worker|importScripts)\s*\(\s*(?:new\s+URL\(\s*)?["']([./][^"'\s]+)["']/g)];
  for (const m of refs) {
    const path = new URL(m[1], `https://local.test/${file}`).pathname.slice(1);
    if (names.has(path) && !instrumentRuntime.has(path)) { instrumentRuntime.add(path); queue.push(path); }
  }
}
// The one exception is Daily's own app (workspace/daily/README.md "Sync"; added when Daily moved onto the look,
// December 2026): the look's runtime still asks nothing of another host, but Daily's feature talks to a server on
// purpose. daily/app/backend.js reads /daily/snapshot.json from this site, and daily/app/cloud.js reads the owner's
// Supabase project, whose address daily/app/cloud-config.js holds (a public URL and publishable key; daily/build.mjs
// refuses a secret one). Only those two files may make requests, and only that one Supabase origin, named only in the
// config, may appear; every other file an instrument page runs, Daily's included, stays under the check.
const DAILY_REQUESTERS = new Set(['daily/app/backend.js', 'daily/app/cloud.js']);
const DAILY_CONFIG = 'daily/app/cloud-config.js';
const dailyOrigin = /\burl:\s*'(https:\/\/[a-z0-9]+\.supabase\.co)'/.exec(code(documents.get(DAILY_CONFIG) || ''))?.[1];
// The apps and the GitHub stars pages (on the look since December 2026) load their own parts from this site: a JSON
// snapshot beside the page, a worker, a model, a sound catalog. A request whose address is written out as this site's
// (SITE_REQUEST above) is not counted; any other request still is, with two exceptions that pass on an address they
// were given. Paper Piano's audio.js fetches the samples its catalog lists, and the catalog may list only this site's
// paths. The vendored MediaPipe bundles and OpenCV fetch the wasm and model files their callers name (each app's
// vision.js, by this site's paths); they are third-party code, kept as published (each folder's vendor licence).
const APP_REQUESTERS = new Map([['ppiano/audio.js', 'ppiano/assets/samples.json']]);
const VENDORED_LOADERS = new Set(['ppiano/vendor/opencv.js', 'ppiano/vendor/mediapipe/vision_bundle.mjs', 'gym/vendor/mediapipe/vision_bundle.mjs', 'domainexp/vendor/mediapipe/vision_bundle.mjs']);
for (const [file, catalog] of APP_REQUESTERS) {
  if (!instrumentRuntime.has(file)) continue;
  let urls = [];
  try { urls = Object.values(JSON.parse(documents.get(catalog) || '')).flat().map(entry => entry?.url); } catch { errors.push(`Catalog does not parse: ${catalog}`); }
  if (!urls.length) errors.push(`Catalog lists no files: ${catalog}`);
  for (const url of urls) if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) errors.push(`Catalog ${catalog} (${file} fetches what it lists) names an address off this site: ${url}`);
}
// The second exception is the Spotify player (December 2026; the Spotify rule below): spotify/config.mjs, which the
// Fun page's spotify/widget.js imports, may hold the player's two addresses exactly as written, and nothing else of
// another host. The widget names no address and makes no request; the iframe it makes on a press is the one way it
// reaches Spotify.
const SPOTIFY_CONFIG = 'spotify/config.mjs';
const quoteRe = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const SPOTIFY_LITERALS = new RegExp(`(["'\`])(?:${quoteRe(EMBED_URL)}|${quoteRe(PLAYLIST_URL)})\\1`, 'g');
for (const file of instrumentRuntime) {
  let text = code(documents.get(file) || '');
  if (file === DAILY_CONFIG && dailyOrigin) text = text.replace(`'${dailyOrigin}'`, "''");
  if (file === SPOTIFY_CONFIG) text = text.replace(SPOTIFY_LITERALS, "''");
  if (REMOTE.test(text)) errors.push(`Another host named in code an instrument page runs: ${file}`);
  const allowed = DAILY_REQUESTERS.has(file) || APP_REQUESTERS.has(file) || VENDORED_LOADERS.has(file);
  if (REQUESTS.test(text.replace(SITE_REQUEST, '')) && !allowed) errors.push(`Network request in code an instrument page runs: ${file}`);
}
for (const file of instrumentStyles) if (/@import|url\(\s*["']?(?!data:)(?:[a-z][\w+.-]*:|\/\/)/i.test(documents.get(file) || '')) errors.push(`External request from a stylesheet an instrument page loads: ${file}`);
// The static page (workspace/static/README.md): one HTML file, one stylesheet, the inline switch, one painting of
// four, and life.js (one module, its drawing and life on a canvas over the painting) with that painting's life files.
// No other script, no sky, no font, no shark, nothing from another host; small; whole without JavaScript (the HTML
// names Shanghai); and the way back to the full site. Its paintings are checked above; its life files by the build.
for (const file of [STATIC_PAGE, 'static/static.css', 'static/life.js', ...['shanghai', 'aurora'].flatMap(key => [`static/art/${key}-desktop.webp`, `static/art/${key}-phone.webp`, `static/art/${key}.json`, `static/art/${key}-sprites.webp`, ...['desktop', 'phone'].flatMap(form => [`static/art/${key}-${form}-sketch.webp`, `static/art/${key}-${form}-stages.webp`])]), 'og/static.png']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
{
  const text = documents.get(STATIC_PAGE) || '';
  const head = text.slice(0, text.indexOf('</head>'));
  if (Buffer.byteLength(text) >= 14 * 1024) errors.push(`The static page is ${Buffer.byteLength(text)} bytes; it must stay under 14 KB`);
  if (/<iframe|<video|<audio|@font-face|\.woff2?\b|data-look=/i.test(text)) errors.push(`The static page loads more than its stylesheet, painting and life.js: ${STATIC_PAGE}`);
  const scripts = [...text.matchAll(/<script\b[^>]*>/g)].map(m => m[0]);
  if (scripts.join() !== '<script>,<script type="module" src="/static/life.js">' || !head.includes('<script type="module" src="/static/life.js"></script>')) errors.push('The static page has two scripts, both in the head: the inline painting switch, then life.js');
  if ((text.match(/<canvas\b[^>]*>/g) || []).some(tag => tag !== '<canvas aria-hidden="true">')) errors.push('The static page\'s canvases are life.js\'s, hidden from assistive technology');
  const sheets = [...text.matchAll(/<link\b[^>]*\srel=["']stylesheet["'][^>]*\shref=["']([^"']+)["']/g)].map(m => m[1]);
  if (sheets.join() !== '/static/static.css') errors.push(`The static page must load exactly one stylesheet, /static/static.css, not: ${sheets.join(', ') || 'none'}`);
  const inline = [...text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  if (inline.length !== 1 || !head.includes('<script>')) errors.push('The static page has one inline script, in the head (the painting switch)');
  for (const script of inline) if (REMOTE.test(code(script)) || REQUESTS.test(code(script))) errors.push(`The static page's script requests something: ${STATIC_PAGE}`);
  // life.js names no other host, and its one request is for its scene's JSON beside the paintings (fetch(ART + ...),
  // ART being /static/art/); it loads its pictures from there too.
  const life = code(documents.get('static/life.js') || '');
  if (REMOTE.test(life) || !life.includes("const ART = '/static/art/';") || REQUESTS.test(life.replace(/\bfetch\(ART \+ /g, ''))) errors.push('static/life.js may request only its own art, under /static/art/');
  for (const m of text.matchAll(/<(?:script|img|source|link)\b[^>]*\s(?:src|srcset)=["']([^"']+)["']|<link\b[^>]*\srel=["'](?:stylesheet|preload|modulepreload|prefetch|preconnect|dns-prefetch|icon|manifest)["'][^>]*\shref=["']([^"']+)["']/g)) {
    if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(m[1] || m[2])) errors.push(`External request from the static page: ${m[1] || m[2]}`);
  }
  if (/@import|url\(/i.test(documents.get('static/static.css') || '')) errors.push('static/static.css must fetch nothing (no @import, no url())');
  if (!/<html lang="en" data-scene="shanghai">/.test(text)) errors.push('The static page must ship with the Shanghai painting named (it shows without JavaScript)');
  if (!text.includes('<a href="/">Switch to full site</a>')) errors.push('The static page must link back: Switch to full site');
  if (text.includes('Switch to static page')) errors.push('The static page must not link to itself');
}
// "Dark Horses" (/art/heima/, workspace/heima/build.mjs): its page, its player and the painted maps ship, and it is in the
// sitemap; its code names no other host, and its page keeps the site's way out. The homepage carries it as its opening:
// the gate once in the head, the layer once, before the Nuxt root. The Contact page does not.
{
  const heima = 'art/heima/';
  for (const file of ['index.html', 'film.js', 'loop.js', 'worker.js', 'player.js', 'intro.js', 'intro.css', 'page.js', 'page.css', 'still.webp', 'assets/data.js', ...['far', 'mid', 'near', 'horse'].flatMap(n => [`assets/${n}.webp`, `assets/${n}-cover.webp`]), ...['horse-s', 'words', 'when', 'ground', 'splat', 'seal', 'mark'].map(n => `assets/${n}.webp`)]) if (!names.has(heima + file)) errors.push(`Required output missing: ${heima}${file}`);
  if (!names.has('og/heima.png')) errors.push('Required output missing: og/heima.png');
  if (!/<loc>https:\/\/zelinzhu-richard\.github\.io\/art\/heima\/<\/loc>/.test(documents.get('sitemap.xml') || '')) errors.push('Dark Horses is not in the sitemap: /art/heima/');
  for (const [file, text] of documents) if (file.startsWith(heima) && /\.(?:js|css)$/.test(file) && (REMOTE.test(code(text)) || /@import|url\(/i.test(file.endsWith('.css') ? text : ''))) errors.push(`Another host or a fetched file named in ${file}`);
  const text = documents.get(HEIMA_PAGE) || '';
  for (const [href, label] of [['/', 'Richard Zhu'], ['/art/', 'Back to Art'], ['/static/', 'Switch to static page']]) if (!text.includes(`href="${href}">${label}</a>`)) errors.push(`Dark Horses needs its "${label}" link to ${href}`);
  const home = documents.get('index.html') || '';
  if ((home.match(/id="heima-gate"/g) || []).length !== 1 || (home.match(/<div id="heima"/g) || []).length !== 1 || home.indexOf('<div id="heima"') > home.indexOf('id="__home"')) errors.push('The homepage must carry its opening once, before its root');
  if ((documents.get('contacts/index.html') || '').includes('heima-gate')) errors.push('Only the homepage has the opening');
}
// "Thirty-Second Fox" (/fox/, workspace/fox/build.mjs): the game, the model and the pictures ship, and it is in the sitemap.
// Its page says no picture and no word leaves it, so its code names no other host and requests nothing itself; the hand
// model loads through Domain Expansion's vision.js. Fun links it, Art draws with it, and the page keeps the site's way out.
{
  for (const file of FOX_FILES) if (!names.has(`fox/${file}`)) errors.push(`Required output missing: fox/${file}`);
  for (const file of FOX_BORROWS) if (!names.has(`domainexp/${file}`)) errors.push(`Thirty-Second Fox needs domainexp/${file}`);
  if (!names.has('og/fox.png')) errors.push('Required output missing: og/fox.png');
  if (!/<loc>https:\/\/zelinzhu-richard\.github\.io\/fox\/<\/loc>/.test(documents.get('sitemap.xml') || '')) errors.push('Thirty-Second Fox is not in the sitemap: /fox/');
  for (const [file, text] of documents) if (file.startsWith('fox/') && /\.(?:js|css)$/.test(file) && (REMOTE.test(code(text)) || (file.endsWith('.js') ? REQUESTS.test(code(text)) : /@import|url\(/i.test(text)))) errors.push(`Another host or a request in ${file}`);
  const text = documents.get(FOX_PAGE) || '';
  for (const [href, label] of [['/', 'Richard Zhu'], ['/fun/', 'Back to Fun'], ['/static/', 'Switch to static page']]) if (!text.includes(`href="${href}">${label}</a>`)) errors.push(`Thirty-Second Fox needs its "${label}" link to ${href}`);
  for (const page of ['fun/index.html', 'art/index.html']) if (!(documents.get(page) || '').includes('href="/fox/"')) errors.push(`${page} must link Thirty-Second Fox`);
}
// "Richard, All the Way Down" (/art/zoom/, workspace/zoom/build.mjs): the page, its stylesheet, the viewer and its maths,
// eight scenes at 1536 x 1024, and its share card; in the sitemap. The page loads exactly its stylesheet and one module
// (the viewer, which imports only ./geometry.js), and its inline scripts are the class switch and the scene data; no
// font, no frame, no media, no shark, nothing from another host, and no request of its own in any code it runs (the
// pictures it draws are this site's, named in its data). It keeps the site's way out: the name home, Back to Art, and
// exactly one "Switch to static page".
{
  const zoomScenes = Array.from({ length: 8 }, (_, i) => `art/zoom/scenes/scene-${i + 1}.webp`);
  for (const file of [ZOOM_PAGE, 'art/zoom/zoom.css', 'art/zoom/viewer.js', 'art/zoom/geometry.js', ...zoomScenes, 'og/zoom.png']) if (!names.has(file)) errors.push(`Required output missing: ${file}`);
  for (const file of zoomScenes) {
    if (!names.has(file)) continue;
    const size = webpSize(await readFile(`${root}/${file}`));
    if (!size || size.width !== 1536 || size.height !== 1024) errors.push(`The zoom piece's scene ${file} must be a 1536 x 1024 WebP (is ${size ? `${size.width} x ${size.height}` : 'not a WebP'})`);
  }
  if (!/<loc>https:\/\/zelinzhu-richard\.github\.io\/art\/zoom\/<\/loc>/.test(documents.get('sitemap.xml') || '')) errors.push('The zoom piece is not in the sitemap: /art/zoom/');
  const text = documents.get(ZOOM_PAGE);
  if (text) {
    const sheets = [...text.matchAll(/<link\b[^>]*\srel=["']stylesheet["'][^>]*\shref=["']([^"']+)["']/g)].map(m => m[1]);
    if (sheets.join() !== '/art/zoom/zoom.css') errors.push(`The zoom piece must load exactly one stylesheet, /art/zoom/zoom.css, not: ${sheets.join(', ') || 'none'}`);
    const scripts = [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].map(([, attrs, body]) => ({ attrs, body }));
    const files = scripts.filter(s => /\ssrc=/.test(s.attrs));
    if (files.length !== 1 || !/^\s+type="module" src="\/art\/zoom\/viewer\.js"$/.test(files[0].attrs)) errors.push('The zoom piece must load exactly one script: <script type="module" src="/art/zoom/viewer.js">');
    for (const { attrs, body } of scripts.filter(s => !/\ssrc=/.test(s.attrs))) {
      if (/type="application\/json"/.test(attrs)) { try { JSON.parse(body); } catch { errors.push('The zoom piece\'s scene data does not parse'); } continue; }
      if (REMOTE.test(code(body)) || REQUESTS.test(code(body)) || /\bimport\b/.test(body)) errors.push(`An inline script of the zoom piece requests something: ${ZOOM_PAGE}`);
    }
    if (/<iframe|<video|<audio|<embed|<object|@font-face|\.woff2?\b|data-look=/i.test(text)) errors.push(`The zoom piece loads more than its stylesheet, viewer and scenes: ${ZOOM_PAGE}`);
    for (const m of text.matchAll(/<(?:script|img|source|link|iframe|audio|video)\b[^>]*\s(?:src|srcset)=["']([^"']+)["']|<link\b[^>]*\srel=["'](?:stylesheet|preload|modulepreload|prefetch|preconnect|dns-prefetch|icon|manifest)["'][^>]*\shref=["']([^"']+)["']/g)) {
      if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(m[1] || m[2])) errors.push(`External request from the zoom piece: ${m[1] || m[2]}`);
    }
    // The scene data names only this site's pictures.
    let data = null;
    try { data = JSON.parse(/<script type="application\/json" id="zoom-data">([\s\S]*?)<\/script>/.exec(text)?.[1] || ''); } catch { /* reported above */ }
    if (!data || !Array.isArray(data.scenes) || data.scenes.length !== 8) errors.push('The zoom piece must carry its eight scenes as data (#zoom-data)');
    else for (const s of data.scenes) for (const src of [s.src, s.detail?.src].filter(Boolean)) {
      if (!/^\/art\/zoom\/scenes\/[\w-]+\.webp$/.test(src) || !names.has(src.slice(1))) errors.push(`The zoom piece's data names a picture that does not ship: ${src}`);
    }
    for (const [href, label] of [['/', 'Richard Zhu'], ['/art/', 'Back to Art']]) if (!new RegExp(`<a\\b[^>]*\\shref="${href.replace(/\//g, '\\/')}"[^>]*>${label}</a>`).test(text)) errors.push(`The zoom piece's bar needs its "${label}" link to ${href}`);
    if ((text.match(/<a class="corner-link" href="\/static\/">Switch to static page<\/a>/g) || []).length !== 1 || (text.match(/Switch to static page/g) || []).length !== 1) errors.push('The zoom piece needs exactly one "Switch to static page" link');
    if (!/<noscript>[\s\S]*<img\b[\s\S]*<\/noscript>/.test(text)) errors.push('The zoom piece must show its scenes without JavaScript (<noscript>)');
  }
  for (const file of ['art/zoom/viewer.js', 'art/zoom/geometry.js']) {
    const source = code(documents.get(file) || '');
    if (REMOTE.test(source)) errors.push(`Another host named in code the zoom piece runs: ${file}`);
    if (REQUESTS.test(source) || /\bimport\s*\(/.test(source)) errors.push(`Network request or dynamic import in code the zoom piece runs: ${file}`);
    const imports = [...source.matchAll(/\bfrom\s*["']([^"']+)["']/g)].map(m => m[1]);
    if (imports.some(path => path !== './geometry.js')) errors.push(`${file} may import only ./geometry.js (found: ${imports.join(', ')})`);
  }
  if (/@import|url\(/i.test(documents.get('art/zoom/zoom.css') || '')) errors.push('art/zoom/zoom.css must fetch nothing (no @import, no url())');
}
// The way to the static page: one corner link on every page of the instrument look (frame()'s STATIC_SWITCH), and none
// on the unlisted pages, which never point at the public site's extras.
for (const [file, text] of documents) {
  if (!file.endsWith('.html')) continue;
  const corners = (text.match(/<a class="corner-link" href="\/static\/">Switch to static page<\/a>/g) || []).length;
  const labelled = (text.match(/Switch to static page/g) || []).length;
  if (/<html\b[^>]*\sdata-look="instrument"/.test(text) && (corners !== 1 || labelled !== 1)) errors.push(`An instrument page needs exactly one "Switch to static page" link (found ${labelled}): ${file}`);
  if (/^(?:choices|duke|hq|repolarisdm)\//.test(file) && (labelled || /href=["'](?:https:\/\/zelinzhu-richard\.github\.io)?\/static\//.test(text))) errors.push(`Unlisted page links to the static page: ${file}`);
}
// Spotify (workspace/spotify/README.md; December 2026): the one other host a page may reach. The player is Spotify's
// own page in an iframe, made when "Load player" is pressed by spotify/widget.js (the Fun page) or by the homepage's
// bundle (_home/, workspace/home's music card). That the iframe is made only on the press is held by the tests
// (tests/spotify.test.mjs, workspace/home/tests/music-chip.test.mjs); this rule holds the shape around it, so nothing
// else can reach Spotify:
// - The config holds the only two addresses, exactly as published (the embed with its two parameters, the playlist
//   with none), and ships as written. Only the widget may import it. The widget names no address, imports nothing
//   else, creates only its iframe and buttons, and makes no request of its own (no fetch, image, script, link,
//   dynamic import or src it sets but the config's embed address).
// - In code only spotify/config.mjs and the homepage's bundle may write the two addresses, and the bundle only as the
//   homepage content's embedUrl and playlistUrl. Nothing may name any other Spotify address, except a plain link a
//   visitor follows (an href in data, like a palette entry). Comments in hand-written code may name it.
// - A share link's si or pt is never published: not on a Spotify address anywhere, and in the code that writes the
//   addresses not as a string that starts such a parameter either.
// - Built HTML (and a feed's posts) names Spotify only in a plain link (<a href="https://open.spotify.com/..."> or
//   https://www.spotify.com/..., no query; a fragment is fine), read as the browser reads it (character references
//   decoded): never in an iframe, a preconnect or preload, a script or an image. No stylesheet, data or other text
//   file names it. Only the widget and the homepage's bundle make an iframe at all, inline scripts included.
// - A page with the player and a Content-Security-Policy lets frames come from https://open.spotify.com (or a path of
//   it the embed is under) and nowhere else; a page without the player lets none come from Spotify, nor from any host
//   ('*', a bare scheme, a wildcard host, or no frame directive at all).
{
  const SPOTIFY_WIDGET = 'spotify/widget.js';
  const SPOTIFY_HOST = /(?<![\w-])(?:[\w-]+\.)*(?:spotify\.com|spotifycdn\.com|spotify\.net|spotify\.link|spotify\.design|scdn\.co|pscdn\.co|spoti\.fi|spotilocal\.com)(?![\w-])/i;
  const SHARE_PARAMETER = /(?:spotify\.com|spoti\.fi)[^\s"'`<>)]*?[?&](?:amp;)?(?:si|pt)=/i;
  // In the code that writes the addresses: a string that starts a share parameter, or one set by name.
  const SHARE_STRING = /["'`][?&]?(?:amp;)?(?:si|pt)=|searchParams\s*\.\s*(?:set|append)\s*\(\s*["'`](?:si|pt)["'`]/i;
  const plainLink = href => /^https:\/\/(?:open|www)\.spotify\.com\/[\w/.-]*(?:#[\w-]*)?$/.test(href);
  const homeBundle = file => file.startsWith('_home/') && /\.m?js$/.test(file);
  const homeShell = html => /<html\b[^>]*\sdata-home=/.test(html);
  const EMBED_PATH = new URL(EMBED_URL).pathname;
  // A frame source that lets the player in and nothing else: Spotify's origin, or a path of it the embed is under.
  const playerFrames = source => {
    const m = /^https:\/\/open\.spotify\.com(\/\S*)?$/.exec(source);
    if (!m) return false;
    const path = m[1] || '/';
    return path.endsWith('/') ? EMBED_PATH.startsWith(path) : EMBED_PATH === path;
  };
  // A frame source that would let Spotify in: any host, a bare scheme, a wildcard host, or Spotify by name.
  const opensToSpotify = source => source === '*' || /^(?:https?|wss?):$/i.test(source) || /^(?:[a-z][\w+.-]*:\/\/)?\*(?:[.:/]|$)/i.test(source) || /spotify|scdn\.co/i.test(source);
  // Character references as a browser reads them. In HTML, < and > stay escaped (so tags stay tags) and so do quotes
  // (so attributes stay whole); `all` decodes everything, for the HTML a feed carries inside its XML.
  const NAMED = { amp: '&', period: '.', colon: ':', sol: '/', lowbar: '_', hyphen: '-', dash: '-', num: '#', quest: '?', equals: '=', percnt: '%', commat: '@', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>' };
  const decode = (text, all = false) => text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));?/gi, (whole, dec, hex, name) => {
    const point = dec ? Number(dec) : hex ? parseInt(hex, 16) : null;
    const ch = point === null ? NAMED[name.toLowerCase()] : point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : undefined;
    return ch === undefined || (!all && '<>"\''.includes(ch)) ? whole : ch;
  });
  const withoutPlainLinks = html => html.replace(/<a\b[^>]*>/gi, tag => tag.replace(/\shref=(["'])([^"']*)\1/i, (attr, q, href) => (plainLink(href) ? '' : attr)));
  const MAKES_IFRAME = /(["'`])iframe\1|<iframe\b/i;
  const configImport = (source, file) => [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'`]([^"'`]+)["'`]/g)].some(m => {
    try { return new URL(m[1], `https://local.test/${file}`).pathname.slice(1) === SPOTIFY_CONFIG; } catch { return false; }
  }) || /spotify\/config(?:\.mjs)?\b/.test(source.replace(/^\s*\/\/.*$/gm, ''));
  if (!/^[A-Za-z0-9]{22}$/.test(PLAYLIST_ID) || EMBED_URL !== `https://open.spotify.com/embed/playlist/${PLAYLIST_ID}?utm_source=generator&theme=0` || PLAYLIST_URL !== `https://open.spotify.com/playlist/${PLAYLIST_ID}`) {
    errors.push('workspace/spotify/config.mjs must hold a playlist id, the embed address with exactly ?utm_source=generator&theme=0, and the playlist address with no query');
  }
  if (names.has(SPOTIFY_CONFIG) && documents.get(SPOTIFY_CONFIG) !== await readFile(SPOTIFY_SOURCE, 'utf8')) errors.push(`${SPOTIFY_CONFIG} is not workspace/spotify/config.mjs as written`);
  if (names.has(SPOTIFY_WIDGET)) {
    const widget = code(documents.get(SPOTIFY_WIDGET) || '');
    const imports = [...widget.matchAll(/\bimport\b[\s\S]*?(?:;|$)/gm)].map(m => m[0].trim());
    if (imports.join('\n') !== "import { EMBED_URL } from './config.mjs';") errors.push(`${SPOTIFY_WIDGET} must import the player's address from ./config.mjs and nothing else (found: ${imports.join(' | ') || 'none'})`);
    for (const m of widget.matchAll(/createElement\s*\(([^)]*)\)/g)) if (!/^\s*["'](?:iframe|button)["']\s*$/.test(m[1])) errors.push(`${SPOTIFY_WIDGET} may create only its iframe and buttons, not ${m[1].trim()}`);
    if (/\b(?:fetch|importScripts|sendBeacon)\s*\(|\bnew\s+(?:XMLHttpRequest|WebSocket|EventSource|Worker|SharedWorker|Image|Audio)\b|\.(?:src|href|srcset|data)\s*=|insertAdjacentHTML|innerHTML|outerHTML|document\.write|\bopen\s*\(/.test(widget)) errors.push(`${SPOTIFY_WIDGET} makes a request of its own, or sets an address it does not take from the config`);
    const srcs = [...widget.matchAll(/["'`]src["'`]\s*,\s*([^\]\n]*)\]/g)].map(m => m[1].trim());
    if (srcs.join() !== 'EMBED_URL' || (widget.match(/["'`]src["'`]/g) || []).length !== 1) errors.push(`${SPOTIFY_WIDGET} sets one src, the config's EMBED_URL (found: ${srcs.join(', ') || 'none'})`);
  }
  const homeHasPlayer = [...documents].some(([file, text]) => homeBundle(file) && text.includes(EMBED_URL));
  const WIDGET_TAG = new RegExp(`<script\\b[^>]*\\ssrc=["']/${quoteRe(SPOTIFY_WIDGET)}(?:\\?[^"'#]*)?["'][^>]*>`, 'i');
  for (const [file, text] of documents) {
    if (SHARE_PARAMETER.test(text)) errors.push(`A Spotify share link's own parameter (si or pt) is published in ${file}`);
    if (file.endsWith('.html')) {
      const html = decode(text);
      if (SHARE_PARAMETER.test(html)) errors.push(`A Spotify share link's own parameter (si or pt) is published in ${file}`);
      for (const [tag] of html.matchAll(/<iframe\b[^>]*>/gi)) if (SPOTIFY_HOST.test(tag)) errors.push(`A Spotify iframe in the built HTML of ${file}: the player is made only when the visitor asks for it`);
      for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) if (SPOTIFY_HOST.test(tag)) errors.push(`A <link> to Spotify (a preconnect, preload or stylesheet) in ${file}`);
      for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) if (SPOTIFY_HOST.test(tag)) errors.push(`A Spotify script in ${file}`);
      if (/spotify\/config(?:\.mjs)?\b/.test(html)) errors.push(`${file} loads ${SPOTIFY_CONFIG} itself: only ${SPOTIFY_WIDGET} may import it`);
      for (const [, attrs, inline] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        if (/\ssrc=/i.test(attrs) || /\stype=["'](?:application\/(?:ld\+)?json|importmap)["']/i.test(attrs)) continue;
        if (MAKES_IFRAME.test(code(inline))) errors.push(`An inline script in ${file} makes an iframe: only the Spotify player's code may`);
      }
      const player = WIDGET_TAG.test(html) || (homeShell(html) && homeHasPlayer);
      if (!homeShell(html) && player !== /\sdata-spotify="(?:full|compact)"/.test(html)) errors.push(`${file}: a page loads /${SPOTIFY_WIDGET} exactly when it has a Spotify placeholder (data-spotify)`);
      // A Content-Security-Policy: frames from Spotify only, where the player is; from Spotify never, elsewhere.
      const cspTag = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]).find(tag => /\shttp-equiv=["']Content-Security-Policy["']/i.test(tag));
      if (cspTag) {
        const value = /\scontent=(?:"([^"]*)"|'([^']*)')/i.exec(cspTag);
        const policy = decode(value?.[1] ?? value?.[2] ?? '', true);
        const directives = new Map(policy.split(';').map(d => d.trim().split(/\s+/)).filter(([name]) => name).map(([name, ...values]) => [name.toLowerCase(), values]));
        const frames = directives.get('frame-src') || directives.get('child-src') || directives.get('default-src') || ['*'];
        if (player && !(frames.length && frames.every(playerFrames))) errors.push(`${file} has the Spotify player, so its Content-Security-Policy must allow frames from https://open.spotify.com and nothing else (frame-src ${frames.join(' ')})`);
        if (!player && frames.some(opensToSpotify)) errors.push(`${file} has no Spotify player, so its Content-Security-Policy must not allow frames from Spotify (frame-src ${frames.join(' ')})`);
      }
      // What is left once the plain links (and the policy, checked above) are taken out names no Spotify address.
      if (SPOTIFY_HOST.test(withoutPlainLinks(html.replace(cspTag || '\0', '')))) errors.push(`Spotify is named in ${file} other than in a plain link (<a href="https://open.spotify.com/...">, no query)`);
    } else if (/\.m?js$/.test(file)) {
      const bundle = homeBundle(file);
      const writes = file === SPOTIFY_CONFIG || bundle;
      // A comment in hand-written code may say where something came from; a bundle is read as it ships.
      const source = bundle ? text : code(text);
      // An href in data (a palette entry) is a link the visitor follows, not a request.
      let rest = source.replace(/(\bhref["']?\s*:\s*)(["'`])([^"'`\s]*)\2/g, (whole, key, q, url) => (plainLink(url) ? `${key}${q}${q}` : whole));
      if (writes) rest = rest.replace(SPOTIFY_LITERALS, '$1$1');
      if (SPOTIFY_HOST.test(rest)) errors.push(writes ? `Spotify is named in ${file} other than by the player's two addresses (workspace/spotify/config.mjs)` : `Spotify is named in ${file}: only ${SPOTIFY_CONFIG} and the homepage's bundle may write the player's address`);
      if ((writes || file === SPOTIFY_WIDGET) && SHARE_STRING.test(source)) errors.push(`${file} writes a Spotify share link's own parameter (si or pt)`);
      if (bundle) {
        for (const [key, url] of [['embedUrl', EMBED_URL], ['playlistUrl', PLAYLIST_URL]]) {
          const every = (text.match(new RegExp(`(["'\`])${quoteRe(url)}\\1`, 'g')) || []).length;
          const asContent = (text.match(new RegExp(`\\b${key}["']?\\s*:\\s*(["'\`])${quoteRe(url)}\\1`, 'g')) || []).length;
          if (every !== asContent) errors.push(`${file} writes the Spotify player's address other than as the homepage content's ${key} (workspace/home/content.mjs), the one place its card reads it from`);
        }
      }
      if (file !== SPOTIFY_WIDGET && configImport(source, file)) errors.push(`${file} imports ${SPOTIFY_CONFIG}: only ${SPOTIFY_WIDGET} may, so nothing else can reach the player's address`);
      if (file !== SPOTIFY_WIDGET && !bundle && MAKES_IFRAME.test(source)) errors.push(`Code that makes an iframe outside the Spotify player: ${file}`);
    } else if (file.endsWith('.xml')) {
      // A feed carries its posts' HTML, escaped or in CDATA: read it as a feed reader shows it.
      const xml = decode(text, true);
      for (const [tag] of xml.matchAll(/<(?:iframe|script|img|link)\b[^>]*>/gi)) if (SPOTIFY_HOST.test(tag)) errors.push(`Spotify is loaded (an iframe, script, image or link) in ${file}`);
      if (SPOTIFY_HOST.test(withoutPlainLinks(xml))) errors.push(`Spotify is named in ${file} other than in a plain link`);
    } else if (SPOTIFY_HOST.test(text)) errors.push(`Spotify is named in ${file}`);
  }
  // Text files the checks above do not read (an SVG, a web manifest, a source map, captions, notes) name it nowhere.
  for (const { file } of files) {
    if (!/\.(?:svg|htm|xhtml|webmanifest|map|vtt|srt|csv|tsv|md|ics|ya?ml|rss|atom)$/i.test(file)) continue;
    if (SPOTIFY_HOST.test(decode(await readFile(`${root}/${file}`, 'utf8'), true))) errors.push(`Spotify is named in ${file}`);
  }
}
if (errors.length) { console.error([...new Set(errors)].join('\n')); process.exitCode = 1; }
else console.log(`Verified ${files.length} production files: local links, anchors, asset/module paths, JS syntax, case sensitivity, metadata, and repository hygiene (${(files.reduce((n,x)=>n+x.bytes,0)/1024/1024).toFixed(1)} MiB).`);
