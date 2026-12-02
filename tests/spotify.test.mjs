// The Spotify player (workspace/spotify/README.md): the config's two addresses exactly as published, the widget's pure
// parts and its wiring (on a small stand-in DOM), the Fun page's Favourite songs chapter as built, no Spotify address in
// any page but the plain link, and tools/verify.mjs's rule for the one other host, with the cases it lets through and
// the ones it stops.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as config from '../workspace/spotify/config.mjs';
import { PLAYLIST_ID, EMBED_URL, PLAYLIST_URL } from '../workspace/spotify/config.mjs';
import { playerAttributes, playerHeight, mount, PLAYER_ALLOW, PLAYER_HEIGHTS, PLAYER_REFERRER, PLAYER_TITLE, HOOKS, HIDE_LABEL } from '../workspace/spotify/widget.js';
import { homeContent } from '../workspace/home/content.mjs';
import { spotifyCard, SPOTIFY_ASSETS, SPOTIFY_NOTE, LOAD_LABEL, OPEN_LABEL } from '../workspace/spotify/card.mjs';
import { buildSpotify, SPOTIFY_FILES } from '../workspace/spotify/build.mjs';
import { pages } from '../site/pages.mjs';
import { renderFlash } from '../workspace/flash/build.mjs';
import { renderPaperPiano } from '../workspace/ppiano/build.mjs';
import { renderGym } from '../workspace/gym/build.mjs';
import { renderDomainExpansion } from '../workspace/domainexp/build.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const spotifyDir = join(repoRoot, 'workspace', 'spotify');
const SPOTIFY_HOST = /(?:spotify\.com|spotifycdn\.com|scdn\.co|spoti\.fi)/i;
const between = (html, start, end) => { const at = html.indexOf(start); assert.ok(at >= 0, start); return html.slice(at, html.indexOf(end, at)); };

// ---- The config ----
test('the config holds the playlist and its two addresses, exactly as published, with no share-link parameters', () => {
  assert.deepEqual(Object.keys(config).sort(), ['EMBED_URL', 'PLAYLIST_ID', 'PLAYLIST_URL']);
  assert.equal(PLAYLIST_ID, '1JtJtJEcDxBCHW5USescmf');
  assert.match(PLAYLIST_ID, /^[A-Za-z0-9]{22}$/);
  assert.equal(EMBED_URL, 'https://open.spotify.com/embed/playlist/1JtJtJEcDxBCHW5USescmf?utm_source=generator&theme=0');
  assert.equal(PLAYLIST_URL, 'https://open.spotify.com/playlist/1JtJtJEcDxBCHW5USescmf');
  const embed = new URL(EMBED_URL);
  assert.equal(embed.origin, 'https://open.spotify.com');
  assert.equal(embed.pathname, `/embed/playlist/${PLAYLIST_ID}`);
  assert.deepEqual([...embed.searchParams], [['utm_source', 'generator'], ['theme', '0']], 'the embed carries its two parameters and no other');
  assert.equal(embed.hash, '');
  const playlist = new URL(PLAYLIST_URL);
  assert.equal(playlist.origin, 'https://open.spotify.com');
  assert.equal(playlist.pathname, `/playlist/${PLAYLIST_ID}`);
  assert.equal(playlist.search + playlist.hash, '', 'the link carries no query');
  for (const url of [EMBED_URL, PLAYLIST_URL]) {
    assert.doesNotMatch(url, /[?&](?:si|pt)=/, url);
    assert.equal(new URL(url).searchParams.has('si') || new URL(url).searchParams.has('pt'), false, url);
  }
});

