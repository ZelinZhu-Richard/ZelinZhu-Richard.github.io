// The project demo videos (/demos/): one chapter per project, each with its own player. The project READMEs link here,
// to /demos/#<id>, so an id must not change without changing the README that points at it.
import { escape, two, link, opening, chapter, readout, SCENES } from '../../site/instrument.mjs';
import { pageScale } from '../../site/ornament.mjs';

export const DEMOS_PATH = '/demos/';
export const DEMOS_TITLE = 'Demos';
export const DEMOS_DESCRIPTION = 'Short demo videos of five projects by Richard Zhu: EqualVoice, Nexus Tensor Alpha, Outreach Desk, Hollow Dawn and Music Tuner.';

const GITHUB = 'https://github.com/ZelinZhu-Richard';
// size: the MP4's own, for the download link. note: what a visitor should know before cloning the repository.
export const DEMOS = Object.freeze([
  {
    id: 'equalvoice', name: 'EqualVoice', length: '0:58', size: '10.4 MB', kind: 'Speech-recognition benchmark',
    lead: 'Speech recognition makes more mistakes on some accents than on others. EqualVoice measures the gap.',
    text: 'The film starts with a phone call to a bank that goes wrong, then shows the scorecard and the transcripts, word by word, with real Whisper output.',
    note: 'The web scorecard in the film is on the claude/a-c6a75f branch, not on main yet.',
    alt: 'EqualVoice demo: a misheard call to a bank, then the scorecard and transcript explorer',
    repo: `${GITHUB}/SCAI-duke-2026`,
  },
  {
    id: 'nexus-tensor-alpha', name: 'Nexus Tensor Alpha', length: '0:40', size: '8.5 MB', kind: 'Quant research system',
    lead: 'A research system for stock ideas where every number has a source and nothing moves on without a review.',
    text: 'The film follows a signal through the pipeline to the eligibility gate, which blocks what has not been validated or reviewed. The market data is synthetic and the trades are simulated.',
    note: 'The research console in the film is on the feat/eligibility-gate-and-console branch, not on main yet.',
    alt: 'Nexus Tensor Alpha demo: the research console, the eligibility gate and simulated trades',
    repo: `${GITHUB}/Nexus-Tensor-Alpha`,
  },
  {
    id: 'outreach-desk', name: 'Outreach Desk', length: '0:45', size: '12.2 MB', kind: 'Email agent',
    lead: 'An agent that reads someone’s work before it writes to them, and quotes a source for every claim.',
    text: 'The film shows the dashboard: a draft with each claim tied to its quote, and one held back because a number had no source. The people and addresses in it are made up.',
    note: 'The dashboard in the film is on the dashboard branch, not on main yet.',
    alt: 'Outreach Desk demo: email drafts with each claim highlighted beside its source',
    repo: `${GITHUB}/Distributed-Research-Email-Agent`,
  },
  {
    id: 'hollow-dawn', name: 'Hollow Dawn', length: '0:47', size: '14.1 MB', kind: 'Browser game',
    lead: 'A zombie survival game in three.js. Scavenge by day, hold until dawn.',
    text: 'The trailer shows the building, the weapons and the boss that comes each night. The game’s models and sounds are all generated in code.',
    note: '',
    alt: 'Hollow Dawn trailer: building by day, fighting zombies and a boss at night',
    repo: `${GITHUB}/hollow-dawn`,
  },
  {
    id: 'music-tuner', name: 'Music Tuner', length: '0:50', size: '12.0 MB', kind: 'Chrome extension',
    lead: 'A Chrome extension that changes the key, speed and sound of a YouTube video while it plays.',
    text: 'The film takes one song through nightcore, lo-fi and karaoke, then shows the drums, pads, loops and panel styles.',
    note: 'Song: “I Really Want to Stay at Your House” by Rosa Walton. Footage: Cyberpunk: Edgerunners (Netflix). Both belong to their owners. Not affiliated with YouTube or Netflix.',
    alt: 'Music Tuner demo: one song played at different keys, speeds and styles',
    repo: `${GITHUB}/yt-music-tuner`,
  },
]);

const player = d => `<div class="film-frame" data-reveal="rise">
<figure class="film-player">
<video controls playsinline preload="none" data-poster="/demos/assets/${d.id}-poster.webp" width="1920" height="1080" aria-label="${escape(d.alt)}">
<source src="/demos/assets/${d.id}.mp4" type="video/mp4">
Your browser does not support embedded video. <a href="/demos/assets/${d.id}.mp4">Download the ${escape(d.name)} demo</a> to watch it.
</video>
<figcaption><span>${escape(d.kind)}</span><span>With sound · ${d.length}</span></figcaption>
</figure>
</div>`;

const body = d => `<p data-reveal="lines">${escape(d.text)}</p>${d.note ? `\n<p data-reveal="lines">${escape(d.note)}</p>` : ''}
<p class="chapter-more" data-reveal="rise">${link(d.repo, 'Code on GitHub', `${d.name} code on GitHub`)}<a href="/demos/assets/${d.id}.mp4" download="${d.id}.mp4" aria-label="Download the ${escape(d.name)} demo, MP4, ${d.size}">Download MP4 · ${d.size}</a></p>`;

export function demosPage() {
  const entries = DEMOS.map((d, i) => ({ id: d.id, dial: two(i + 1), name: d.name, value: d.kind, note: d.length }));
  return `${pageScale(entries.map(e => ({ id: e.id, n: e.dial, name: e.name })))}
${opening({ id: 'demos-title', eyebrow: '<a href="/projects/">Projects</a> · Video · 2026', title: 'Demos', lede: 'Five projects, each in under a minute.', art: SCENES.projects })}
${readout(entries, { variant: 1 })}
${DEMOS.map((d, i) => chapter(entries[i].dial, d.id, escape(d.name), body(d), { lead: d.lead, after: player(d) })).join('\n')}
<aside class="related" data-reveal="rise">
<p>More</p>${link('/projects/', 'Projects')}${link('/work/', 'All work')}${link('/video/', 'Neon Rain')}</aside>`;
}
