import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { ASKS, FEELINGS, hear, read, SHAPE, TRICKS, words } from '../language.js';
import model from '../model.js';
import { alike, Learner } from '../learner.js';
import { handSign, lineSign, Steady } from '../signs.js';
import { hand, HANDS } from '../hands.js';
import { Game, GOAL, lessons, SURE } from '../game.js';
import { answer, script, SETS } from '../demo.js';
import { armOf, undecided } from '../galaxy.js';
import { teaching } from '../mind.js';
import { TRICK_TIME, trickPose } from '../fox.js';
import { normalDraw, random } from '../random.js';
import { corpus, normal } from '../train/corpus.mjs';
import { DEV, TEST } from './phrases.mjs';
import { FOX_FILES } from '../build.mjs';
import { foxPage, HOW, mindFigure } from '../page.mjs';

const here = new URL('../', import.meta.url), file = name => readFileSync(new URL(name, here), 'utf8');
const clean = name => { const h = hand(HANDS[name]); return handSign(h.points); };
/** A made-up hand with the bends, turn, size and landmarks a little off. */
const messy = (name, rand) => {
  const h = HANDS[name], n = () => normalDraw(rand);
  const o = hand({ ...h, bends: h.bends.map(b => Math.min(1, Math.max(0, b + n() * .08))), turn: (h.turn || 0) + n() * .12, size: .2 + rand() * .15 });
  const off = (p, by) => ({ x: p.x + n() * by, y: p.y + n() * by, z: p.z + n() * by });
  return handSign(o.points.map(p => off(p, .004)));
};

test('it hears: the score on the page is the score on sentences it never trained on', () => {
  const right = TEST.filter(([text, feeling, trick]) => { const { feel, ask } = read(words(text)); return FEELINGS[feel.indexOf(Math.max(...feel))] === feeling && ASKS[ask.indexOf(Math.max(...ask))] === trick; }).length;
  assert.equal(right, model.about.right);
  assert.equal(TEST.length, model.about.tested);
  assert.ok(right / TEST.length > .8);
  assert.ok(HOW[1][1].includes(`On ${TEST.length} sentences kept out of its training it got both answers right ${right} times`));
  const strip = t => words(normal(t)).join(' '), kept = new Set([...DEV, ...TEST].map(([t]) => strip(t)));
  const trained = corpus().filter(d => !kept.has(strip(d.text)) && words(d.text).length);
  assert.equal(trained.length, model.about.sentences, 'model.js was trained on these lists without the test sentences');
  assert.match(file('train/train.mjs'), /filter\(d => !heldWords\.has\(strip\(d\.text\)\)\)/);
  assert.equal(new Set(TEST.map(([t]) => strip(t))).size, TEST.length, 'no test sentence twice');
});

test('it hears: every quick answer, the demo and the hard cases come out right', () => {
  for (const trick of TRICKS) {
    const no = hear(`no, ${trick}`), yes = hear(`yes, ${trick}`);
    assert.ok(no.reward < -.6 && no.trick === trick, `no, ${trick}`);
    assert.ok(yes.reward > .3 && yes.trick === trick, `yes, ${trick}`);
  }
  assert.ok(hear('yes!').reward > .8 && hear('no').reward < -.8);
  assert.ok(hear('not bad').reward > .5, 'not bad is praise');
  assert.equal(hear("don't jump").trick, null);
  assert.ok(hear("don't jump").reward < -.5);
  assert.equal(hear('hello').heard, false);
  assert.deepEqual(hear('  ?! '), { reward: 0, trick: null, sure: 0, words: [], heard: false });
  const rand = random(8);
  for (let i = 0; i < 300; i++) {
    const did = TRICKS[i % 5], want = TRICKS[Math.floor(rand() * 5)], text = answer(did, want, rand), heard = hear(text);
    if (did === want) assert.ok(heard.reward > .5 && !heard.trick, text); else assert.equal(heard.trick, want, text);
  }
  assert.equal(Object.values(model.weights).reduce((n, w) => n + Buffer.from(w.data, 'base64').length, 0), model.about.weights);
  assert.equal(SHAPE.buckets * SHAPE.size, Buffer.from(model.weights.table.data, 'base64').length);
});

