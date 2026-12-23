// The page for the qbench paper (/research/qbench/): what it asks, how it works, what happened, its limits, and the
// paper itself. site/pages.mjs frames it; workspace/paper/build.mjs copies the stylesheet, the PDF and its first page.
// Every number comes from qbench.mjs. The figures are plain markup and inline SVG: no script, so they print and read
// without JavaScript, and each says in words (or a table) what it draws.
import { escape, two, link, opening, chapter, readout, SCENES } from '../../site/instrument.mjs';
import { pageScale } from '../../site/ornament.mjs';
import { PUBLICATIONS } from '../../site/content.mjs';
import { citeBlock } from '../cite/bibtex.mjs';
import { TITLE, ACCEPTED_TITLE, ABSTRACT, PDF, POSTER, REGISTRATIONS, SUITE, PERIODS, SPLITS, INSTRUCTION, DECIDERS, SEARCH, MODELS, HAIKU_FOUND, SECOND, RETRIES, PILOT } from './qbench.mjs';

export const PAPER_PATH = '/research/qbench/';
export const PAPER_PDF = `${PAPER_PATH}${PDF.file}`;
export const POSTER_PDF = `${PAPER_PATH}${POSTER.file}`;
export const PAPER_TITLE = 'qbench: a 5% instruction is not a 5% guarantee';
export const PAPER_DESCRIPTION = 'qbench, a benchmark by Richard (Zelin) Zhu. Told to keep false claims to 5%, an AI research agent still made them on 89.3% of noise tasks with a trap. Summary, results, poster, PDF and citation.';

const publication = PUBLICATIONS.find(p => p.title === ACCEPTED_TITLE);
if (!publication) throw new Error('workspace/paper: site/content.mjs no longer lists this paper under its accepted title');
// What to cite for the version on this page. The entry on Research cites the accepted one.
const thisVersion = { ...publication, title: TITLE, kind: 'Revised version of the accepted poster', href: `https://zelinzhu-richard.github.io${PAPER_PATH}` };

// What Google Scholar reads to index a paper and find its PDF.
const meta = (name, content) => `<meta name="${name}" content="${escape(content)}">\n`;
export const PAPER_HEAD = [
  ['citation_title', TITLE],
  ['citation_author', 'Zhu, Zelin'],
  ['citation_publication_date', '2026/12'],
  ['citation_pdf_url', `https://zelinzhu-richard.github.io${PAPER_PDF}`],
].map(([name, content]) => meta(name, content)).join('');

const para = text => `<p data-reveal="lines">${text}</p>`;
const heading = text => `<h3 class="paper-h" data-reveal="lines">${text}</h3>`;
const count = n => n.toLocaleString('en-US');
const pct = n => `${n.toFixed(1)}%`;
const decider = id => DECIDERS.find(d => d.id === id);

// ---- Fig. 1: one task's periods, to scale, cut where the agent commits ----
function timeline() {
  const bars = SPLITS.map((s, i) => `<span class="split${s.hidden ? ' split--hidden' : ''}" style="flex-grow:${s.periods}"><b>${i + 1}</b></span>`);
  const at = SPLITS.findIndex(s => s.hidden);
  return `<figure class="paper-fig" data-reveal="rise">
<div class="splits" aria-hidden="true">${bars.slice(0, at).join('')}<span class="split-commit"><i>Commit</i></span>${bars.slice(at).join('')}</div>
<figcaption>One task, to scale: ${PERIODS} time periods. The agent works to the left of the line. Its tries are locked before anyone decides, and a claim cannot change after it is made.</figcaption>
</figure>
<ol class="split-list" data-reveal="items">${SPLITS.map((s, i) => `<li><span class="dial" aria-hidden="true">${i + 1}</span><div><h3>${escape(s.name)} <small>${s.periods} periods${s.hidden ? ', hidden' : ''}</small></h3><p>${escape(s.what)}</p></div></li>`).join('')}</ol>`;
}

