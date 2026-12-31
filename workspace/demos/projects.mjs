// One page per demo project, at /projects/<id>/: short addresses meant for a resume, so an id must not change.
// Every figure here is stated in the project's own repository; when a repository changes, change the page with it.
import { escape, two, link, opening, chapter, readout, artifact, SCENES } from '../../site/instrument.mjs';
import { pageScale } from '../../site/ornament.mjs';
import { DEMOS, player, download } from './page.mjs';

export const projectPath = id => `/projects/${id}/`;

// lede: what it is, in one sentence. facts: Year, Role, Stack, Status. more: links beside the source.
// chapters: two after the overview, each { id, title, value (the readout's line), lead, text: [], artifact }.
export const PROJECT_PAGES = Object.freeze({
  equalvoice: {
    hero: 'projects',
    lede: 'A benchmark that measures how much worse speech-to-text gets on some accents, and how sure we can be.',
    overview: 'A finalist at the Duke SCAI Hackathon, from the only all-high-school team in the final.',
    text: 'Phone menus rely on speech recognition. When it mishears an accent, the caller can end up in the wrong place. EqualVoice runs OpenAI’s Whisper over Mozilla Common Voice clips, grouped by accent, and compares the error rates.',
    facts: ['2026', 'Team captain and lead developer, team of four', 'Python 3.12, Whisper', 'Hackathon finalist'],
    more: [['https://devpost.com/software/equalvoice-jf1y79', 'Devpost write-up']],
    chapters: [
      { id: 'how', title: 'How it works', value: 'Audio to error rates',
        lead: 'Recordings go in, and error rates with confidence intervals come out.',
        text: ['Each transcript is compared, character by character, with what the speaker said. A keyword classifier then guesses what the caller wanted, so a mishearing can be followed to a misrouted call.', 'The charts, the results file and the web scorecard all use one statistics module, so their numbers match.'],
        artifact: { label: 'Pipeline', code: 'audio → Whisper → transcript\n  → error rate per accent group\n  → intent classifier → routing' } },
      { id: 'results', title: 'Results', value: '100 clips, 5 accents',
        lead: 'Indian English had the highest error rate: 18.8%, against 7.9% for US English.',
        text: ['Those come from 20 clips per accent and Whisper’s smallest model, and the two intervals overlap slightly. It is a signal to investigate, not proof.', 'Only 6 of the 100 clips have a labeled intent, so the data cannot yet say whether an accent changes where a call is sent.'],
        artifact: { label: 'Character error rate, 95% interval', code: 'US (reference)   7.9%   5.2–11.2%\nCanada           7.0%   3.6–11.1%\nAfrica           9.1%   5.2–13.8%\nEngland         10.6%   5.4–16.1%\nIndia           18.8%  11.0–28.1%' } },
    ],
  },
  'nexus-tensor-alpha': {
    hero: 'projects',
    lede: 'A research pipeline for stock ideas that records where each input came from and stops for human review.',
    overview: 'It takes a stock idea from source documents to a simulated trade, and keeps a record of every step.',
    text: 'Company documents become evidence, then a hypothesis and the case against it, a signal, a portfolio proposal and a paper trade. The documents and prices are samples and synthetic data. It has never traded real money, and it does not claim to beat the market.',
    facts: ['2025–2026', 'Solo: design and code', 'Python, FastAPI, Pydantic', 'Paper trading only'],
    more: [],
    chapters: [
      { id: 'how', title: 'How it works', value: 'Evidence to paper trade',
        lead: 'Each step writes a typed record that points back to the records it was made from.',
        text: ['Records also carry the time their information became available, so a past decision can be checked against what was known then.', 'A read-only web console shows the pipeline, the review queue and the reasons behind each decision.'],
        artifact: { label: 'Pipeline', code: 'ingest → normalize → extract evidence\n→ hypothesis + critique → signals\n→ arbitration → portfolio proposal\n→ risk review → paper-trade candidate\n→ monitoring → audit trail' } },
      { id: 'gate', title: 'Eligibility gate', value: 'No decision, no trade',
        lead: 'A signal cannot enter a portfolio without a decision on file that says it may.',
        text: ['The gate checks each signal against a versioned policy: approved in review, validated, in date, and traceable to its evidence. If the decision is missing, the answer is no. A named reviewer can waive some of the checks, with a written reason.', 'Nothing in the repository validates signals yet, so for now the gate stops every signal that a reviewer has not waived through.'] },
    ],
  },
  'outreach-desk': {
    hero: 'projects',
    lede: 'An agent that reads someone’s work before it writes to them, and quotes a source for every claim.',
    overview: 'It finds people worth writing to, works out what to ask each one, and leaves a checked draft in Gmail.',
    text: 'You describe what you have done and what you are looking for. The agent reads each person’s page, picks the request that suits them, and writes a short email. A dashboard shows each draft with its claims beside the quotes that back them.',
    facts: ['2026', 'Solo: design and code', 'Python, PostgreSQL, Claude API', 'Open source, runs on your own computer'],
    more: [],
    chapters: [
      { id: 'how', title: 'How it works', value: 'Every claim is quoted',
        lead: 'A draft has to pass two checks: one done by code, one by a second model call.',
        text: ['Every claim must quote the person’s page or your profile. Code checks that the quotes are real and that every number and link is accounted for. Then a second Claude call, which has not seen the writer’s reasoning, fact-checks the email.', 'A draft that still fails after three tries is held for you.'],
        artifact: { label: 'Pipeline', code: 'scan → research → assess\n→ compose (write, check, rewrite)\n→ deliver (Gmail draft, or send)' } },
      { id: 'safeguards', title: 'Safeguards', value: 'Drafts by default',
        lead: 'An email cannot be taken back, so the uncertain cases stop and ask.',
        text: ['It writes drafts unless you choose to send. If the connection drops during a send, it asks before trying again, because the email may already have gone out. Someone you drop stays dropped, even if the agent was reading their page at the time.', 'The default limits are 10 emails a day, and 2 people at one organization every 30 days. It does not track replies or send follow-ups.'] },
    ],
  },
  'hollow-dawn': {
    hero: 'projects',
    lede: 'A zombie survival game for the browser, with every model and sound generated in code.',
    overview: 'Scavenge the island by day. At night, hold out until dawn.',
    text: 'You search for weapons and supplies, build defenses, and face a larger wave each night. A boss, the Hollow King, comes with every one. There are no downloaded models, textures or sound files.',
    facts: ['2026', 'Solo: design and code', 'JavaScript, three.js', 'Playable from source'],
    more: [],
    chapters: [
      { id: 'how', title: 'How it works', value: 'three.js, no build step',
        lead: 'About 14,600 lines of JavaScript on one library, three.js.',
        text: ['Each system has its own module: the world, the player, weapons, zombies, loot, building, perks, sound and the display. The numbers that set the difficulty live in one file.', 'There is no build step. A static web server is enough to run it.'],
        artifact: { label: 'Run it', code: 'git clone https://github.com/ZelinZhu-Richard/hollow-dawn\ncd hollow-dawn\npython3 -m http.server 5173 --directory workspace\n# then open port 5173 in your browser' } },
      { id: 'inside', title: 'What is in it', value: 'Four zombies and a boss',
        lead: 'Walkers, runners, brutes and spitters, and they climb after you.',
        text: ['You can build traps, lamps, campfires, turrets and barricades. Kills earn a choice of one perk from three, and the boss can drop a flamethrower or a rocket launcher.', 'It plays in first or third person, with sliding, double jumps and a ground slam.'] },
    ],
  },
  'music-tuner': {
    hero: 'headphones',
    lede: 'A Chrome extension that changes the key, speed and sound of a YouTube video while it plays.',
    overview: 'Transpose a song, slow it down, turn down the vocals, or put drums under it.',
    text: 'It works on YouTube and YouTube Music. The sound is processed in your browser, and nothing is uploaded.',
    facts: ['2026', 'Solo: design and code', 'JavaScript, Web Audio, Chrome extension', 'Version 0.3.1, installed from source'],
    more: [],
    chapters: [
      { id: 'how', title: 'How it works', value: 'Two pitch shifters',
        lead: 'Small and large changes of key use different methods, because each one sounds better at its own job.',
        text: ['Up to about a semitone, it resamples the sound and hides a splice about once a second, which keeps chords and drums clean. Beyond that, it uses a phase vocoder.', 'The drums follow the song’s own beat, so they stay in time when you pause, skip, loop or change the speed.'],
        artifact: { label: 'Signal path', code: 'video → vocal remover → pitch shifter\n→ EQ, filter, echo, reverb\n→ + drums and pads\n→ limiter → speakers' } },
      { id: 'tested', title: 'Tests and limits', value: '59 tests',
        lead: 'The tests use sounds whose right answer is known: pitch, tempo and what is left after vocal removal.',
        text: ['There are 59, including tempo detection from 90 to 180 BPM.', 'Vocal removal compares the left and right channels, so it cannot help with mono recordings, and backing vocals at the sides still come through.'] },
    ],
  },
});

