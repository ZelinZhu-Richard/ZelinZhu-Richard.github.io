// /colophon/ body: how the site is made, what it borrows, and the index of everything on it.
// site/pages.mjs wraps it in the site frame. Every claim below should stay checkable in the repo (README.md).
// On the instrument look's markup (site/DESIGN.md "Markup contract"): an opening beside the page's illustration,
// then seven chapters, each with its giant numeral and pinned heading. site/instrument.mjs writes the shared markup
// (a leaf module: site/pages.mjs imports this one, so this one imports that, never site/pages.mjs).
import { siteIndex } from '../palette/index.mjs';
import { pageScale } from '../../site/ornament.mjs';
import { chapter, escape, heroScene, opening, two, word } from '../../site/instrument.mjs';

// The opening's illustration (the asset contract in workspace/scenes).
export const COLOPHON_HERO = heroScene('colophon');
const REPO = 'https://github.com/ZelinZhu-Richard/ZelinZhu-Richard.github.io';

export const COLOPHON_DESCRIPTION = 'How Richard Zhu’s site is made: static pages from a build with no npm dependencies, a homepage made with Nuxt and Three.js, what it borrows, and a list of everything on it.';

// The four figures. The page ships placeholders; build.mjs counts the built site and fills them in.
const FIGURES = [
  ['pages', 'pages'],
  ['files', 'files'],
  ['size', 'MiB, mostly MediaPipe and OpenCV for the camera toys'],
  ['deps', 'npm dependencies in the site build'],
];

// One row per typeface. face picks the specimen's class in style.css; a row without a specimen is a note only (Flash's
// card face is not shown: showing it would download it here). links: optional [href, label] pairs.
const FACES = [
  { label: 'Headings', face: 'display', specimen: 'Build. Learn. Repeat.', note: 'The system sans, semibold: SF Pro on a Mac, Segoe UI on Windows, Roboto on Android. Nothing is downloaded.' },
  { label: 'Reading text', face: 'body', specimen: 'I will stand in the snow at 3am to see the northern lights.', note: 'The same system sans, at 18px. Size and weight carry the hierarchy, not a second typeface.' },
  { label: 'Labels and numbers', face: 'mono', specimen: '01 About · Nov 2026–now · 02 / 07', note: 'The system monospace: SF Mono, Menlo or Consolas.' },
  { label: 'The name on the homepage', face: 'name', specimen: 'Richard Zhu', note: 'The homepage’s own serif, in italic: Iowan Old Style where the system has it, then Charter or Georgia. Nothing is downloaded.' },
  { label: 'The other pages', note: 'Every page in the index below is on this look, the GitHub stars lists, the camera toys and Flash included, apart from the homepage, the Contact page, the static page, and the zooming picture and Dark Horses on Art and Thirty-Second Fox on Fun, which keep to plain styles of their own. None of them downloads a font for its own text. The one font any of them downloads is for the cards Flash makes: Instrument Serif, an open-source face it carries with it.' },
];

// The instrument look's night values from public/portfolio.css (its html[data-look="instrument"] block). The test
// compares them with that file, so they cannot drift. Each has one job (site/DESIGN.md "Tokens").
export const SWATCHES = [
  ['--paper', '#0e0d1f'],
  ['--card', '#14132c'],
  ['--line', '#29264a'],
  ['--muted', '#b6b2c8'],
  ['--ink', '#ece9e1'],
  ['--accent', '#39f0a6'],
];

