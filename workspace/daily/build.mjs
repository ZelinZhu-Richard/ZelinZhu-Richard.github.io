import { cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LOOKS, MOTION_BOOT, pages } from '../../site/pages.mjs';
import { SCENES, opening, two } from '../../site/instrument.mjs';
import { PARTS } from '../stones/parts.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));

// Runtime allowlist (ARCHITECTURE.md). Docs, tests, sim, supabase/, _private, .qa, fixtures and dev HTML (e.g. a pets gallery) never ship.
const DIRS = ['app', 'engine', 'pets'];
const EXCLUDE = /(^|[\\/])(fixtures|tests?|sim|_private|\.qa|node_modules)([\\/]|$)|\.(md|mjs|py|html|test\.js)$|(^|[\\/])\./;
const ROUTES = [
  ['pages/index.html', 'daily/index.html', '/daily/'],
  ['pages/eggs.html', 'daily/eggs/index.html', '/daily/eggs/'],
];

async function exists(path) {
  try { await stat(path); return true; } catch { return false; }
}

async function copyTree(from, to) {
  const entries = await readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    const src = join(from, entry.name);
    if (EXCLUDE.test(relative(source, src))) continue;
    if (entry.isDirectory()) await copyTree(src, join(to, entry.name));
    else {
      await mkdir(to, { recursive: true });
      await cp(src, join(to, entry.name));
    }
  }
}

// ---- The page look (site/DESIGN.md) ----
// Daily builds its own HTML (pages/*.html), so it takes the site's chrome from a page site/pages.mjs renders: the
// header, the footer and, on the instrument look, what frame() puts in the head and at the top of the body (the
// motion boot line and module, the live sky's canvas, the margins' sky, the crank, the drawn line). /research/ is
// the source: it is the approved instrument page, with the scene footer.
// DAILY_LOOK: 'instrument' puts both Daily pages on it (December 2026). What Daily's own app does on purpose,
// app/backend.js fetching /daily/snapshot.json and app/cloud.js reading Supabase, whose address app/cloud-config.js
// holds (workspace/daily/README: Sync), is the one exception tools/verify.mjs makes to its rule that nothing an
// instrument page runs asks another host. null renders the older look (the same chrome every page had on it and the
// template's own hero), which the tests still check.
export const DAILY_LOOK = 'instrument';
// The opening's illustration on /daily/ (the asset contract in workspace/scenes; Now shares it).
export const DAILY_HERO = SCENES.daily;
const CHROME_SOURCE = 'research/index.html';
const take = (html, pattern, what) => {
  const found = html.match(pattern)?.[0];
  if (!found) throw new Error(`Daily: no ${what} in ${CHROME_SOURCE} to share.`);
  return found;
};

/** The site header (Daily marked as the current page) and footer, for the given look. */
export function siteChrome({ look = DAILY_LOOK } = {}) {
  const page = pages().get(CHROME_SOURCE);
  const header = take(page, /<header class="site-header"[^>]*>[\s\S]*?<\/header>/, 'site header');
  if (!header.includes('href="/daily/"')) throw new Error('Daily navigation is missing.');
  const active = header.replace(/ aria-current="[^"]*"/g, '').replace('href="/daily/"', 'href="/daily/" aria-current="page"');
  const footer = take(page, /<footer class="site-footer[^"]*"[^>]*>[\s\S]*?<\/footer>/, 'site footer');
  if (look === 'instrument') return { header: active, footer };
  // The older look: the same header without the motion system's hooks, and the plain footer (its invitation, the
  // site index and the last line), as frame() writes for a page without a look.
  const plain = active.replace(' data-reveal="header"', '').replace(/\n<span class="rule rule--up" aria-hidden="true"><span><\/span><\/span>/, '');
  const call = take(footer, /<p class="footer-call"[^>]*>[\s\S]*?<\/p>|<p(?: data-parallax="\d+")?>[\s\S]*?<\/p>/, 'footer invitation').replace(/^<p[^>]*>|<\/p>$/g, '');
  const index = take(footer, /<nav class="footer-index"[\s\S]*?<\/nav>/, 'site index');
  const bottom = take(footer, /<div class="footer-bottom">[\s\S]*?<\/div>/, 'footer line');
  return { header: plain, footer: `<footer class="site-footer">\n<p>${call}</p>\n${index}\n${bottom}\n</footer>` };
}

/** What frame() writes at the top of an instrument page's body, with Daily's own sky preset. */
export function instrumentBody(preset = 'daily') {
  const page = pages().get(CHROME_SOURCE);
  const start = take(page, /<body[^>]*>\n/, 'body').length + page.indexOf('<body');
  const prefix = page.slice(start, page.indexOf('<a class="skip-link"'));
  if (!prefix.includes('<canvas class="skyfield"') || !prefix.includes('class="crank"')) throw new Error(`Daily: ${CHROME_SOURCE} no longer starts with the sky and the crank.`);
  return prefix.replace(/(<canvas class="skyfield" aria-hidden="true" data-preset=")[\w-]+(")/, `$1${preset}$2`);
}

