// The paper page (/research/qbench/): its numbers agree with each other the way the paper's tables do, and the page
// says what the paper says, caveats included.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PUBLICATIONS } from '../../../site/content.mjs';
import { pages } from '../../../site/pages.mjs';
import { PAPER_PATH, PAPER_PDF, POSTER_PDF } from '../page.mjs';
import { pdfBytes } from '../build.mjs';
import { TITLE, ACCEPTED_TITLE, ABSTRACT, POSTER, REGISTRATIONS, SUITE, PERIODS, SPLITS, DECIDERS, MODELS, SECOND } from '../qbench.mjs';

const html = () => pages().get('research/qbench/index.html');
const main = () => { const page = html(); return page.slice(page.indexOf('<main'), page.indexOf('</main>')); };
const text = fragment => fragment.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// A printed rate must be some whole number of tasks out of n.
const whole = (rate, n) => (Math.round(rate / 100 * n) / n * 100).toFixed(1) === rate.toFixed(1);

test('the suite and the periods add up', () => {
  assert.equal(SUITE.plainNoise + SUITE.trappedNoise + SUITE.planted + SUITE.trappedPlanted, SUITE.scored);
  assert.equal(SUITE.scored + SUITE.calibration, SUITE.total);
  assert.equal(MODELS.length, SUITE.models);
  assert.equal(SPLITS.reduce((n, s) => n + s.periods, 0) + SPLITS.length - 1, PERIODS, 'one period is left out between each pair');
});

test('every printed rate is a whole number of tasks', () => {
  for (const d of DECIDERS) {
    assert.ok(whole(d.plain, SUITE.plainNoise) && whole(d.trapped, SUITE.trappedNoise) && whole(d.found, SUITE.planted), d.id);
  }
  for (const r of SECOND.rows) assert.ok(whole(r.found, SECOND.planted), r.shown);
});

test('the main model’s row in Table 4 is the instructed row of Table 3', () => {
  const told = DECIDERS.find(d => d.id === 'told');
  const row = MODELS.find(m => m.name === SUITE.main);
  assert.deepEqual([row.plain, row.trapped], [told.plain, told.trapped]);
});

test('the page carries the whole abstract, the real PDFs and this version’s citation', async () => {
  const page = html();
  assert.ok(text(page).includes(text(ABSTRACT)));
  // Text pulled from a two-column PDF can bring the introduction along: the abstract's first and last words, and its length.
  assert.ok(ABSTRACT.startsWith('When an LLM agent searches') && ABSTRACT.endsWith('from 5.4% to 29.3%.') && ABSTRACT.split(' ').length < 350);
  assert.ok(text(page).includes(TITLE));
  const asset = name => readFile(new URL(`../assets/${name}`, import.meta.url));
  const pdf = await asset('zhu-2026-qbench.pdf');
  for (const file of [pdf, await asset(POSTER.file)]) assert.ok(file.subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert.equal(pdf.length, pdfBytes());
  assert.ok(page.includes(`href="${PAPER_PDF}"`) && page.includes(`href="${POSTER_PDF}"`));
  assert.ok(page.includes(`PDF, 15 pages, ${Math.round(pdf.length / 1000)} KB`));
  assert.ok(page.includes(`<meta name="citation_title" content="${TITLE}">`));
  const cite = page.slice(page.indexOf('<details class="cite">'));
  assert.ok(cite.includes(`{{${TITLE}}}`) && cite.includes(`https://zelinzhu-richard.github.io${PAPER_PATH}`));
  for (const r of REGISTRATIONS) assert.ok(page.includes(`href="${r.href}"`), r.name);
});

test('the figure draws what the data says, and says it in words too', () => {
  const page = main();
  for (const d of DECIDERS) for (const key of ['plain', 'trapped', 'found']) assert.ok(page.includes(`<b>${d[key].toFixed(1)}%</b>`) && page.includes(`style="width:${d[key]}%"`), `${d.id} ${key}`);
  assert.equal((page.match(/class="bar-cell"><span class="visually-hidden">/g) || []).length, DECIDERS.length * 3);
});

test('the caveats and the first version are on the page, not only in the PDF', () => {
  const words = text(main());
  for (const said of ['Nothing here is about real markets', 'does not show that models are careless', 'no real analyst would have', 'cannot prove', 'The code is not out yet', 'exploratory', 'other traps still fooled it', 'found more signals than', ACCEPTED_TITLE, 'about 9%']) assert.ok(words.includes(said), said);
});

test('Research keeps the accepted title and links this page from its plate', () => {
  const p = PUBLICATIONS.find(x => x.title === ACCEPTED_TITLE);
  assert.equal(p.page, PAPER_PATH);
  assert.ok(pages().get('research/index.html').includes(`<a href="${PAPER_PATH}">Follow-up study, poster and PDF`));
});