// What is not mine. THIRD_PARTY.md and the vendor folders hold the details these sentences summarise.
// /colophon/licenses.txt (copied by build.mjs) carries the license texts of the libraries in the homepage's bundle.
const CREDITS = [
  {
    name: 'The homepage',
    text: 'The homepage and the Contact page are my own Nuxt and Vue project: a Three.js scene that moves as you scroll, with GSAP driving the scroll. The scene, the models, the choreography, the sounds and the ambient music are mine. Scripts generate the models; the room is built and baked in Blender from code. The sounds and the music are synthesized in your browser, so there are no audio files. Nuxt, Vue and Three.js are open-source libraries bundled into it. So is GSAP, which is free to use under its own license but is not open source.',
    links: [['/colophon/licenses.txt', 'Library licenses'], [`${REPO}/blob/main/THIRD_PARTY.md`, 'Provenance notes']],
  },
  {
    name: 'Two effects',
    text: 'Two small effects on the section pages are Canvas UI components by David Haz, vendored as plain JavaScript: Ripple, a ring of light from where a control is pressed, and Glass, a clear lens over the Research page’s publication plate. They draw on a transparent canvas over the page and never change its HTML. Their license lets them ship as part of a website, not on their own.',
    links: [['https://canvasui.dev/', 'Canvas UI']],
  },
  {
    name: 'The sharks',
    text: 'The ASCII sharks that swam behind the older pages are stackedlol/ascii-sharks, vendored and adapted: a pause button, a lower rendering cost and no grid lines. The pages on the night look have the night sky instead, and the sharks’ files, which still ship with the site, are switched off there. The static page, the zooming picture, Dark Horses and Thirty-Second Fox do not load them at all.',
    links: [['https://github.com/stackedlol/ascii-sharks', 'ascii-sharks']],
  },
  {
    name: 'The zooming picture',
    text: 'The eight scenes of Richard, All the Way Down, the picture on Art that zooms in for ever, were generated with an image model from my own design and references. Joining them into one loop, the zoom through each door and the hidden polar bears are code I wrote for this site.',
    links: [['/art/zoom/', 'Richard, All the Way Down']],
  },
  {
    name: 'The ink horses',
    text: 'Dark Horses, the ink landscape on Art that also opens the homepage, has no borrowed pictures in it. Python scripts paint the mountains, the horses and the calligraphy stroke by stroke, and a small WebGL program puts them together in your browser. The saying is a popular Chinese one, not mine.',
    links: [['/art/heima/', 'Dark Horses']],
  },
  {
    name: 'The star fox',
    text: 'Thirty-Second Fox on Fun, and the galaxy it draws on Art, are code written for this site: the fox, the learner and the small language model, which was trained on sentences generated for the game. The one borrowed part is the hand tracking, Google’s MediaPipe.',
    links: [['/fox/', 'Thirty-Second Fox'], ['/art/#fox-mind', 'What the Fox Learned']],
  },
  {
    name: 'The ten Claudes',
    text: 'The pixel scenes at the end of Art are fan art of the small Claude character by Anthropic, who did not make or endorse them. They are drawn and animated in code written for this site.',
    links: [['/art/#claudes', 'Ten Claudes']],
  },
  {
    name: 'Hand and pose tracking',
    text: 'The camera toys use Google’s MediaPipe, and Paper Piano also uses OpenCV.js. Both run in your browser; no video is uploaded.',
  },
  {
    name: 'Sync',
    text: 'Daily is connected to a Supabase project. The page reads a public copy of my game from it, and a vendored copy of supabase-js handles my sign-in.',
  },
  {
    name: 'The playlist',
    text: 'The Favourite songs player on Fun, and the one behind the homepage’s Music chip, is Spotify’s own embedded player. It loads from Spotify only when you press Load player. No Spotify code is in the repository: the site makes the frame, and what is inside it is Spotify’s.',
  },
];

const LIMITS = [
  ['Analytics', 'No analytics and no tracking scripts. GitHub Pages, which serves the site, logs IP addresses for security. Spotify’s player, once you load it, is Spotify’s page, under Spotify’s privacy policy.'],
  ['Cookies', 'The site sets no cookies. Some pages keep settings or progress in your browser’s local storage. Spotify’s player, once you load it, may set its own.'],
  ['JavaScript', 'The pages you read are static HTML and work without JavaScript, the homepage and Contact included. The 3D scene and its sound and music need it, and so do the camera toys, Flash, Daily, the zoom of the zooming picture, the ink film, the star fox and the Spotify player. Without it the zooming picture shows its eight scenes one under the other, the ink film shows its finished painting, the fox and its galaxy show as pictures, and a plain link opens the playlist on Spotify.'],
];