// The pages' copy stays in their templates (pages/*.html: the hero's eyebrow, title and lede; workspace/og's cards
// are checked against it). On the instrument look the hero becomes the shared opening (site/instrument.mjs opening()):
// the page's name as the giant title, its place among the seven in the eyebrow, and the old title as the lede's first
// sentence. The app's own slots (app/daily.js fills the status line and the four stats) stay, once each; the stats
// follow the opening as its readout, so the opening keeps one subject. art: the illustration; Eggs, a page of Daily,
// shows Daily's, as the Neon Rain page shows Art's.
export const OPENINGS = Object.freeze({
  'pages/index.html': { title: 'Daily', art: true },
  'pages/eggs.html': { title: 'Eggs', art: true },
});
const DAILY_PART = PARTS.findIndex(p => p.id === 'daily') + 1;
const HERO = /<section class="hero(?: hero--single)?" aria-labelledby="([\w-]+)">\n<div class="hero-copy">\n<p class="eyebrow-mono">Daily · ([^<]+)<\/p>\n<h1 id="\1">([^<]+)<\/h1>\n<p class="lede">([^<]+)<\/p>(\n<div id="status-line" class="status-slot"><\/div>)?\n<\/div>(\n<div id="hero-stats" class="hero-stats"><\/div>)?\n<\/section>/;

/** A template's hero, read into its parts: { id, label, first, lede, status, stats } (null when there is none). */
export function readHero(template) {
  const m = HERO.exec(template);
  return m && { id: m[1], label: m[2], first: m[3], lede: m[4], status: Boolean(m[5]), stats: Boolean(m[6]), markup: m[0] };
}

/** The hero as the instrument look's opening. o: OPENINGS[template]. */
export function dailyOpening(hero, o) {
  const label = hero.label.charAt(0).toUpperCase() + hero.label.slice(1);
  return `${opening({
    id: hero.id,
    eyebrow: `${two(DAILY_PART)} / ${two(PARTS.length)} · ${label}`,
    title: o.title,
    lede: `${hero.first} ${hero.lede}`,
    after: hero.status ? '<div id="status-line" class="status-slot"></div>' : '',
    art: o.art ? DAILY_HERO : null,
  })}${hero.stats ? '\n<div id="hero-stats" class="hero-stats"></div>' : ''}`;
}

/** A Daily page: its template with the site's chrome, and on the instrument look the head and body hooks too. */
export async function renderPage(template, path, { look = DAILY_LOOK } = {}) {
  const { header, footer } = siteChrome({ look });
  let html = (await readFile(join(source, template), 'utf8'))
    .replace('<!-- PORTFOLIO_HEADER -->', header)
    .replace('<!-- PORTFOLIO_FOOTER -->', footer);
  if (look === 'instrument') {
    const hero = readHero(html);
    if (!hero || !OPENINGS[template]) throw new Error(`Daily page ${template}: its hero is not the shape build.mjs reads (readHero()), or OPENINGS has no entry for it.`);
    html = html.replace(hero.markup, dailyOpening(hero, OPENINGS[template]));
    const { theme, ambient } = LOOKS.instrument;
    html = html
      .replace('<html lang="en">', '<html lang="en" data-look="instrument">')
      .replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="color-scheme" content="dark">')
      .replace(/<meta name="theme-color" content="[^"]*">/, `<meta name="theme-color" content="${theme}">`)
      .replace('<script src="/portfolio.js" defer></script>', `<script src="/portfolio.js" defer></script>\n${MOTION_BOOT}\n<script type="module" src="/motion/motion.js"></script>`)
      .replace(/<body class="daily-page">\n/, `<body class="daily-page" data-ambient-background="${ambient}">\n${instrumentBody('daily')}`);
    if (!html.includes('data-look="instrument"') || !html.includes(MOTION_BOOT) || !html.includes('data-ambient-background="off"')) throw new Error(`Daily page ${template} did not take the instrument look's hooks.`);
  }
  const canonical = `https://zelinzhu-richard.github.io${path}`;
  if (!html.includes(`<link rel="canonical" href="${canonical}">`) || !html.includes(`<meta property="og:url" content="${canonical}">`)) {
    throw new Error(`Daily page ${template} must carry canonical and og:url for ${canonical}.`);
  }
  const left = html.match(/<!-- PORTFOLIO_[A-Z]+ -->/);
  if (left) throw new Error(`Daily page ${template} has a placeholder left: ${left[0]}`);
  return html;
}