test('it sees: a sign is like itself and unlike the others, at any size, and a line from either end', () => {
  const rand = random(4), names = Object.keys(HANDS);
  for (const a of names) for (const b of names) {
    let sum = 0;
    for (let i = 0; i < 20; i++) sum += alike(messy(a, rand), messy(b, rand)) / 20;
    if (a === b) assert.ok(sum > .75, `${a} ${sum}`); else assert.ok(sum < .35, `${a} and ${b}: ${sum}`);
  }
  assert.equal(clean('open').x.length, 14);
  assert.equal(handSign([]), null);
  assert.equal(handSign(Array.from({ length: 21 }, () => ({ x: .5, y: .5, z: 0 }))), null, 'no size, no sign');
  const zigzag = Array.from({ length: 30 }, (_, i) => ({ x: i * 6, y: (i % 10) * 9 }));
  const line = lineSign(zigzag);
  assert.equal(line.x.length, 144);
  assert.ok(alike(line, lineSign([...zigzag].reverse())) > .98);
  assert.ok(alike(line, lineSign(zigzag.map(p => ({ x: 400 + p.x / 2, y: 90 + p.y / 2 })))) > .95);
  assert.ok(alike(line, lineSign([{ x: 0, y: 0 }, { x: 0, y: 90 }])) < .4);
  assert.equal(lineSign([{ x: 1, y: 1 }, { x: 4, y: 3 }]), null, 'a tap is not a sign');
  assert.equal(alike(line, clean('open')), 0);
});

test('it sees: a hand counts once it holds still, and only once', () => {
  const steady = new Steady(), open = clean('open'), fist = clean('fist');
  let given = 0;
  for (let t = 0; t < 1000; t += 50) if (steady.see(t < 200 ? (t % 100 ? open : fist) : open, t)) { assert.equal(given, 0); given = t; }
  assert.ok(given >= 500 && given <= 700, `${given}`);
  steady.rearm();
  assert.equal(steady.see(open, 2000), null);
  assert.equal(steady.see(null, 2100), null);
  assert.equal(steady.progress, 0, 'a lost hand starts again');
});

test('it learns: beliefs start level, move with the reward, and spread to signs that look alike', () => {
  const l = new Learner({ rand: random(1) }), open = clean('open'), fist = clean('fist');
  for (const p of l.policy(open)) assert.ok(Math.abs(p - .2) < .05);
  l.learn(open, 'spin', 1);
  const [before, after] = [.2, l.policy(open)[1]];
  assert.ok(after > .75 && after > before);
  assert.ok(l.policy(messy('open', random(2)))[1] > .5, 'a hand that looks alike');
  assert.ok(l.policy(fist)[1] < .3, 'and not one that does not');
  l.learn(open, 'jump', -1);
  assert.ok(l.policy(open)[0] < .02);
  const b = l.believe(open);
  assert.ok(b[1].sd < b[2].sd, 'it is surer about what it tried');
  assert.ok(Math.abs(l.policy(open).reduce((x, y) => x + y) - 1) < 1e-9);
  for (let i = 0; i < 150; i++) l.learn(messy('open', random(i)), 'spin', 1);
  assert.ok(l.policy(open)[1] > .9 && l.memory.length === 120);
});

test('an answer becomes lessons: naming a trick counts most, and "no spin" after a spin scolds the spin', () => {
  assert.deepEqual(lessons('jump', { reward: .9, trick: null, heard: true }), [['jump', .9]]);
  assert.deepEqual(lessons('jump', { reward: -.9, trick: 'spin', heard: true }), [['jump', -.9], ['spin', 1]]);
  assert.deepEqual(lessons('spin', { reward: -.9, trick: 'spin', heard: true }), [['spin', -.9]]);
  assert.deepEqual(lessons('spin', { reward: 0, trick: 'spin', heard: true }), [['spin', .8]]);
  assert.deepEqual(lessons('spin', { reward: .1, trick: null, heard: false }), []);
});