// ---- The widget's pure parts ----
test('the player\'s attributes: the config\'s embed address, the contract\'s title, lazy, the allow list, the referrer policy', () => {
  assert.deepEqual(playerAttributes('full'), [
    ['src', EMBED_URL],
    ['title', "Spotify playlist: Richard's favourite songs"],
    ['width', '100%'],
    ['height', '352'],
    ['loading', 'lazy'],
    ['allow', 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'],
    ['referrerpolicy', 'strict-origin-when-cross-origin'],
  ]);
  assert.deepEqual(playerAttributes(), playerAttributes('full'));
  assert.equal(new Map(playerAttributes('compact')).get('height'), '152');
  assert.deepEqual(PLAYER_HEIGHTS, { compact: 152, full: 352 });
  for (const size of ['full', undefined, 'huge', '__proto__', 'toString']) assert.equal(playerHeight(size), 352, String(size));
  assert.equal(playerHeight('compact'), 152);
  assert.equal(PLAYER_TITLE, "Spotify playlist: Richard's favourite songs");
  // No border by attribute (widget.css takes it off), no inline style, no address but the config's.
  const names = playerAttributes('full').map(([name]) => name);
  for (const name of ['frameborder', 'style', 'allowfullscreen', 'sandbox']) assert.ok(!names.includes(name), name);
  assert.equal(playerAttributes('compact').filter(([, value]) => SPOTIFY_HOST.test(value)).length, 1);
});

// A stand-in for the few DOM parts widget.js uses, and a parser good enough for the card's own markup (no void tags).
class Node {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), children: [], parent: null, listeners: new Map(), textContent: '', className: '' });
  }
  get hidden() { return this.attrs.has('hidden'); }
  set hidden(on) { if (on) this.attrs.set('hidden', ''); else this.attrs.delete('hidden'); }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  hasAttribute(name) { return this.attrs.has(name); }
  append(child) { child.parent = this; this.children.push(child); }
  after(node) { const list = this.parent.children; list.splice(list.indexOf(this) + 1, 0, node); node.parent = this.parent; }
  remove() { const list = this.parent.children; list.splice(list.indexOf(this), 1); this.parent = null; }
  addEventListener(type, fn) { this.listeners.set(type, [...(this.listeners.get(type) || []), fn]); }
  click() { for (const fn of this.listeners.get('click') || []) fn({ type: 'click', target: this }); }
  focus() { this.ownerDocument.activeElement = this; }
  *walk() { for (const child of this.children) { yield child; yield* child.walk(); } }
  querySelectorAll(selector) {
    const attr = /^\[([\w-]+)\]$/.exec(selector);
    assert.ok(attr, `the stand-in DOM reads attribute selectors only: ${selector}`);
    return [...this.walk()].filter(el => el.hasAttribute(attr[1]));
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}
function standIn(html) {
  const made = [];
  const doc = { activeElement: null, createElement: tag => { made.push(tag); return new Node(tag, doc); } };
  const body = new Node('body', doc);
  const stack = [body];
  for (const m of html.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>|([^<]+)/gi)) {
    if (m[4] !== undefined) { stack.at(-1).textContent += m[4]; continue; }
    if (m[1]) { assert.equal(stack.pop().tagName, m[2].toUpperCase(), 'the card\'s markup is well nested'); continue; }
    const el = new Node(m[2], doc);
    for (const a of m[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(a[1], a[2] ?? '');
    stack.at(-1).append(el);
    stack.push(el);
  }
  assert.equal(stack.length, 1, 'every tag is closed');
  doc.querySelectorAll = selector => body.querySelectorAll(selector);
  return { doc, body, made };
}
const iframes = body => [...body.walk()].filter(el => el.tagName === 'IFRAME');

test('the widget on the card\'s own markup: nothing from Spotify until the press, then the player, focus, and Hide player', () => {
  const { doc, body, made } = standIn(spotifyCard({ id: 'songs' }));
  const [card] = body.querySelectorAll(`[${HOOKS.root}]`);
  const load = body.querySelector(`[${HOOKS.load}]`);
  const slot = body.querySelector(`[${HOOKS.slot}]`);
  assert.ok(card && load && slot);
  assert.ok(load.hidden, 'the button ships hidden');
  assert.equal(mount(doc), 1);
  assert.equal(mount(doc), 0, 'a placeholder is wired once');
  assert.equal(load.hidden, false, 'the widget shows its button');
  assert.deepEqual(made, ['button'], 'mounting makes only the Hide button: no iframe, nothing that fetches');
  assert.equal(iframes(body).length, 0);
  const hide = load.parent.children[load.parent.children.indexOf(load) + 1];
  assert.equal(hide.textContent, HIDE_LABEL);
  assert.equal(hide.getAttribute('type'), 'button');
  assert.ok(hide.hidden, 'nothing to hide yet');

  load.click();
  assert.equal(iframes(body).length, 1);
  const [player] = slot.children;
  assert.equal(player.tagName, 'IFRAME', 'the player goes into the slot');
  assert.deepEqual([...player.attrs], playerAttributes('full'));
  assert.ok(load.hidden && !hide.hidden, 'the press swaps Load player for Hide player');
  assert.equal(doc.activeElement, player, 'focus moves to the player, which its title names');
  load.click();
  assert.equal(iframes(body).length, 1, 'a second press makes no second player');

  hide.click();
  assert.equal(iframes(body).length, 0, 'Hide player takes the player out (and so stops it)');
  assert.equal(slot.children.length, 0);
  assert.ok(!load.hidden && hide.hidden);
  assert.equal(doc.activeElement, load, 'focus goes back to Load player');
  load.click();
  assert.equal(iframes(body).length, 1, 'and it can be loaded again');
});

test('the compact card asks for the 152px player; a placeholder without its parts is left alone', () => {
  const { doc, body } = standIn(spotifyCard({ id: 'chip', size: 'compact' }));
  assert.equal(body.querySelector(`[${HOOKS.root}]`).getAttribute(HOOKS.root), 'compact');
  mount(doc);
  body.querySelector(`[${HOOKS.load}]`).click();
  assert.equal(iframes(body)[0].getAttribute('height'), '152');
  const bare = standIn('<div data-spotify="full"><p>No button here.</p></div>');
  assert.equal(mount(bare.doc), 0);
  assert.deepEqual(bare.made, []);
  assert.throws(() => spotifyCard({ id: 'Bad id' }), /an id for the note/);
});

// ---- The Fun page ----
test('Fun: Favourite songs is the fifth chapter, after Flash and before the closing links, with one placeholder', () => {
  const all = pages();
  const fun = all.get('fun/index.html');
  assert.equal((fun.match(/\sdata-spotify="/g) || []).length, 1, 'one placeholder');
  assert.equal((fun.match(/\sdata-spotify-load\b/g) || []).length, 1, 'one button');
  const songs = between(fun, '<section id="songs" class="chapter"', '\n</section>');
  assert.ok(fun.indexOf('<section id="flash" class="chapter"') < fun.indexOf('<section id="songs" class="chapter"'), 'after Flash');
  assert.ok(fun.indexOf('<section id="songs" class="chapter"') < fun.indexOf('<aside class="related"'), 'before the closing links');
  assert.match(songs, /<h2 id="songs-title" data-reveal="lines"><span class="dial" data-count>05\.5<\/span> Favourite songs<\/h2>/);
  // The card is a direct child of the chapter's body (which has no reveal hook), right after the lead, and carries no
  // reveal hook of its own, so nothing can hold its button hidden.
  assert.ok(songs.includes(`<div class="chapter-body">\n<p class="chapter-lead" data-reveal="rise" data-fill>A playlist I keep coming back to.</p>\n${spotifyCard({ id: 'songs' })}\n</div>`));
  const card = between(songs, '<div class="spotify-card"', '<p class="chapter-more spotify-open">');
  assert.doesNotMatch(card, /data-reveal|data-fill|data-parallax|data-drift/);
  assert.match(card, /<button type="button" class="spotify-load" data-spotify-load aria-describedby="songs-note" hidden>Load player<\/button>/);
  assert.match(card, /<p class="spotify-note" id="songs-note">The player is Spotify’s own\. It loads from Spotify[^<]*only when you ask for it\.<\/p>/);
  assert.match(card, /<span class="plate-marks" aria-hidden="true">/);
  // The plain link, with the site's new-tab convention, under the card; it works without JavaScript.
  const linkRow = between(songs, '<p class="chapter-more spotify-open">', '</p>');
  assert.equal(linkRow, `<p class="chapter-more spotify-open"><a href="${PLAYLIST_URL}" target="_blank" rel="noopener noreferrer">${OPEN_LABEL} <span aria-hidden="true">↗</span><span class="visually-hidden"> (opens in a new tab)</span></a>`);
  assert.equal(LOAD_LABEL, 'Load player');
  // Its stylesheet and script, on Fun only.
  assert.deepEqual(SPOTIFY_ASSETS, { stylesheet: '/spotify/widget.css', script: '/spotify/widget.js' });
  const head = fun.slice(0, fun.indexOf('</head>'));
  assert.ok(head.includes('<link rel="stylesheet" href="/spotify/widget.css">'));
  assert.ok(head.includes('<script type="module" src="/spotify/widget.js"></script>'));
  for (const [file, html] of all) if (file !== 'fun/index.html') assert.ok(!html.includes('/spotify/'), `${file} has no Spotify parts`);
  // The page scale marks all five chapters; the readout keeps its four ways in.
  assert.ok(fun.includes('<a href="#songs"><span class="scale-n">05.5</span>'));
  assert.equal((between(fun, '<nav class="readout"', '</nav>').match(/<li><a href="#/g) || []).length, 4);
});

test('no built page has an iframe or names Spotify, except the plain link to the playlist on Fun', async () => {
  const built = [...pages(), ...await Promise.all([['flash/index.html', renderFlash], ['ppiano/index.html', renderPaperPiano], ['gym/index.html', renderGym], ['domainexp/index.html', renderDomainExpansion]].map(async ([file, render]) => [file, await render()]))];
  assert.ok(built.length > 15);
  for (const [file, html] of built) {
    assert.doesNotMatch(html, /<iframe\b/i, `${file}: no iframe in the HTML`);
    assert.ok(!html.includes(EMBED_URL) && !html.includes(EMBED_URL.replace('&', '&amp;')) && !html.includes('/embed/playlist/'), `${file}: the player's address is never in the HTML`);
    const links = html.split(`href="${PLAYLIST_URL}"`).length - 1;
    assert.equal(links, file === 'fun/index.html' ? 1 : 0, `${file}: the plain link`);
    assert.doesNotMatch(html.replaceAll(`href="${PLAYLIST_URL}"`, ''), SPOTIFY_HOST, `${file}: no other Spotify address`);
    assert.doesNotMatch(html, /rel="(?:preconnect|dns-prefetch|preload|prefetch|modulepreload)"[^>]*spotify/i, file);
  }
});

// ---- The two players agree ----
// The homepage's music card (workspace/home/app/components/MusicChip.vue, its words in workspace/home/content.mjs) and
// Fun's card are two players of one playlist: the same three constants, the same words, the same iframe. The link's
// words are the same on both; Fun's carries the site's new-tab mark (↗ and "(opens in a new tab)", from link()), and
// the homepage's is a same-tab link like the homepage's other links.
test('the homepage\'s card and Fun\'s card: one config, the same words and the same iframe', async () => {
  const home = homeContent();
  assert.deepEqual(home.spotify, { playlistId: PLAYLIST_ID, embedUrl: EMBED_URL, playlistUrl: PLAYLIST_URL });
  assert.equal(home.ui.openPlaylist, OPEN_LABEL);
  assert.equal(home.ui.loadPlayer, LOAD_LABEL);
  assert.equal(home.ui.playerNote, SPOTIFY_NOTE, 'the same note, which says the player is Spotify\'s own');
  assert.equal(home.ui.playerTitle, PLAYER_TITLE);
  assert.ok(pages().get('fun/index.html').includes(`<span class="dial" data-count>05.5</span> ${home.ui.musicTitle}</h2>`), 'one name, Favourite songs');
  const chip = await readFile(join(repoRoot, 'workspace', 'home', 'app', 'components', 'MusicChip.vue'), 'utf8');
  const iframe = chip.match(/<iframe\b[\s\S]*?\/>/)?.[0] || '';
  for (const attr of [':src="spotify.embedUrl"', ':title="ui.playerTitle"', 'width="100%"', 'loading="lazy"', `allow="${PLAYER_ALLOW}"`, `referrerpolicy="${PLAYER_REFERRER}"`]) assert.ok(iframe.includes(attr), attr);
  assert.match(chip, new RegExp(`const HEIGHT = Object\\.freeze\\(\\{ compact: ${PLAYER_HEIGHTS.compact}, tracks: ${PLAYER_HEIGHTS.full} \\}\\);`));
  // As released: the chip's plain link is the config's playlist address, and the bundle carries both addresses whole.
  const release = join(repoRoot, 'workspace', 'home', 'release');
  for (const file of ['index.html', join('contacts', 'index.html')]) assert.ok((await readFile(join(release, file), 'utf8')).includes(`<a class="music-chip" href="${PLAYLIST_URL}">Music<span class="visually-hidden">: open playlist in Spotify</span></a>`), file);
  const bundle = (await Promise.all((await readdir(join(release, '_home'))).filter(f => f.endsWith('.js')).map(f => readFile(join(release, '_home', f), 'utf8')))).join('\n');
  for (const url of [EMBED_URL, PLAYLIST_URL]) assert.match(bundle, new RegExp(`([\`"'])${url.replace(/[.?&/]/g, '\\$&')}\\1`), url);
});

// ---- What ships ----
test('the build ships the widget, its config and the card\'s style, as written, and keeps the build-time markup', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'spotify-build-'));
  try {
    await buildSpotify(dir);
    assert.deepEqual((await readdir(join(dir, 'spotify'))).sort(), [...SPOTIFY_FILES].sort());
    assert.deepEqual([...SPOTIFY_FILES].sort(), ['config.mjs', 'widget.css', 'widget.js']);
    for (const file of SPOTIFY_FILES) assert.equal(await readFile(join(dir, 'spotify', file), 'utf8'), await readFile(join(spotifyDir, file), 'utf8'), file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  // The widget names no address and makes no request of its own; the config is its one source.
  const widget = await readFile(join(spotifyDir, 'widget.js'), 'utf8');
  assert.match(widget, /^import \{ EMBED_URL \} from '\.\/config\.mjs';$/m);
  assert.doesNotMatch(widget, /https?:|\/\/[\w-]+\.|\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|document\.cookie/);
  // The card's stylesheet: every rule on the instrument look, square, no shadow or glow.
  const css = (await readFile(join(spotifyDir, 'widget.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, head] of css.matchAll(/(?:^|[{}])([^{}]*)\{/g)) {
    if (head.trim().startsWith('@')) continue;
    for (const selector of head.split(',')) assert.match(selector.trim(), /^html\[data-look="instrument"\] /, selector);
  }
  assert.doesNotMatch(css, /border-radius:(?!0[;}])|box-shadow|text-shadow|backdrop-filter|filter:|gradient/);
  assert.match(css, /\.spotify-slot iframe\{[^}]*height:352px[^}]*border:0/);
  assert.match(css, /\.spotify-card\{[^}]*max-width:640px[^}]*border:1px solid var\(--line\)[^}]*background:var\(--paper\)/);
});

// ---- tools/verify.mjs's rule ----
// verify.mjs always opens the CV, so a scratch output folder needs a stand-in. It reports much else about a scratch
// folder; only its Spotify, iframe and policy messages (spotifyLines) and the instrument rule's matter here.
const verify = async files => {
  const dir = await mkdtemp(join(tmpdir(), 'player-verify-'));
  try {
    await writeFile(join(dir, 'Zelin_Zhu_CV.pdf'), '%PDF-1.4\n');
    await buildSpotify(dir);
    for (const [file, text] of Object.entries(files)) {
      await mkdir(dirname(join(dir, file)), { recursive: true });
      await writeFile(join(dir, file), text);
    }
    const { stderr } = spawnSync(process.execPath, [join(repoRoot, 'tools', 'verify.mjs'), dir], { encoding: 'utf8' });
    return stderr.split('\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};
const spotifyLines = lines => lines.filter(line => /spotify|iframe|Content-Security-Policy|share link/i.test(line));
const page = (body, head = '') => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n${head}</head>\n<body>\n${body}\n</body>\n</html>\n`;
const WIDGET_TAG = '<script type="module" src="/spotify/widget.js"></script>\n';
const csp = frames => `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; ${frames}">\n`;

test('verify.mjs lets through the player\'s one host where it belongs: the widget and its config, the homepage\'s bundle, plain links', async () => {
  const lines = await verify({
    // The Fun page as built: an instrument page whose widget imports the config with its two addresses.
    'fun/index.html': pages().get('fun/index.html'),
    // The homepage's bundle may write the two addresses, as its content's embedUrl and playlistUrl, and make the iframe;
    // its shell may link the playlist and, with a policy, let frames come from Spotify.
    '_home/entry.js': `const c={spotify:{playlistId:"${PLAYLIST_ID}",embedUrl:${JSON.stringify(EMBED_URL)},playlistUrl:'${PLAYLIST_URL}'}};export const chip=h=>h("iframe",{src:c.spotify.embedUrl,title:"x"});\n`,
    'index.html': page(`<div id="__home"><a href="${PLAYLIST_URL}" target="_blank" rel="noopener noreferrer">Open playlist in Spotify</a></div>`, csp('frame-src https://open.spotify.com')).replace('<html lang="en">', '<html lang="en" data-home="story">'),
    // A page with the widget and a policy that lets frames come from Spotify only.
    'ok/csp.html': page(`<div data-spotify="full"></div>`, `${csp('frame-src https://open.spotify.com')}${WIDGET_TAG}`),
    // Any plain link to open.spotify.com without a query, a fragment on one, Spotify's privacy policy.
    'ok/link.html': page(`<p><a href="https://open.spotify.com/track/0000000000000000000000">A song</a>, <a href="${PLAYLIST_URL}#tracks">the list</a>, <a href="https://www.spotify.com/us/legal/privacy-policy/">Spotify’s privacy policy</a>.</p>`),
    // A blog post's plain link, as the feed carries it (escaped HTML in content:encoded).
    'blog/feed.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><item><title>A post</title><content:encoded>&lt;p&gt;&lt;a href=&quot;https://open.spotify.com/track/0000000000000000000000&quot;&gt;A song&lt;/a&gt;&lt;/p&gt;</content:encoded></item></channel></rss>\n`,
    // An outbound link in data (a palette entry), and a comment naming the site in hand-written code.
    'palette/extra.js': `// Links out, like open.spotify.com, are followed by the visitor.\nexport const items = [{ title: 'Favourite songs', href: '${PLAYLIST_URL}' }, { "href": "https://www.spotify.com/us/legal/privacy-policy/" }];\n`,
    // The widget's tag with a cache-busting query, and a policy that allows only the embed's path.
    'ok/versioned.html': page('<div data-spotify="full"></div>', `${csp('frame-src https://open.spotify.com/embed/')}<script type="module" src="/spotify/widget.js?v=1234"></script>\n`),
  });
  assert.deepEqual(spotifyLines(lines), []);
  // The Fun page's widget and its config pass the instrument rule (the config's two addresses are its one exception).
  assert.ok(!lines.some(line => /instrument page runs: spotify\/|External request from an instrument page: https:\/\/open\.spotify/.test(line)), lines.join('\n'));
  assert.ok(lines.some(line => /Missing local target: \/motion\/motion\.js in fun\/index\.html/.test(line)), 'the scratch folder really ran the page through the checker');
});

test('verify.mjs stops every other way of reaching Spotify, and a share link\'s own parameters', async () => {
  const messages = spotifyLines(await verify({
    'spotify/config.mjs': `${await readFile(join(spotifyDir, 'config.mjs'), 'utf8')}export const EXTRA = 1;\n`,
    'bad/iframe.html': page(`<iframe src="${EMBED_URL.replace('&', '&amp;')}" title="x"></iframe>`),
    'bad/preconnect.html': page('', '<link rel="preconnect" href="https://open.spotify.com">\n'),
    'bad/script.html': page('', '<script src="https://open.spotify.com/embed/iframe-api/v1" async></script>\n'),
    // A made-up share query, put together here so that no share-link parameter is written anywhere in the repo.
    'bad/share.html': page(`<a href="${PLAYLIST_URL}?${['si', '0123456789abcdef'].join('=')}">Open</a>`),
    'bad/image.html': page('<img src="https://i.scdn.co/image/ab67616d0000b273" alt="">'),
    'bad/prose.html': page('<p>It is at open.spotify.com.</p>'),
    'bad/csp-closed.html': page('<div data-spotify="full"></div>', `${csp("frame-src 'self'")}${WIDGET_TAG}`),
    'bad/csp-wide.html': page('<div data-spotify="full"></div>', `${csp('frame-src https://open.spotify.com https://www.youtube.com')}${WIDGET_TAG}`),
    'bad/csp-elsewhere.html': page('<p>No player here.</p>', csp('frame-src https://open.spotify.com')),
    'bad/no-placeholder.html': page('<p>No placeholder.</p>', WIDGET_TAG),
    'bad/placeholder-only.html': page('<div data-spotify="full"></div>'),
    'bad/instrument.html': page('<p>An instrument page.</p>', '<script type="module" src="/motion/extra.js"></script>\n').replace('<html lang="en">', '<html lang="en" data-look="instrument">'),
    'motion/extra.js': `export const u = '${EMBED_URL}';\n`,
    '_home/api.js': 'export const load = () => fetch("https://api.spotify.com/v1/playlists/x");\n',
    'canvasui/frame.js': "export const make = () => document.createElement('iframe');\n",
    'bad/style.css': 'a{background:url(https://i.scdn.co/x.png)}\n',
    'data.json': '{"u":"https://open.spotify.com/playlist/x"}\n',
  }));
  const expect = [
    /^spotify\/config\.mjs is not workspace\/spotify\/config\.mjs as written$/,
    /^A Spotify iframe in the built HTML of bad\/iframe\.html/,
    /^Spotify is named in bad\/iframe\.html other than in a plain link/,
    /^A <link> to Spotify \(a preconnect, preload or stylesheet\) in bad\/preconnect\.html$/,
    /^A Spotify script in bad\/script\.html$/,
    /^A Spotify share link's own parameter \(si or pt\) is published in bad\/share\.html$/,
    /^Spotify is named in bad\/share\.html other than in a plain link/,
    /^Spotify is named in bad\/image\.html other than in a plain link/,
    /^Spotify is named in bad\/prose\.html other than in a plain link/,
    /^bad\/csp-closed\.html has the Spotify player, so its Content-Security-Policy must allow frames from https:\/\/open\.spotify\.com and nothing else \(frame-src 'self'\)$/,
    /^bad\/csp-wide\.html has the Spotify player, so its Content-Security-Policy must allow frames from https:\/\/open\.spotify\.com and nothing else/,
    /^bad\/csp-elsewhere\.html has no Spotify player, so its Content-Security-Policy must not allow frames from Spotify/,
    /^bad\/no-placeholder\.html: a page loads \/spotify\/widget\.js exactly when it has a Spotify placeholder/,
    /^bad\/placeholder-only\.html: a page loads \/spotify\/widget\.js exactly when it has a Spotify placeholder/,
    /^Spotify is named in motion\/extra\.js: only spotify\/config\.mjs and the homepage's bundle may write the player's address$/,
    /^Spotify is named in _home\/api\.js other than by the player's two addresses/,
    /^Code that makes an iframe outside the Spotify player: canvasui\/frame\.js$/,
    /^Spotify is named in bad\/style\.css$/,
    /^Spotify is named in data\.json$/,
  ];
  for (const re of expect) assert.ok(messages.some(line => re.test(line)), `${re} in:\n${messages.join('\n')}`);
  // The instrument rule still holds outside the config: a script an instrument page runs may not name the player.
  const all = await verify({
    'bad/instrument.html': page('<p>An instrument page.</p>', '<script type="module" src="/motion/extra.js"></script>\n').replace('<html lang="en">', '<html lang="en" data-look="instrument">'),
    'motion/extra.js': `export const u = '${EMBED_URL}';\n`,
  });
  assert.ok(all.some(line => line === 'Another host named in code an instrument page runs: motion/extra.js'), all.join('\n'));
});

// The ways round the rule a review found (December 2026), each of which now fails: code that could reach Spotify at
// load (an image, a dynamic import, a preconnect made in code, the config imported by another module, a request of the
// address from the bundle), a share parameter added in code, an iframe from an inline script, a policy that lets any
// frame in, an address hidden behind character references, and a text file the other checks do not read.
test('verify.mjs stops code that could reach Spotify before the press, and the other ways round the rule', async () => {
  const share = ['si', '0123456789abcdef'].join('=');
  const widget = await readFile(join(spotifyDir, 'widget.js'), 'utf8');
  const instrument = (script, file) => [file, page('<p>An instrument page.</p>', `<script type="module" src="/${script}"></script>\n`).replace('<html lang="en">', '<html lang="en" data-look="instrument">')];
  const messages = spotifyLines(await verify({
    // The widget: an image, a dynamic import and a preconnect at load, and a share parameter on its src.
    'spotify/widget.js': `${widget.replace("['src', EMBED_URL]", `['src', EMBED_URL + '&' + '${share}']`)}\nnew Image().src = EMBED_URL;\nimport(EMBED_URL);\ndocument.head.append(Object.assign(document.createElement('link'), { rel: 'preconnect', href: EMBED_URL }));\n`,
    // Another module that imports the config, on an instrument page and on a plain one.
    'motion/extra.js': "import { EMBED_URL } from '/spotify/config.mjs';\nnew Image().src = EMBED_URL;\n",
    'palette/extra.js': "import { EMBED_URL } from '../spotify/config.mjs';\nfetch(EMBED_URL);\n",
    ...Object.fromEntries([instrument('motion/extra.js', 'bad/instrument.html'), ['bad/plain.html', page('<p>A plain page.</p>', '<script type="module" src="/palette/extra.js"></script>\n')]]),
    // The bundle asking for the address itself, and adding a share parameter to the link.
    '_home/a.js': `fetch(\`${EMBED_URL}\`);\n`,
    '_home/c.js': `const u=\`${PLAYLIST_URL}\`;export const s=u+"?${share}";\n`,
    // A page loading the config itself; an inline script making an iframe; policies that let any frame in.
    'bad/config.html': page('', '<script type="module" src="/spotify/config.mjs"></script>\n'),
    'bad/inline-iframe.html': page("<script>document.body.append(document.createElement('iframe'));</script>"),
    'bad/csp-any.html': page('<p>No player.</p>', csp('frame-src *')),
    'bad/csp-scheme.html': page('<p>No player.</p>', csp('frame-src https:')),
    'bad/csp-wildcard.html': page('<p>No player.</p>', csp('frame-src https://*.example.com')),
    // An address behind character references, a feed loading the player, and an SVG.
    'bad/entities.html': page('<iframe src="https://open&#46;spotify&#46;com/embed/playlist/x" title="x"></iframe>'),
    'blog/feed.xml': '<?xml version="1.0"?>\n<rss><channel><item><description>&lt;iframe src=&quot;https://open.spotify.com/embed/x&quot;&gt;&lt;/iframe&gt;</description></item></channel></rss>\n',
    'bad/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://i.scdn.co/image/x"/></svg>\n',
  }));
  const expect = [
    /^spotify\/widget\.js makes a request of its own/,
    /^spotify\/widget\.js must import the player's address from \.\/config\.mjs and nothing else \(found: .*import\(EMBED_URL\)/,
    /^spotify\/widget\.js may create only its iframe and buttons, not 'link'$/,
    /^spotify\/widget\.js sets one src, the config's EMBED_URL/,
    /^spotify\/widget\.js writes a Spotify share link's own parameter/,
    /^motion\/extra\.js imports spotify\/config\.mjs: only spotify\/widget\.js may/,
    /^palette\/extra\.js imports spotify\/config\.mjs: only spotify\/widget\.js may/,
    /^_home\/a\.js writes the Spotify player's address other than as the homepage content's embedUrl/,
    /^_home\/c\.js writes the Spotify player's address other than as the homepage content's playlistUrl/,
    /^_home\/c\.js writes a Spotify share link's own parameter/,
    /^bad\/config\.html loads spotify\/config\.mjs itself/,
    /^An inline script in bad\/inline-iframe\.html makes an iframe/,
    /^bad\/csp-any\.html has no Spotify player, so its Content-Security-Policy must not allow frames from Spotify \(frame-src \*\)$/,
    /^bad\/csp-scheme\.html has no Spotify player/,
    /^bad\/csp-wildcard\.html has no Spotify player/,
    /^A Spotify iframe in the built HTML of bad\/entities\.html/,
    /^Spotify is loaded \(an iframe, script, image or link\) in blog\/feed\.xml$/,
    /^Spotify is named in bad\/logo\.svg$/,
  ];
  for (const re of expect) assert.ok(messages.some(line => re.test(line)), `${re} in:\n${messages.join('\n')}`);
});