// Same marks as the rest of the site: ↗ leaves it and opens a new tab (also said in words), → stays.
const leaves = href => href.startsWith('https:');
const newTab = href => leaves(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
const away = '<span aria-hidden="true">↗</span><span class="visually-hidden"> (opens in a new tab)</span>';
const textLink = ([href, label]) => `<a href="${escape(href)}"${newTab(href)}>${escape(label)} ${leaves(href) ? away : '<span aria-hidden="true">→</span>'}</a>`;
const more = (links = []) => links.map(link => `\n<p class="colophon-more">${textLink(link)}</p>`).join('');

// The page's chapters in order: [id, title]. The dial and the giant numeral are the chapter's place ("01" to "07"):
// the Colophon is not one of the seven sections, so its chapters are read plainly.
const CHAPTERS = [
  ['numbers', 'Numbers'],
  ['build', 'Build'],
  ['type', 'Type'],
  ['colour', 'Colour'],
  ['borrowed', 'Borrowed'],
  ['limits', 'What it does not do'],
  ['everything', 'Everything here'],
];
const section = (id, body, lead = '') => {
  const at = CHAPTERS.findIndex(([key]) => key === id);
  if (at < 0) throw new Error(`Colophon: no chapter called ${id}`);
  return chapter(two(at + 1), id, escape(CHAPTERS[at][1]), body, { lead });
};

const figure = ([key, label]) => `<div><dt>${escape(label)}</dt><dd><span data-stat="${escape(key)}">–</span></dd></div>`;

const faceRow = f => `<div><dt>${escape(f.label)}</dt><dd>${f.specimen ? `
<p class="colophon-specimen colophon-specimen--${escape(f.face)}">${escape(f.specimen)}</p>` : ''}
<p class="colophon-note">${escape(f.note)}</p>${more(f.links)}
</dd></div>`;

const swatch = ([token, hex]) => `<li><span class="colophon-chip" style="background:var(${escape(token)})" aria-hidden="true"></span><code>${escape(token)}</code> ${escape(hex)}</li>`;

const creditRow = c => `<div><dt>${escape(c.name)}</dt><dd>
<p>${escape(c.text)}</p>${more(c.links)}
</dd></div>`;

const limitRow = ([label, text]) => `<div><dt>${escape(label)}</dt><dd><p>${escape(text)}</p></dd></div>`;

// One row of the index. The hint sits inside the link, so the whole row is the target.
// The space before the hint keeps the two apart where the grid is not there to do it (reader views, copied text).
function indexRow(item) {
  const out = Boolean(item.external) || leaves(item.href);
  const current = item.href === '/colophon/' ? ' aria-current="page"' : '';
  const label = item.label ? `<span class="colophon-label">${escape(item.label)}</span> ` : '';
  const hint = item.hint ? ` <span class="colophon-hint">${escape(item.hint)}</span>` : '';
  return `<li><a href="${escape(item.href)}"${out ? ' target="_blank" rel="noopener noreferrer"' : ''}${current}><span class="colophon-title">${label}${escape(item.title)}${out ? ` ${away}` : ''}</span>${hint}</a></li>`;
}

// Numbered ids, not ones made from the group's name: a name can never collide with another id on the page.
// role="list": Safari stops announcing a list once its bullets are styled away, and with it the label.
const groupBlock = (g, i) => `<div class="colophon-group">
<h3 id="everything-${i + 1}">${escape(g.group)}</h3>
<ul role="list" aria-labelledby="everything-${i + 1}">${g.items.map(indexRow).join('')}</ul>
</div>`;

/** The page body, for frame() in site/pages.mjs. index: the groups to list; the site's own index unless a test passes one. */
export function colophonPage({ index = siteIndex() } = {}) {
  const items = index.reduce((n, g) => n + g.items.length, 0);
  return `${pageScale(CHAPTERS.map(([id, name], i) => ({ id, n: two(i + 1), name })))}
${opening({
    id: 'colophon-title',
    eyebrow: 'How this site is made',
    title: 'Colophon',
    lede: 'A static site. Its build has no npm dependencies and no framework of its own. One Node script builds it, a test suite checks it, and GitHub Pages serves it. Only the homepage uses a framework: it is a Nuxt app that I build ahead of time and commit.',
    art: COLOPHON_HERO,
  })}
${section('numbers', `<dl class="colophon-numbers" data-reveal="items">
${FIGURES.map(figure).join('\n')}
</dl>`, 'Counted from the built files on every build.')}
${section('build', `<p data-reveal="rise">A build script renders the pages from a few data files and copies each feature from its own folder. The homepage and Contact page are the exception: I build them with Nuxt on my own machine and commit the output, and the site build checks that it still matches its sources before copying it. Then a checker walks the output and fails the build on a broken link, a missing anchor, a JavaScript syntax error or anything that looks like a leaked key.</p>
<p data-reveal="rise">The large picture beside the title on most pages with the night look, and the view from the window in their footers, are objects from the homepage’s room, rendered in Blender ahead of time by scripts in the repository and committed as images. Their models, materials and lighting are made in code; nothing in them is downloaded.</p>
<p data-reveal="rise">A push to main runs the tests, builds the site and deploys it. Nothing is fetched at build time. Of my pages in <a href="#everything">the list below</a>, only Daily calls an outside server by itself: it asks Supabase for my game. The Spotify player on Fun and on the homepage loads from Spotify only when you press Load player.</p>
<p class="chapter-more" data-reveal="rise">${textLink([REPO, 'Source on GitHub'])}</p>`, 'Every page ships as plain HTML, CSS and JavaScript.')}
${section('type', `<dl class="colophon-rows" data-reveal="items">
${FACES.map(faceRow).join('\n')}
</dl>`, 'One plain voice: the system sans for headings and reading text, the system mono for labels and numbers.')}
${section('colour', `<p data-reveal="rise">The pages on the night look sit under a live night sky, a port of the homepage’s own sky shader; without WebGL 2 they keep a still one drawn in CSS. There is one accent, aurora green, and it has one job: it marks what can be pressed and where you are.</p>
<ul class="colophon-swatches" data-reveal="items">
${SWATCHES.map(swatch).join('\n')}
</ul>`, 'Night is the default, so the pages read as a continuation of the homepage.')}
${section('borrowed', `<dl class="colophon-rows colophon-credits" data-reveal="items">
${CREDITS.map(creditRow).join('\n')}
</dl>`)}
${section('limits', `<dl class="colophon-rows" data-reveal="items">
${LIMITS.map(limitRow).join('\n')}
</dl>`)}
${section('everything', `<div class="colophon-index">
${index.map(groupBlock).join('\n')}
</div>`, items ? `${word(items)} links, in ${word(index.length).toLowerCase()} groups.` : '')}`;
}

const PLACEHOLDER = /(<span data-stat="([^"]*)">)[^<]*(<\/span>)/g;

/** Writes each figure into its <span data-stat="KEY">. Throws when a figure and a placeholder do not pair up. */
export function fillStats(html, stats) {
  const filled = new Set();
  const out = html.replace(PLACEHOLDER, (_, open, key, close) => {
    if (!Object.hasOwn(stats, key) || stats[key] == null) throw new Error(`Colophon: no value for the "${key}" figure`);
    filled.add(key);
    return `${open}${escape(stats[key])}${close}`;
  });
  for (const key of Object.keys(stats)) if (!filled.has(key)) throw new Error(`Colophon: no placeholder for the "${key}" figure`);
  return out;
}
