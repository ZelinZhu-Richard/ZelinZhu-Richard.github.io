// The words on the homepage and the Contact page, as plain data.
// Zero-dependency: plain node can import this (stamp.mjs hashes its output), and
// modules/site-content.js serialises it into #build/site-content.mjs at build time,
// so the app bundle never imports PARTS or LINKS from outside workspace/home.
import { PARTS } from '../stones/parts.mjs';
import { LINKS, PUBLICATIONS } from '../../site/content.mjs';
// Richard's playlist: the site names it in this one file (workspace/spotify/README.md).
import { EMBED_URL, PLAYLIST_ID, PLAYLIST_URL } from '../spotify/config.mjs';

/**
 * Chapter text format (no HTML, no class names):
 * - `\n` is a line break.
 * - `*words*` is italic.
 * - `\n\n` splits blocks; when a chapter has several blocks, the first one is its heading.
 * Carried over, in order, from the 17 scenes of site/story.mjs.
 * @type {ReadonlyArray<string>}
 */
const CHAPTERS = [
  'A student of\n*what comes next.*',
  'High school senior.\nComputer science.\nEconomics.\n*Curiosity.*',
  'Good questions\nbecome *experiments.*',
  'building.',
  'Learn',
  'Build',
  'Repeat',
  'Making my family,\nmy community,\nand the *world*\na little better.',
  'Machine learning. AI evaluation.\nThings built in public.',
  'From an idea\nto something *real.*',
  'Wake up.\nShip. Learn. *Repeat.*',
  'What am I\n*working on?*',
  'Learning from images\n\nAt UNC PRIMES, I work on\ndeep learning for neuroscience\nimage processing.',
  'Building ZeroMind\n\nOne agent on every frontier model,\none memory of your whole life,\nbetter at it every week.',
  'Building in the open\n\nFrom Apex Analysis to EqualVoice,\nI turn questions into code,\nthen learn from the results.',
  'Bringing people together\n\nI lead teams and host events.\nOff the keyboard: skiing,\nsnow, and the northern lights.',
  'Explore the work.\n*Follow the curiosity.*',
];

/** Contact links in display order; only those present in LINKS are shown. */
const CONTACT_LINKS = [
  ['email', 'Email', value => `mailto:${value}`],
  ['x', 'X', value => value],
  ['github', 'GitHub', value => value],
  ['linkedin', 'LinkedIn', value => value],
];

/**
 * @typedef {{ title: string, description: string }} PageMeta
 * @typedef {{ id: string, text: string }} Chapter
 * @typedef {{ id: string, title: string, subtitle: string, href: string }} Stone
 * @typedef {{ id: string, label: string, href: string }} ContactLink
 * @typedef {{
 *   skip: string, scroll: string, menu: string, sound: string, open: string, close: string,
 *   contact: string, sections: string, siteMenu: string, loading: string, opening: string,
 *   staticPage: string, soundHint: string, music: string, musicHint: string, musicLinkHint: string,
 *   musicTitle: string, playerNote: string, loadPlayer: string, showTracks: string,
 *   openPlaylist: string, playerTitle: string, soundOffNotice: string, playerClosedNotice: string,
 * }} UiWords
 * @typedef {{ playlistId: string, embedUrl: string, playlistUrl: string }} SpotifyPlaylist
 * @typedef {{ id: string, title: string, href: string }} SolarMoon
 * @typedef {{ planet: string, creature: string, creatureZh: string, moons: SolarMoon[] }} SolarBody
 * @typedef {{
 *   label: string, hintEgg: string, hintHatched: string, hatching: string, hatched: string,
 *   enter: string, back: string, moons: string, noMoons: string, zoom: string, planet: string, creature: string,
 * }} SolarWords
 * @typedef {{ bodies: Record<string, SolarBody>, ui: SolarWords }} SolarContent
 * @typedef {{
 *   meta: { home: PageMeta, contact: PageMeta },
 *   hero: { name: string, line: string },
 *   chapters: Chapter[],
 *   stones: Stone[],
 *   contact: { lines: string[], links: ContactLink[] },
 *   spotify: SpotifyPlaylist,
 *   solar: SolarContent,
 *   ui: UiWords,
 * }} HomeContent
 */

/**
 * The solar system (§18): one planet per stone, in stone order, the constellation creature
 * that hatches from it, and its moons, which are the section's subpages. Moons are public
 * pages the site already lists (workspace/palette/index.mjs siteIndex(); tests/content.test.mjs
 * checks), never an unlisted page, and never read from the blog dynamically. Daily has none.
 * @type {ReadonlyArray<[string, string, string, string, ReadonlyArray<[string, string, string]>]>}
 */
