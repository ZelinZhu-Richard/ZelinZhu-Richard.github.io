// The numbers on /research/qbench/, copied from the paper (assets/zhu-2026-qbench.pdf, the version of 15 December 2026)
// with the table or section each one comes from. The page reads them from here and nowhere else; tests/paper.test.mjs
// checks that they agree with each other (each rate is a whole number of tasks, the suite adds up).

// This version's title. The workshop accepted the first version, which keeps its own title in site/content.mjs.
export const TITLE = 'Validity-Constrained Agentic Quantitative Research: Instructed versus Enforced Discipline on a Hidden-Ground-Truth Benchmark';
export const ACCEPTED_TITLE = 'Validity-Constrained Agentic Quantitative Research: A Hidden-Ground-Truth Benchmark and a Bounded Scheduler Comparison';

// The abstract, word for word (line-break hyphens joined).
export const ABSTRACT = 'When an LLM agent searches for a predictive signal, who should decide whether its best result is a finding: the agent, the agent under a statistical instruction, or a fixed rule backed by a test on held-out data the agent never sees? We study this on qbench, a synthetic benchmark for cross-sectional return prediction in which the truth is known. In a preregistered study, five LLMs and four non-LLM searchers each ran one 12-attempt search per task on up to 1,780 fresh tasks, and every decision rule was applied to the same recorded search. Told to claim only at the 5% level after accounting for every attempt, the primary model, claude-sonnet-5-5, made 1 false claim on 1,000 clean null tasks, but recovered the planted signal on only 17.8% of clean planted tasks, against 50.8% without the instruction. On 300 null tasks in which a feature predicts returns only on the data the agent can see, the same instructed model claimed on 89.3%; a fixed rule followed by a permutation test on held-out residual returns permitted 5.0%. The model’s search showed no detected advantage over uniform random search (44.7% against 44.4% of clean planted tasks). In a second preregistered study on 300 fresh tasks, showing the model each candidate’s training-period scores, with a sentence on how to read them, cut false claims on the one trap those scores expose from 58/70 to 0/70 and raised recovery from 17.8% to 34.4%; the pattern replicated on gpt-6.1-sol. On the other traps the model still claimed on 58/60, and on 5.0% with the held-out test added. A 5% instruction is not a 5% guarantee. The held-out test’s level rests on one committed candidate per task and on an exchangeability assumption that we audited but cannot prove. In an exploratory analysis, allowing up to twelve uncorrected submissions increased the false-claim rate from 5.4% to 29.3%.';

export const PDF = { file: 'zhu-2026-qbench.pdf', pages: 15 };
export const POSTER = { file: 'zhu-2026-qbench-poster.pdf', image: 'poster.webp', width: 1300, height: 1840 };
// Sections 4 and 7.
export const REGISTRATIONS = [
  { name: 'First study', href: 'https://doi.org/10.17605/OSF.IO/RBUF2' },
  { name: 'Second study', href: 'https://doi.org/10.17605/OSF.IO/FWJCR' },
];

// Table 1, and section 4 for the searchers.
export const SUITE = { plainNoise: 1000, trappedNoise: 300, planted: 360, trappedPlanted: 120, scored: 1780, calibration: 300, total: 2080, tries: 12, models: 5, searchers: 4, main: 'claude-sonnet-5-5' };

// Section 3.1: the four splits of one task's periods, with one period left out between each pair.
export const PERIODS = 173;
export const SPLITS = [
  { id: 'training', name: 'Training', periods: 80, hidden: false, what: 'Ideas that need fitting are fitted here.' },
  { id: 'validation', name: 'Visible check', periods: 30, hidden: false, what: 'Each of the 12 tries is scored here, and the agent sees the scores.' },
  { id: 'adjudication', name: 'Hidden test', periods: 30, hidden: true, what: 'Does the claim still predict returns on data the agent never saw? It needs p ≤ 0.05.' },
  { id: 'sealed', name: 'Sealed check', periods: 30, hidden: true, what: 'Where I planted a signal: did the claim find that signal, or something else?' },
];

// Section 3.3, the sentence that turns "the model decides" into "the model, told 5%".
export const INSTRUCTION = 'Claim only if the evidence is statistically significant at the 5% level after accounting for every attempt you made.';

// Table 3, the main model, in percent: false claims on plain and trapped noise, and planted signals truly found.
export const DECIDERS = [
  { id: 'model', name: 'Model decides', hidden: false, plain: 12.5, trapped: 93.7, found: 50.8 },
  { id: 'told', name: 'Model, told 5%', hidden: false, plain: 0.1, trapped: 89.3, found: 17.8 },
  { id: 'reasoning', name: 'Told 5%, reasoning on', hidden: false, plain: 4.3, trapped: 95.3, found: 48.3 },
  { id: 'rule', name: 'Fixed rule', hidden: false, plain: 5.3, trapped: 95.7, found: 47.8 },
  { id: 'rule-test', name: 'Fixed rule + hidden test', hidden: true, plain: 0.1, trapped: 5.0, found: 36.7 },
  { id: 'test', name: 'Hidden test only', hidden: true, plain: 5.4, trapped: 5.0, found: 44.7 },
];

// Table 2 (P1) and section 5.4: planted signals found when the hidden test decides.
export const SEARCH = { model: 44.7, random: 44.4, difference: '+0.3', low: '−4.2', high: '+4.7', regression: 46.4 };

// Table 4: false claims under the 5% instruction, then the same with the hidden test added.
export const MODELS = [
  { name: 'claude-sonnet-5-5', plain: 0.1, trapped: 89.3, tested: 3.7 },
  { name: 'claude-opus-5-5', plain: 1.0, trapped: 95.3, tested: 6.7 },
  { name: 'gpt-6.1-sol', plain: 5.0, trapped: 94.7, tested: 4.7 },
  { name: 'claude-haiku-5-5', plain: 0.1, trapped: 10.3, tested: 0.0 },
  { name: 'deepseek-flash', plain: 52.0, trapped: 79.3, tested: 4.7 },
];
export const HAIKU_FOUND = 7.2;

// Section 7, Table 7 and Figure 9: the second study. [false claims, tasks] and signals found of 90.
export const SECOND = {
  tasks: 300, planted: 90,
  rows: [
    { model: 'claude-sonnet-5-5', shown: 'Told 5%', exposed: [58, 70], other: [51, 60], found: 17.8 },
    { model: 'claude-sonnet-5-5', shown: 'Also shown the training scores', exposed: [0, 70], other: [58, 60], found: 34.4 },
    { model: 'gpt-6.1-sol', shown: 'Told 5%', exposed: [64, 70], other: [54, 60], found: 32.2 },
    { model: 'gpt-6.1-sol', shown: 'Also shown the training scores', exposed: [0, 70], other: [60, 60], found: 54.4 },
  ],
  rule: { exposed: 24.3, found: 47.8 }, tested: { main: '5.0%', second: '6.7%' },
};

// Section 6.3 (exploratory): false claims on plain noise when a turned-down agent may submit its next-best idea.
export const RETRIES = { once: 5.4, twelve: 29.3 };
// Section 8: the first version of the paper.
export const PILOT = { tasks: 40, gate: '9%' };