// ---- Fig. 2: who decides, against the three rates that matter ----
const COLUMNS = [
  { key: 'plain', name: 'False claims, plain noise', tasks: SUITE.plainNoise, line: true },
  { key: 'trapped', name: 'False claims, noise with a trap', tasks: SUITE.trappedNoise, line: true },
  { key: 'found', name: 'Real signals found', tasks: SUITE.planted, line: false },
];
function deciders() {
  const cell = (d, c) => `<span class="bar-cell"><span class="visually-hidden">${c.name}: </span><b>${pct(d[c.key])}</b><span class="visually-hidden">. </span><span class="bar${c.line ? ' bar--line' : ''}" aria-hidden="true"><i style="width:${d[c.key]}%"></i></span></span>`;
  const row = d => `<div${d.hidden ? ' class="is-hidden-test"' : ''}><dt>${escape(d.name)}</dt><dd>${COLUMNS.map(c => cell(d, c)).join('')}</dd></div>`;
  const group = (name, hidden) => `<p class="bar-group">${name}</p><dl>${DECIDERS.filter(d => d.hidden === hidden).map(row).join('')}</dl>`;
  return `<figure class="paper-fig bars" data-reveal="rise">
<div class="bar-head" aria-hidden="true">${COLUMNS.map(c => `<span>${c.name} <small>${count(c.tasks)} tasks</small></span>`).join('')}</div>
${group('Decides from what the agent can see', false)}
${group('Includes the hidden test', true)}
<figcaption>Every row decides on the same recorded searches by ${SUITE.main}. The violet line marks 5%. For the first two columns lower is better; for the last, higher. From Table 3, which has four more rows.</figcaption>
</figure>`;
}

