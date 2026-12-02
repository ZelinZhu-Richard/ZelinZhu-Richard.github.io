// The music chip and its Spotify card, and the one Sound control for hover notes and music:
// the shared playlist constants, the source rules, the stylesheet's placement, and the
// released HTML. No browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeContent } from '../content.mjs';
import { EMBED_URL, PLAYLIST_ID, PLAYLIST_URL } from '../../spotify/config.mjs';
import { RELEASE_DIR, listFiles } from '../stamp.mjs';

const HOME = fileURLToPath(new URL('..', import.meta.url));
const read = (/** @type {string} */ file) => readFile(join(HOME, file), 'utf8');
const content = homeContent();
/** Script without comments; for .vue, only <script>. */
const code = (/** @type {string} */ text, /** @type {string} */ file) => (file.endsWith('.vue') ? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n') : text)
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const template = (/** @type {string} */ text) => text.match(/<template>([\s\S]*)<\/template>\s*$/)?.[1] || '';
const IFRAME_TITLE = 'Spotify playlist: Richard\'s favourite songs';
const IFRAME_ALLOW = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';

// ---- the shared constants ---------------------------------------------------------------

test('the playlist comes from workspace/spotify/config.mjs, unchanged', () => {
  assert.deepEqual(content.spotify, { playlistId: PLAYLIST_ID, embedUrl: EMBED_URL, playlistUrl: PLAYLIST_URL });
  assert.equal(PLAYLIST_ID, '1JtJtJEcDxBCHW5USescmf');
  assert.equal(EMBED_URL, `https://open.spotify.com/embed/playlist/${PLAYLIST_ID}?utm_source=generator&theme=0`);
  assert.equal(PLAYLIST_URL, `https://open.spotify.com/playlist/${PLAYLIST_ID}`);
  assert.deepEqual([...new URL(EMBED_URL).searchParams.keys()], ['utm_source', 'theme'], 'no share-link parameters');
  assert.equal(new URL(PLAYLIST_URL).search, '');
  assert.equal(content.ui.playerTitle, IFRAME_TITLE);
  assert.deepEqual(
    [content.ui.music, content.ui.musicTitle, content.ui.loadPlayer, content.ui.showTracks, content.ui.openPlaylist],
    ['Music', 'Favourite songs', 'Load player', 'Show tracks', 'Open playlist in Spotify'],
  );
});

test('content.mjs is the only home source that names Spotify; the app reads the addresses from content', async () => {
  const sources = (await listFiles(join(HOME, 'app'))).filter(f => /\.(?:m?js|vue|css)$/.test(f));
  for (const file of sources) assert.ok(!/spotify\.com/i.test(await read(`app/${file}`)), `app/${file} writes a Spotify address`);
  for (const file of ['nuxt.config.js', 'contract.mjs']) assert.ok(!/spotify/i.test(await read(file)), file);
  assert.match(await read('content.mjs'), /import \{ EMBED_URL, PLAYLIST_ID, PLAYLIST_URL \} from '\.\.\/spotify\/config\.mjs';/);
});

// ---- the chip and the card --------------------------------------------------------------

test('the chip is a plain link to the playlist that, once the app runs, is a button with no address', async () => {
  const source = await read('app/components/MusicChip.vue');
  const markup = template(source);
  const link = markup.match(/<a v-else ref="chip" class="music-chip"[^>]*>[\s\S]*?<\/a>/)?.[0] || '';
  assert.ok(link.includes(':href="spotify.playlistUrl"'), 'without JavaScript: a plain link');
  assert.ok(link.includes('>{{ ui.music }}<span class="visually-hidden">: {{ ui.musicLinkHint }}</span></a>'), 'named "Music: open playlist in Spotify"');
  // With JavaScript a button, so pressing it never points the browser at Spotify (no
  // preconnect on pointerdown): it has no address at all.
  const button = markup.match(/<button\s+v-if="enhanced"[\s\S]*?<\/button>/)?.[0] || '';
  assert.ok(button, 'a button once enhanced');
  assert.ok(markup.indexOf('<button\n    v-if="enhanced"') < markup.indexOf('<a v-else'), 'the button, else the link');
  for (const attr of ['type="button"', 'class="music-chip"', ':aria-expanded="spotifyCard.open ? \'true\' : \'false\'"', '@click="toggle"', ':class="{ \'is-playing\': spotifyCard.loaded }"']) assert.ok(button.includes(attr), attr);
  assert.doesNotMatch(button, /href|role=/);
  assert.ok(button.includes('>{{ ui.music }}<span class="visually-hidden">: {{ ui.musicHint }}</span></button>'), 'named "Music: Richard\'s playlist on Spotify", starting with its visible label');
  const script = code(source, 'x.vue');
  assert.match(script, /onMounted\(\(\) => \{\s*enhanced\.value = true;/);
  assert.equal(content.ui.musicHint, 'Richard\'s playlist on Spotify');
  assert.equal(content.ui.musicLinkHint, 'open playlist in Spotify');
});

test('the card: made only when asked; the iframe only after "Load player", with the agreed attributes', async () => {
  const source = await read('app/components/MusicChip.vue');
  const markup = template(source);
  const section = markup.match(/<section\b[^>]*>/)?.[0] || '';
  for (const attr of ['v-if="spotifyCard.open || spotifyCard.loaded"', 'v-show="spotifyCard.open"', ':id="CARD_ID"', 'ref="card"', 'class="music-card"', 'role="dialog"', 'aria-modal="false"', ':aria-labelledby="TITLE_ID"', 'tabindex="-1"']) assert.ok(section.includes(attr), attr);
  // Its title is a paragraph: the card sits in the header, before each page's h1.
  assert.match(markup, /<p :id="TITLE_ID" class="music-card-title">\{\{ ui\.musicTitle \}\}<\/p>/);
  assert.doesNotMatch(markup, /<h[1-6]\b/);
  // Before the press: the note that it is Spotify's own player, which describes the button.
  assert.match(markup, /<template v-if="!spotifyCard\.loaded">\s*<p :id="NOTE_ID" class="music-card-note">\{\{ ui\.playerNote \}\}<\/p>\s*<button ref="loadButton" type="button" class="music-load" :aria-describedby="NOTE_ID" @click="load">/);
  const iframe = markup.match(/<iframe\b[\s\S]*?\/>/)?.[0] || '';
  assert.ok(iframe, 'one iframe');
  assert.equal((markup.match(/<iframe\b/g) || []).length, 1);
  assert.ok(markup.indexOf('<template v-if="!spotifyCard.loaded">') < markup.indexOf('<template v-else>') && markup.indexOf('<template v-else>') < markup.indexOf('<iframe'), 'the iframe is in the v-else of "Load player"');
  for (const attr of [':src="spotify.embedUrl"', ':title="ui.playerTitle"', 'width="100%"', 'loading="lazy"', `allow="${IFRAME_ALLOW}"`, 'referrerpolicy="strict-origin-when-cross-origin"', ':height="spotifyCard.tracks ? HEIGHT.tracks : HEIGHT.compact"']) {
    assert.ok(iframe.includes(attr), `iframe ${attr}`);
  }
  assert.doesNotMatch(iframe, /frameborder|style=|sandbox/);
  assert.match(code(source, 'x.vue'), /const HEIGHT = Object\.freeze\(\{ compact: 152, tracks: 352 \}\);/);
  assert.match(markup, /class="music-tracks" :aria-pressed="spotifyCard\.tracks \? 'true' : 'false'"/);
  assert.match(markup, /<a class="music-card-link" :href="spotify\.playlistUrl">\{\{ ui\.openPlaylist \}\}<\/a>/);
  // The close button sits outside the scrolling body, so it never scrolls away.
  assert.ok(markup.indexOf('</div>\n    <button type="button" class="music-card-close"') > 0, 'close follows the body');
  assert.match(markup, /class="music-card-close" :aria-label="ui\.close" @click="close\(true\)"/);
  // One polite line, always in the page, for when one sound source stops the other.
  assert.match(markup, /<p class="visually-hidden" aria-live="polite">\{\{ spotifyCard\.notice \}\}<\/p>/);
  const css = (await read('app/assets/css/home.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const frame = css.match(/\.music-frame \{([^}]*)\}/)?.[1] || '';
  assert.match(frame, /border:\s*0;/, 'no border');
  assert.match(frame, /color-scheme:\s*light;/, 'light, so the frame stays transparent at its corners');
});

test('the card: hiding keeps the player, Close removes it; focus stays on this page; Escape hides it', async () => {
  const script = code(await read('app/components/MusicChip.vue'), 'x.vue');
  assert.match(script, /async function open\(\) \{[\s\S]*?soundOff\(\);[\s\S]*?spotifyCard\.open = true;\s*await nextTick\(\);\s*if \(spotifyCard\.loaded\) card\.value\?\.focus\([^)]*\);\s*else loadButton\.value\?\.focus/);
  assert.match(script, /function hide\(restoreFocus\) \{\s*if \(!spotifyCard\.open\) return;\s*spotifyCard\.open = false;\s*if \(restoreFocus\) chip\.value\?\.focus/, 'hide: the player stays');
  assert.doesNotMatch(script.match(/function hide\([\s\S]*?\n\}/)?.[0] || '', /loaded/);
  assert.match(script, /function close\(restoreFocus\) \{[\s\S]*?spotifyCard\.open = false;\s*spotifyCard\.loaded = false;[\s\S]*?if \(shown && restoreFocus\) chip\.value\?\.focus/);
  // After "Load player", focus goes to the card, not into Spotify's frame, where Escape would not reach the page.
  assert.match(script, /async function load\(\) \{\s*soundOff\(\);\s*spotifyCard\.loaded = true;\s*await nextTick\(\);\s*card\.value\?\.focus/);
  assert.doesNotMatch(script, /frame\.value/);
  assert.match(script, /function toggle\(\) \{\s*if \(spotifyCard\.open\) hide\(true\);\s*else open\(\);/);
  assert.match(script, /if \(event\.key !== 'Escape' \|\| !spotifyCard\.open \|\| event\.defaultPrevented\) return;\s*event\.preventDefault\(\);\s*hide\(focusIsOurs\(\)\);/, 'Escape hides, unless the menu or the stone panel took it');
  assert.match(script, /window\.addEventListener\('keydown', onKeydown\)/);
  assert.match(script, /function soundOff\(\) \{[\s\S]*?api\.setSound\(false\);\s*announce\(ui\.soundOffNotice\);/, 'turning sound off is read out');
  assert.ok(!/focus-trap|inert|aria-modal="true"/.test(await read('app/components/MusicChip.vue')), 'not modal');
  // Phones: the page makes room for the shown card.
  assert.match(script, /const PHONE = '\(max-width: 40rem\)';/);
  assert.match(script, /root\.style\.setProperty\(ROOM, `\$\{room\}px`\)/);
  assert.match(script, /onBeforeUnmount\(\(\) => \{[\s\S]*?document\.documentElement\.style\.removeProperty\(ROOM\);/);
  // A stone's panel hides the card, and the loading count steps aside while it shows.
  assert.match(code(await read('app/components/StoryStones.vue'), 'x.vue'), /panel\.value = stone;\s*spotifyCard\.open = false;/);
  assert.match(await read('app/components/ScenePreloader.client.vue'), /<span v-show="!spotifyCard\.open" class="preloader-label">/);
  assert.equal(content.ui.playerNote, 'The player is Spotify’s own. It loads from Spotify, under Spotify’s privacy policy, only when you ask for it.');
});

test('one Sound control: on means hover notes and music, it says so, and a press while the player is loaded unloads it', async () => {
  const source = await read('app/components/SoundToggle.vue');
  const script = code(source, 'x.vue');
  assert.match(script, /if \(next\) \{\s*unlockAudio\(\);\s*if \(spotifyCard\.loaded\) announce\(ui\.playerClosedNotice\);\s*spotifyCard\.loaded = false;\s*\}/, 'unlocked inside the click; the Spotify player goes, and that is read out');
  assert.match(script, /function apply\(value\) \{\s*on\.value = value;\s*storeSound\(value\);\s*setMusic\(value\);\s*\}/, 'the music follows the sound');
  assert.ok(!/readStoredSound|armUnlock/.test(script), 'a new page never turns sound on from storage');
  assert.match(script, /onBeforeUnmount\(\(\) => \{[\s\S]*?disposeMusic\(\);/);
  // Its description: what "on" plays.
  assert.match(template(source), /:aria-describedby="HINT_ID"[\s\S]*?<\/button>\s*<span :id="HINT_ID" class="visually-hidden">\{\{ ui\.soundHint \}\}<\/span>/);
  assert.equal(content.ui.soundHint, 'Ambient music and hover notes');
  const sound = code(await read('app/composables/useSound.js'), 'x.js');
  assert.match(sound, /export function setMusic\(on\) \{\s*musicWanted = on;\s*if \(!on\) \{\s*music\?\.stop\(\);/);
  assert.match(sound, /const ctx = context;\s*musicModule \|\|= import\('\.\.\/music\/ambient\.js'\);/, 'its code loads on the first "on"');
  assert.match(sound, /if \(!musicWanted\) return;\s*music \|\|= createMusic\(\{ context: ctx \}\);\s*music\.play\(\);/, 'and plays on the context made inside the click, unless sound went off meanwhile');
  assert.ok(!/from '\.\.\/music\//.test(sound), 'never in the first load');
  // iOS: inside the press, the 'playback' audio session, so the ringer switch does not silence it (feature-detected).
  assert.match(sound, /const session = g\.navigator\?\.audioSession;\s*if \(session && 'type' in session && session\.type !== 'playback'\) session\.type = 'playback';/);
  // There is still exactly one sound button on the pages.
  const all = await Promise.all((await listFiles(join(HOME, 'app/components'))).map(f => read(`app/components/${f}`)));
  assert.equal(all.filter(text => /class="sound-toggle"/.test(template(text))).length, 1);
  assert.ok(!all.some(text => /aria-label="[^"]*(?:music|mute)[^"]*"/i.test(template(text))), 'no second sound or mute button');
});

test('the audio session is asked for inside the press, and only where the browser has it', async () => {
  const { unlockAudio } = await import('../app/composables/useSound.js');
  const g = /** @type {any} */ (globalThis);
  const saved = { navigator: Object.getOwnPropertyDescriptor(g, 'navigator'), AudioContext: g.AudioContext };
  const made = [];
  g.AudioContext = class { constructor() { this.state = 'running'; this.sampleRate = 48000; this.destination = {}; made.push(this); } resume() { return Promise.resolve(); } createBuffer() { return {}; } createBufferSource() { return { connect() {}, start() {} }; } };
  try {
    const session = { type: 'auto' };
    Object.defineProperty(g, 'navigator', { value: { audioSession: session }, configurable: true });
    assert.ok(unlockAudio());
    assert.equal(session.type, 'playback');
    Object.defineProperty(g, 'navigator', { value: {}, configurable: true });
    assert.ok(unlockAudio(), 'no audioSession: nothing to set, sound still unlocks');
    assert.equal(made.length, 1, 'one context');
  } finally {
    if (saved.navigator) Object.defineProperty(g, 'navigator', saved.navigator);
    else delete g.navigator;
    g.AudioContext = saved.AudioContext;
  }
});

test('the chip is rendered once, by the header, just before the static-page link', async () => {
  const header = template(await read('app/components/HomeHeader.vue'));
  assert.match(header, /<\/div>\s*<MusicChip \/>\s*<StaticSwitch \/>\s*<\/header>/);
  const users = [];
  for (const file of await listFiles(join(HOME, 'app'))) if (file.endsWith('.vue') && template(await read(`app/${file}`)).includes('<MusicChip')) users.push(file);
  assert.deepEqual(users, ['components/HomeHeader.vue']);
});

test('the stone labels keep clear of the chip and the open card', async () => {
  const source = code(await read('app/components/StoryStones.vue'), 'x.vue');
  assert.match(source, /const AVOID = '\.static-switch, \.music-chip, \.music-card';/);
  assert.match(source, /document\.querySelectorAll\(AVOID\)/);
  assert.match(source, /watch\(\(\) => \[spotifyCard\.open, spotifyCard\.loaded, spotifyCard\.tracks\]/, 'and are placed again when the card changes');
});

// ---- placement ----------------------------------------------------------------------------

test('the stylesheet puts the chip on the static link\'s line, on the left, and never hides it', async () => {
  const css = (await read('app/assets/css/home.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim(), body: m[2] }));
  const own = rules.find(rule => rule.selector === '.music-chip')?.body || '';
  assert.match(own, /position:\s*absolute;/);
  assert.match(own, /top:\s*100%;/, 'just under the header, on the static link\'s line');
  assert.match(own, /left:\s*var\(--gx\);/, 'aligned with the name');
  assert.match(own, /min-height:\s*var\(--switch-h\);/, '44px tall');
  for (const { selector, body } of rules.filter(rule => /music-chip/.test(rule.selector))) {
    assert.doesNotMatch(body, /display:\s*none|visibility:\s*hidden|opacity:\s*0(?:[;\s]|$)/, `"${selector}" hides the chip`);
    assert.doesNotMatch(selector, /data-home-(?:js|webgl)|is-staged/, `"${selector}" depends on JavaScript or WebGL`);
  }
  const card = rules.find(rule => rule.selector === '.music-card')?.body || '';
  assert.match(card, /top:\s*calc\(100% \+ var\(--switch-h\)\);/, 'wide screens: under the chip');
  assert.match(card, /width:\s*20rem;/, 'about 320px');
  assert.match(card, /max-height:\s*calc\(100svh - var\(--header-h\) - var\(--switch-h\) - 1rem\);/, 'never taller than the room under the header');
  assert.match(card, /display:\s*flex;/);
  assert.doesNotMatch(card, /overflow/, 'the card itself does not scroll, so its close button stays put');
  const body = rules.find(rule => rule.selector === '.music-card-body')?.body || '';
  assert.match(body, /overflow-y:\s*auto;/, 'its body scrolls');
  assert.match(body, /min-height:\s*0;/);
  // Every control in the card, the chip, Sound and Menu are at least 44px tall.
  for (const selector of ['.music-load', '.music-tracks', '.music-card-link', '.sound-toggle', '.menu-toggle']) {
    assert.match(rules.find(rule => rule.selector === selector)?.body || '', /min-height:\s*2\.75rem;/, selector);
  }
  assert.match(rules.find(rule => rule.selector === '.music-card-close')?.body || '', /height:\s*2\.75rem;/);
  const phone = css.match(/@media \(max-width: 40rem\) \{([\s\S]*?)\n\}/)?.[1] || '';
  const phoneCard = phone.match(/\.music-card \{([^}]*)\}/)?.[1] || '';
  assert.match(phoneCard, /position:\s*fixed;/);
  assert.match(phoneCard, /bottom:\s*max\(0\.75rem, env\(safe-area-inset-bottom\)\);/, 'phones: anchored to the bottom');
  assert.match(phoneCard, /left:\s*0\.75rem;\s*right:\s*0\.75rem;/, 'full width less a margin');
  assert.match(phoneCard, /max-height:\s*calc\(100svh - var\(--header-h\) - var\(--switch-h\) - 1\.5rem\);/, 'never up into the header or the chip\'s line');
  // While it shows, the page makes room for it: the end of a plain page scrolls clear, and focus is kept above it.
  assert.match(phone, /html \{ scroll-padding-bottom: var\(--music-card-room, 0px\); \}/);
  assert.match(phone, /\.page-contact,\s*\.story:not\(\.is-staged\) \{ padding-bottom: var\(--music-card-room, 0px\); \}/);
  // Short windows: only the compact player, so the track list never takes over the card's scrolling.
  const short = css.match(/@media \(max-height: 34rem\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(short, /\.music-tracks \{ display: none; \}/);
  assert.match(short, /\.music-frame \{ height: 152px; \}/);
  // A narrow window or a large default font: the static-page link wraps rather than run into the chip.
  const narrow = css.match(/@media \(max-width: 20rem\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(narrow, /\.static-switch \{[^}]*white-space:\s*normal;/);
});

test('at 320, 390, 1024 and 1440 px the chip and the static link share their line without touching', () => {
  // The small mono voice: 11px, letter-spacing 0.22em, advance at most 0.62em (SF Mono, Menlo).
  const advance = 11 * (0.62 + 0.22);
  const pad = 12;
  const gx = (/** @type {number} */ width) => Math.min(120, Math.max(20, 0.074 * width));
  for (const width of [320, 390, 1024, 1440]) {
    const chipRight = gx(width) + content.ui.music.length * advance + pad;
    const staticLeft = width - gx(width) - content.ui.staticPage.length * advance - pad;
    assert.ok(staticLeft - chipRight > 0, `${width}px: ${(staticLeft - chipRight).toFixed(1)}px between them`);
    if (width >= 390) assert.ok(staticLeft - chipRight > 48, `${width}px: ${(staticLeft - chipRight).toFixed(1)}px between them`);
    // The open card, under the chip from 641px up, ends well left of the header's Sound control.
    if (width > 640) {
      const cardRight = gx(width) - pad + 320;
      const soundLeft = width - gx(width) - 'Menu'.length * advance - 24 - ('Sound'.length * advance + 10 + 10);
      assert.ok(cardRight < soundLeft, `${width}px: the card reaches ${cardRight.toFixed(0)}px, Sound starts at ${soundLeft.toFixed(0)}px`);
    }
  }
});

// ---- the release -------------------------------------------------------------------------

for (const file of ['index.html', 'contacts/index.html']) {
  test(`${file}: the chip once, a plain link in the prerendered header; no iframe; Spotify named only in its href`, async () => {
    const html = await readFile(join(RELEASE_DIR, file), 'utf8');
    assert.equal(html.split('class="music-chip"').length - 1, 1, 'one chip');
    const chip = html.match(/<a class="music-chip" href="([^"]+)"[^>]*>([^<]*)<span class="visually-hidden">([^<]*)<\/span><\/a>/);
    assert.ok(chip, 'the chip is an <a>');
    assert.equal(chip[1], PLAYLIST_URL);
    assert.equal(chip[2], 'Music');
    assert.equal(chip[3], ': open playlist in Spotify', 'its name says where it goes');
    assert.doesNotMatch(chip[0], /\s(?:role|aria-expanded|hidden|target|style)=/, 'without JavaScript it is an ordinary link');
    const header = html.match(/<header class="masthead">[\s\S]*?<\/header>/)?.[0] || '';
    assert.ok(header.includes(chip[0]), 'in the prerendered header');
    assert.ok(header.indexOf(chip[0]) < header.indexOf('class="static-switch"'), 'just before the static-page link');
    assert.doesNotMatch(html, /<iframe\b/i);
    assert.doesNotMatch(html, /class="music-card"/, 'the card is not in the prerendered page');
    assert.equal((html.match(/spotify\.com/gi) || []).length, 1, 'one Spotify address: the chip\'s href');
    assert.equal((html.match(/spotify/gi) || []).length, 2, 'and the word, in its name');
    assert.match(html, /<p class="visually-hidden" aria-live="polite"><\/p>/, 'the polite line, empty');
    assert.equal((html.match(/scdn\.co|spotifycdn/gi) || []).length, 0);
  });
}

test('the bundle carries both addresses whole, and nothing else of Spotify\'s', async () => {
  const files = (await listFiles(RELEASE_DIR)).filter(f => /^_home\/.+\.js$/.test(f));
  const texts = await Promise.all(files.map(f => readFile(join(RELEASE_DIR, f), 'utf8')));
  const all = texts.join('\n');
  // Whole strings, in whichever quotes the minifier chose.
  const whole = (/** @type {string} */ url) => new RegExp(`(["'\`])${url.replace(/[.?&/]/g, '\\$&')}\\1`).test(all);
  assert.ok(whole(EMBED_URL), 'the embed address');
  assert.ok(whole(PLAYLIST_URL), 'the playlist address');
  const addresses = new Set(all.match(/https?:\/\/[\w.-]*spotify[\w.-]*[^"'`\s)]*/gi) || []);
  assert.deepEqual([...addresses].sort(), [EMBED_URL, PLAYLIST_URL].sort());
  assert.doesNotMatch(all, /[?&](?:si|pt)=/);
  for (const text of texts) assert.doesNotMatch(text, /open\.spotify\.com\/embed\/iframe-api/, 'no Spotify script');
});