const SOLAR_BODIES = [
  ['about', 'Earth', 'Kun-Peng', '鲲鹏', [
    ['cv', 'CV', LINKS.resume],
    ['skills', 'Skills', '/skills/'],
    ['stars', 'GitHub stars', '/github/stars/'],
    ['contact', 'Contact', '/contacts/'],
  ]],
  ['projects', 'Mars', 'Azure Dragon', '青龙', [
    ['nexus-tensor-alpha', 'Nexus Tensor Alpha', '/projects/#nexus-tensor-alpha'],
    ['equalvoice', 'EqualVoice', '/projects/#equalvoice'],
    ['apex-analysis', 'Apex Analysis', '/projects/#apex-analysis'],
  ]],
  ['research', 'Jupiter', 'Black Tortoise', '玄武', [
    // The newest poster (site/content.mjs PUBLICATIONS), off-site.
    ...PUBLICATIONS.slice(0, 1).map(p => /** @type {[string, string, string]} */ (['poster', 'Research poster', p.href])),
    ['research-stack', 'Research Stack', '/github/stars/research/'],
  ]],
  ['art', 'Neptune', 'Vermilion Bird', '朱雀', [
    ['neon-rain', 'Neon Rain', '/video/'],
    ['sunflower', 'Sunflower', '/video/sunflower/'],
    ['portrait', 'Living portrait', '/art/#portrait'],
    ['zoom', 'All the Way Down', '/art/zoom/'],
  ]],
  ['fun', 'Saturn', 'Nine-tailed Fox', '九尾狐', [
    ['paper-piano', 'Paper Piano', '/ppiano/'],
    ['gym', 'Gym', '/gym/'],
    ['domain-expansion', 'Domain Expansion', '/domainexp/'],
    ['flash', 'Flash', '/flash/'],
  ]],
  ['blog', 'Venus', 'Qilin', '麒麟', [
    ['rss', 'RSS feed', '/blog/feed.xml'],
  ]],
  ['daily', 'Mercury', 'White Tiger', '白虎', []],
];

/**
 * The solar system's words (StorySolar.vue). `{title}` in a template is the section's title.
 * The two announcements are read out, politely, as the hatch starts and ends.
 */
const SOLAR_UI = {
  label: 'The solar system: seven sections',
  hintEgg: 'Drag to turn the system · choose a planet',
  hintHatched: 'Drag to turn the system · choose a creature',
  hatching: 'The planets are hatching.',
  hatched: 'Seven creatures hatched. Choose one to explore.',
  enter: 'Enter {title}',
  back: 'Back to the system',
  moons: 'Moons',
  noMoons: 'No moons yet',
  zoom: 'Scroll to zoom · keep going out to return',
  planet: 'Planet',
  creature: 'Creature',
};

/** The small words of the interface: buttons, cues and accessible names. */
const UI = {
  skip: 'Skip to content',
  scroll: 'Scroll',
  menu: 'Menu',
  sound: 'Sound',
  open: 'Open',
  close: 'Close',
  contact: 'Contact',
  sections: 'Seven sections',
  siteMenu: 'Site menu',
  loading: 'Loading',
  opening: 'Opening',
  // The link to the painted one-column page at STATIC_PAGE_PATH (contract.mjs).
  staticPage: 'Switch to static page',
  // The Sound toggle's description (SoundToggle.vue): what "on" plays.
  soundHint: 'Ambient music and hover notes',
  // The music chip and its card (MusicChip.vue). The two hints follow "Music: " in the
  // chip's accessible name, as a button (JavaScript) and as the plain link (without it).
  // playerNote is the Fun card's note (workspace/spotify/card.mjs, SPOTIFY_NOTE; the tests
  // hold the two equal). playerTitle is the Spotify iframe's title.
  music: 'Music',
  musicHint: 'Richard\'s playlist on Spotify',
  musicLinkHint: 'open playlist in Spotify',
  musicTitle: 'Favourite songs',
  playerNote: 'The player is Spotify’s own. It loads from Spotify, under Spotify’s privacy policy, only when you ask for it.',
  loadPlayer: 'Load player',
  showTracks: 'Show tracks',
  openPlaylist: 'Open playlist in Spotify',
  playerTitle: 'Spotify playlist: Richard\'s favourite songs',
  // Read out (politely) when one sound source stops the other.
  soundOffNotice: 'Sound off',
  playerClosedNotice: 'Spotify player closed',
};

/**
 * Everything the two pages say. Returns a fresh, JSON-safe object on every call.
 * @returns {HomeContent}
 */
export function homeContent() {
  return {
    meta: {
      home: {
        title: 'Richard Zhu | Build. Learn. Repeat.',
        description: 'Richard Zhu: high school senior, computer science and economics. Machine learning research, ZeroMind, and projects built in public.',
      },
      contact: {
        title: 'Contact — Richard Zhu',
        description: 'Get in touch with Richard Zhu: email, X, GitHub and LinkedIn.',
      },
    },
    hero: { name: 'Richard Zhu', line: 'A student of what comes next.' },
    chapters: CHAPTERS.map((text, index) => ({ id: `c${String(index + 1).padStart(2, '0')}`, text })),
    stones: PARTS.map(({ id, title, subtitle, href }) => ({ id, title, subtitle, href })),
    contact: {
      lines: ['Have something in mind?', 'Let’s build it *together.*'],
      links: CONTACT_LINKS
        .filter(([id]) => typeof LINKS[id] === 'string' && LINKS[id])
        .map(([id, label, href]) => ({ id, label, href: href(LINKS[id]) })),
    },
    spotify: { playlistId: PLAYLIST_ID, embedUrl: EMBED_URL, playlistUrl: PLAYLIST_URL },
    solar: {
      bodies: Object.fromEntries(SOLAR_BODIES.map(([id, planet, creature, creatureZh, moons]) => [id, {
        planet,
        creature,
        creatureZh,
        moons: moons.map(([moon, title, href]) => ({ id: moon, title, href })),
      }])),
      ui: { ...SOLAR_UI },
    },
    ui: { ...UI },
  };
}