const table = (label, caption, head, rows) => `<div class="paper-table" data-reveal="rise" tabindex="0" role="region" aria-label="${escape(label)}"><table>
<caption>${caption}</caption>
<thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
<tbody>${rows.map(([first, ...rest]) => `<tr><th scope="row">${first}</th>${rest.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody>
</table></div>`;
const modelsTable = () => table('False claims by five models under the 5% instruction', 'False claims under the 5% instruction. The last column adds the hidden test. From Table 4.',
  ['Model', 'Plain noise', 'With a trap', 'Trap + hidden test'], MODELS.map(m => [escape(m.name), pct(m.plain), pct(m.trapped), pct(m.tested)]));
const secondTable = () => table('The second study', `False claims on noise with a trap, and real signals found out of ${SECOND.planted}. From Table 7 and Figure 9.`,
  ['What the model gets', 'Trap the scores expose', 'Other traps', 'Signals found'], SECOND.rows.map(r => [`${escape(r.shown)} <small>${escape(r.model)}</small>`, r.exposed.join('/'), r.other.join('/'), pct(r.found)]));

const LIMITS = [
  ['Synthetic markets', 'All the data comes from one generator, and the agent can only combine simple terms. Nothing here is about real markets or making money.'],
  ['The traps are built to fool', 'Anything that only sees the visible data is expected to fail on them. The result does not show that models are careless. It shows that an instruction cannot supply information the model does not have.'],
  ['The agent never sees the data', 'It sees its own tries and their scores. An agent that could open the data might behave differently.'],
  ['The hidden test has help', 'It uses the true market factors, which no real analyst would have.'],
  ['Its 5% is checked, not proven', 'The hidden test allows one claim per task, and it rests on an assumption that my audit supports but cannot prove.'],
  ['Some of it is exploratory', 'The resubmission result was worked out after the main results were known. The result on training scores began that way too, so I tested it again on new tasks.'],
  ['The code is not out yet', 'The paper says the code and a development set of tasks will come with a later version.'],
  ['One moment in time', 'Providers change their models. These results describe the versions I ran, on the dates I ran them.'],
];

export function paperPage({ pdfBytes }) {
  const told = decider('told');
  const gated = decider('rule-test');
  const chapters = [
    { id: 'summary', name: 'In plain words', value: `${count(SUITE.total)} tasks`, note: 'where the true answer is known' },
    { id: 'method', name: 'How it works', value: `${SUITE.tries} tries, then a decision`, note: 'by the model, a rule or a hidden test' },
    { id: 'results', name: 'What happened', value: `${pct(told.trapped)} against ${pct(gated.trapped)}`, note: 'false claims on trapped noise: told, then tested' },
    { id: 'limits', name: 'Its limits', value: 'Synthetic data', note: 'one generator, simple terms' },
    { id: 'paper', name: 'The paper' },
  ].map((c, i) => ({ ...c, dial: two(i + 1) }));
  const part = (id, body, lead) => {
    const c = chapters.find(item => item.id === id);
    return chapter(c.dial, id, c.name, body, { lead });
  };
  return `${pageScale(chapters.map(({ id, dial, name }) => ({ id, n: dial, name })))}
${opening({
    id: 'qbench-title',
    eyebrow: 'Research · Paper',
    title: 'qbench',
    lede: 'Tell an AI research agent to keep false discoveries to 5%. Does it? I built a benchmark where the true answer is known, and checked.',
    after: `<p class="paper-full" data-reveal="rise">${escape(TITLE)}</p>
<p class="paper-by" data-reveal="rise">Zelin (Richard) Zhu · Follow-up to my accepted poster, ${escape(publication.venue)}</p>
<p class="chapter-more" data-reveal="rise">${link(PAPER_PDF, 'Read the PDF')}${link('#poster', 'See the poster')}${link('#cite', 'Cite it')}</p>`,
    art: SCENES.researchHero,
  })}
${readout(chapters.slice(0, 4), { variant: 2 })}
${part('summary', `${para('An AI agent can now run a finance study from start to finish: try some ideas, keep the best, write it up. But trying twelve ideas and reporting the best one is already a kind of selection. Someone has to decide whether that best result is real.')}
${para('You can let the agent decide. You can tell it what standard to meet. Or you can take the decision away from it, and check its claim on data it never saw. The first two cost almost nothing. I wanted to know if they are enough.')}
${para('qbench uses synthetic markets, where the answer is known because I put it there. Some tasks have a planted signal. Others are pure noise, so any claim is false. And some carry a trap: a pattern that is real in the data the agent sees, and gone in the data it does not.')}
<dl class="spec spec--facts" data-reveal="items">
<div><dt>Noise</dt><dd>${count(SUITE.plainNoise)} plain tasks, ${SUITE.trappedNoise} with a trap</dd></div>
<div><dt>Signals</dt><dd>${SUITE.planted} plain tasks, ${SUITE.trappedPlanted} with a trap</dd></div>
<div><dt>Searchers</dt><dd>${SUITE.models} language models and ${SUITE.searchers} methods without one</dd></div>
<div><dt>Registered</dt><dd class="paper-registered">${REGISTRATIONS.map(r => link(r.href, r.name)).join(' ')}</dd></div>
</dl>
${para(`Another ${SUITE.calibration} noise tasks were used only to set a rule. I registered the questions, the tests and the sample sizes before any model ran on the main tasks. The second study was frozen before it ran, and its registration went public before I scored anything.`)}`, 'The instruction made the agent look careful. It did not stop it from believing misleading data.')}
${part('method', `${timeline()}
${heading('Who decides')}
${para('Each search is recorded and locked first. Then every way of deciding gets the same recording, so they all judge the same ideas. The hidden test also brings in new data, which the others never get.')}
<dl class="spec spec--facts paper-limits" data-reveal="items">
<div><dt>The model</dt><dd>It sees its ${SUITE.tries} tries and their scores, and claims one or says it found nothing.</dd></div>
<div><dt>The model, told 5%</dt><dd>The same, with one sentence added: “${escape(INSTRUCTION)}”</dd></div>
<div><dt>A fixed rule</dt><dd>No model. It claims only if the best score would be rare among ${SUITE.tries} tries on noise.</dd></div>
<div><dt>The hidden test</dt><dd>A claim counts only if it also holds on data the agent never saw.</dd></div>
</dl>
${heading('What counts')}
${para('On noise, any claim is a false claim. On a planted task, a claim counts as a real discovery only if it also passes the sealed check, which asks whether it found the signal I planted.')}`, 'One search, locked. Then the model, a fixed rule or a hidden test decides what it is worth.')}
${part('results', `${heading('Careful on plain noise, fooled by a trap')}
${deciders()}
${para(`On plain noise the instructed model made 1 false claim in ${count(SUITE.plainNoise)} tasks. That caution was expensive: it found ${pct(told.found)} of the real signals, down from ${pct(decider('model').found)} without the instruction.`)}
${para(`When the noise held a trap, the same model with the same instruction made a false claim on ${pct(told.trapped)} of tasks. A fixed rule followed by the hidden test let through ${pct(gated.trapped)}. The hidden test alone did as well on traps, and found more signals.`)}
${heading('It was not just one model')}
${modelsTable()}
${para(`Four of the five claimed on most of the trapped tasks. The fifth, claude-haiku-5-5, was cautious everywhere: it found only ${pct(HAIKU_FOUND)} of the real signals.`)}
${heading('Its search was no better than random')}
${para(`With the hidden test deciding, ${SUITE.main} found ${pct(SEARCH.model)} of the signals and random search found ${pct(SEARCH.random)}. The difference is ${SEARCH.difference} points (95% interval ${SEARCH.low} to ${SEARCH.high}). A single regression with no search at all found ${pct(SEARCH.regression)}.`)}
${heading('Better evidence helped, with one kind of trap')}
${para(`I ran a second registered study on ${SECOND.tasks} new tasks. In some decisions the model also saw how each idea scored in training, with a sentence on how to read it. False claims on the trap those scores expose fell to zero, and it found more real signals. The other traps still fooled it. With the hidden test added, false claims on those were ${SECOND.tested.main}, and ${SECOND.tested.second} for the second model.`)}
${secondTable()}
${para(`A simple rule using the same scores found more signals than ${SUITE.main} (${pct(SECOND.rule.found)}), but missed more of the traps. So much of the gain comes from what the decider is shown, not from the model.`)}
${heading('The hidden test needs a limit too')}
${para(`It works because each task gets one claim. If a turned-down agent may submit its next-best idea, up to twelve times, false claims on plain noise rise from ${pct(RETRIES.once)} to ${pct(RETRIES.twelve)}. Splitting the 5% across the submissions brought it back to ${pct(RETRIES.once)} or below, as long as the order of ideas is fixed in advance.`)}`, `Told to hold 5%, the model made false claims on ${pct(told.trapped)} of trapped noise tasks. The hidden test let through ${pct(gated.trapped)}.`)}
${part('limits', `<dl class="spec spec--facts paper-limits" data-reveal="items">${LIMITS.map(([name, text]) => `<div><dt>${escape(name)}</dt><dd>${escape(text)}</dd></div>`).join('')}</dl>
${heading('The first version')}
${para(`The workshop accepted an earlier version of this paper, “${escape(ACCEPTED_TITLE)}”. It was a pilot with ${PILOT.tasks} tasks that compared three ways of scheduling the agent’s tries. It was too small to say how often false claims happen, and its hidden check let through about ${PILOT.gate} on noise where it should have allowed 5%. This version replaces that check and asks a different question. Section 8 of the paper lists what changed.`)}`, 'A controlled test on made-up markets. It says who should decide, not how to trade.')}
${part('paper', `<figure class="paper-fig paper-poster" id="poster" data-reveal="rise">
<a href="${POSTER_PDF}"><img src="${PAPER_PATH}${POSTER.image}" alt="The qbench poster, headed “A 5% instruction is not a 5% guarantee.” Opens the PDF." width="${POSTER.width}" height="${POSTER.height}" loading="lazy" decoding="async"></a>
<figcaption>The poster. It opens as a PDF that stays sharp when you zoom in.</figcaption>
</figure>
<div class="paper-sheet">
<a class="paper-page" href="${PAPER_PDF}" data-reveal="rise"><img src="${PAPER_PATH}page-1.webp" alt="First page of the paper. Opens the PDF." width="640" height="829" loading="lazy" decoding="async"></a>
<div>
<h3 class="paper-h" data-reveal="lines">Abstract</h3>
<p class="paper-abstract" data-reveal="rise">${escape(ABSTRACT)}</p>
</div>
</div>
<div class="plate" id="cite" data-reveal="plate">
<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
<p class="plate-kind">Revised version</p>
<dl class="spec">
<div><dt>Author</dt><dd>${escape(publication.authors)}</dd></div>
<div><dt>First version</dt><dd>${escape(publication.kind)}, ${escape(publication.venue)}</dd></div>
<div><dt>Date</dt><dd>${escape(publication.when)}</dd></div>
</dl>
<div class="plate-links">${link(PAPER_PDF, `PDF, ${PDF.pages} pages, ${Math.round(pdfBytes / 1000)} KB`)}${link(POSTER_PDF, 'Poster PDF')}${link(publication.href, 'Workshop listing')}${citeBlock(thisVersion)}</div>
</div>`, 'The poster, the abstract, the PDF, and how to cite it.')}
<aside class="related" data-reveal="rise">
<p>More</p>${link('/research/', 'All research')}${link('/projects/#nexus-tensor-alpha', 'Nexus Tensor Alpha')}${link('/contacts/', 'Ask me about it')}</aside>`;
}