test('a round: three signs are learned well inside thirty seconds, and the clock is fair', () => {
  let won = 0, said = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rand = random(seed), g = new Game({ rand }), plan = script(rand);
    assert.equal(g.left(99999), 30, 'the clock waits for the first sign');
    let at = 1000;
    for (const { name, want } of plan) for (let again = true; again && !g.tick(at);) {
      const s = g.show(messy(name, rand), at);
      at += 2100;                                                // look, think, type
      again = g.say(answer(s.trick, want, rand), at)?.again ?? false;
      at += 700;
      if (!again && g.signs.at(-1).learned) assert.equal(g.signs.at(-1).trick, want);
    }
    won += g.won; said += g.said;
    if (g.won) { assert.equal(g.learned, GOAL); for (const s of g.signs) assert.ok(Math.max(...g.learner.policy(s)) >= SURE - .15); }
  }
  assert.ok(won >= 54, `${won} of 60 rounds`);
  assert.ok(said / 60 < 9, `${said / 60} answers`);
  const g = new Game({ rand: random(3) });
  g.show(clean('open'), 0);
  assert.equal(g.say('the sky is blue', 10).taught.length, 0);
  assert.ok(g.say('yes', 20), 'you may answer again when it did not understand');
  assert.equal(g.say('yes', 30), null, 'but only once');
  assert.equal(g.tick(29000), false);
  assert.equal(g.tick(30001), true);
  assert.equal(g.show(clean('fist'), 30002), null);
});

test('the galaxy says what the fox believes', () => {
  assert.equal(undecided([.2, .2, .2, .2, .2]).toFixed(3), '1.000');
  assert.ok(undecided([1, 0, 0, 0, 0]) < 1e-9);
  const policy = [.1, .6, .1, .1, .1], arms = [0, 0, 0, 0, 0];
  for (let i = 0; i < 1000; i++) arms[armOf(policy, (i + .5) / 1000)]++;
  assert.deepEqual(arms, [100, 600, 100, 100, 100]);
  for (const seed of [1, 2, 3, 4, 5]) {
    const steps = teaching(seed);
    assert.deepEqual(steps, teaching(seed), 'repeatable');
    const mean = beliefs => beliefs.reduce((sum, p) => sum + undecided(p), 0) / beliefs.length;
    assert.ok(mean(steps[0].beliefs) > .98 && mean(steps.at(-1).beliefs) < .55, `seed ${seed}`);
  }
});

test('every trick starts and ends on its feet, and the demo uses hands and tricks that exist', () => {
  for (const trick of TRICKS) {
    assert.ok(TRICK_TIME[trick] > .5);
    for (const u of [0, 1]) { const p = trickPose(trick, u); assert.ok(Math.abs(p.up) < 1e-6 && Math.abs(p.pose.hip[1] + .76) < 1e-6, `${trick} at ${u}`); }
    const still = trickPose(trick, .5, true);
    assert.equal(still.turn, 0, 'no spinning for reduced motion');
  }
  for (const set of SETS) { assert.equal(new Set(set).size, GOAL); for (const name of set) assert.ok(HANDS[name], name); }
});

test('the page: works as a picture without JavaScript, keeps the way out, and says what is true', () => {
  const html = foxPage();
  for (const part of ['<a class="bar-home" href="/">Richard Zhu</a>', '<a href="/fun/">Back to Fun</a>', '<a class="corner-link" href="/static/">Switch to static page</a>', 'data-play="camera"', 'data-play="line"', 'data-play="demo"', 'contextual bandit', 'role="status"']) assert.ok(html.includes(part), part);
  assert.equal((html.match(/<h1/g) || []).length, 1);
  assert.match(html, /<figure class="still"><img src="\/fox\/still\.webp" alt="[^"]{40,}"/);
  assert.match(mindFigure(), /<img src="\/fox\/mind\.webp" alt="[^"]{40,}"/);
  for (const name of FOX_FILES) assert.ok(existsSync(new URL(name, here)), name);
  assert.ok(FOX_FILES.reduce((n, name) => n + statSync(new URL(name, here)).size, 0) < 400_000);
  // "No picture and no word you type leaves this page": its own code makes no request and keeps nothing.
  for (const name of FOX_FILES.filter(n => n.endsWith('.js'))) assert.doesNotMatch(file(name).replace(/\/\/.*$/gm, ''), /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|https?:/, name);
  for (const name of ['app.js', 'mind.js']) assert.match(file(name), /prefers-reduced-motion/);
  assert.match(file('mind.js'), /motion-held/);
});