// The published snapshot if the owner committed one; otherwise a clearly labelled preview
// (kind 'preview') played by the real engine with a fixed seed: a short run of complete days.
async function snapshotJson() {
  const published = join(source, 'public', 'snapshot.json');
  if (await exists(published)) return readFile(published, 'utf8');
  if (await exists(join(source, 'engine', 'index.js'))) {
    try { return `${JSON.stringify(await enginePreview(), null, 2)}\n`; } catch (err) { console.warn(`Daily: engine preview failed, using the fixture preview (${err.message})`); }
  }
  // TODO(integration): remove this fallback once the engine preview is stable.
  const { previewSnapshot } = await import(pathToFileURL(join(source, 'app', 'fixtures', 'views.js')).href);
  return `${JSON.stringify(previewSnapshot(Date.UTC(2026, 10, 12, 20, 30)), null, 2)}\n`;
}

export async function enginePreview(days = 9) {
  const E = await import(pathToFileURL(join(source, 'engine', 'index.js')).href);
  const at = (day, hourUtc) => Date.UTC(2026, 10, 2 + day, hourUtc, 0); // November: New York = UTC−5
  let s = E.newGame({ seed: 20261024, now: at(0, 14), tasks: E.DEFAULT_TASKS });
  const run = (action, now) => { s = E.applyAction(s, action, now).state; };
  for (let d = 0; d < days; d += 1) {
    const now = at(d, 22); // 17:00 New York
    s = E.advance(s, now).state;
    for (const egg of E.viewEggs(s).petEggs) if (egg.servings >= egg.need) run({ type: 'petEgg/hatch', petEggId: egg.id }, now);
    const today = E.viewToday(s, now);
    if (d % 3 === 2) for (const t of today.tasks.slice(0, 2)) if (t.raiseTo?.length) run({ type: 'task/raise', taskId: t.id, level: t.raiseTo[0] }, now);
    const list = E.viewToday(s, now).tasks;
    for (const t of d === days - 1 ? list.slice(0, 4) : list) if (!t.ticked) run({ type: 'task/tick', taskId: t.id }, now); // today: 4 of 6 done
    for (const p of E.viewPets(s, now).active) {
      const pool = E.viewToday(s, now).food.pool;
      if (pool > 0) run({ type: 'pet/feed', petId: p.id, amount: Math.min(pool, d === days - 1 ? 100 : 160) }, now);
    }
  }
  const last = at(days - 1, 22);
  return E.publicSnapshot(s, last, { preview: true });
}

// The vendored supabase-js (PLAN.md section 1 "Later"): every file must match vendor/manifest.json, like Gym's vendor.
export async function verifyVendor(dir = join(source, 'vendor')) {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  for (const entry of manifest.files) {
    const bytes = await readFile(join(dir, '..', entry.file));
    if (bytes.length !== entry.bytes || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error(`Daily vendor integrity failed: ${entry.file}`);
  }
  return manifest;
}

// app/cloud-config.js may only hold public values: the project URL and the publishable/anon key.
export function assertPublicCloud(cloud) {
  const key = String(cloud?.anonKey || '');
  if (/^sb_secret_/.test(key)) throw new Error('app/cloud-config.js holds a secret key (sb_secret_…). Paste the publishable key instead.');
  const payload = key.split('.')[1];
  if (payload) {
    let role = null;
    try { role = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role; } catch { /* not a JWT */ }
    if (role === 'service_role') throw new Error('app/cloud-config.js holds the service_role key. Paste the anon key instead.');
  }
  if (cloud?.url && !/^https:\/\/[a-z0-9.-]+$/i.test(cloud.url)) throw new Error(`app/cloud-config.js url must be an https origin such as https://<project-ref>.supabase.co (got ${cloud.url}).`);
}

export async function buildDaily(output) {
  const { CLOUD } = await import(pathToFileURL(join(source, 'app', 'cloud-config.js')).href);
  assertPublicCloud(CLOUD);
  const manifest = await verifyVendor();
  const target = join(output, 'daily');
  await mkdir(join(target, 'eggs'), { recursive: true });
  for (const [template, file, path] of ROUTES) await writeFile(join(output, file), await renderPage(template, path));
  await cp(join(source, 'style.css'), join(target, 'style.css'));
  for (const dir of DIRS) if (await exists(join(source, dir))) await copyTree(join(source, dir), join(target, dir));
  await mkdir(join(target, 'vendor'), { recursive: true });
  for (const entry of manifest.files) await cp(join(source, entry.file), join(target, entry.file));
  await cp(join(source, 'vendor', 'manifest.json'), join(target, 'vendor', 'manifest.json')); // verify.mjs checks the bundle against it
  await writeFile(join(target, 'snapshot.json'), await snapshotJson());
}

export const DAILY_EXCLUDE = EXCLUDE;