const LABELS = ['Year', 'Role', 'Stack', 'Status'];
const paragraphs = text => text.map(t => `<p data-reveal="lines">${escape(t)}</p>`).join('\n');

function projectPage(demo) {
  const page = PROJECT_PAGES[demo.id];
  const chapters = [{ id: 'overview', title: 'Overview', value: demo.kind, note: `Demo · ${demo.length}` }, ...page.chapters];
  const entries = chapters.map((c, i) => ({ id: c.id, dial: two(i + 1), name: c.title, value: c.value, note: c.note }));
  const overview = `<p data-reveal="lines">${escape(page.text)}</p>
<dl class="spec spec--facts" data-reveal="items">
${page.facts.map((fact, i) => `<div><dt>${LABELS[i]}</dt><dd>${escape(fact)}</dd></div>`).join('\n')}
</dl>
<p class="chapter-more" data-reveal="rise">${link(demo.repo, 'Code on GitHub')}${page.more.map(([href, label]) => link(href, label)).join('')}${download(demo)}</p>${demo.note ? `\n<p data-reveal="lines">${escape(demo.note)}</p>` : ''}`;
  return `${pageScale(entries.map(e => ({ id: e.id, n: e.dial, name: e.name })))}
${opening({ id: 'project-title', eyebrow: `<a href="/projects/">Projects</a> · ${escape(demo.kind)}`, title: escape(demo.name), lede: escape(page.lede), art: SCENES[page.hero], modifier: 'opening--compact' })}
${readout(entries, { variant: 1 })}
${chapter('01', 'overview', 'Overview', overview, { lead: page.overview, after: player(demo) })}
${page.chapters.map((c, i) => chapter(two(i + 2), c.id, escape(c.title), `${paragraphs(c.text)}${c.artifact ? `\n${artifact(c.artifact)}` : ''}`, { lead: c.lead })).join('\n')}
<aside class="related" data-reveal="rise">
<p>More</p>${link('/demos/', 'All demos')}${link('/projects/', 'Projects')}${link('/contacts/', 'Contact')}</aside>`;
}

/** [{ id, path, file, title, description, body }], in the order of the Demos page. */
export const projectPages = () => DEMOS.map(d => ({ id: d.id, path: projectPath(d.id), file: `projects/${d.id}/index.html`, title: d.name, description: PROJECT_PAGES[d.id].lede, body: projectPage(d) }));
