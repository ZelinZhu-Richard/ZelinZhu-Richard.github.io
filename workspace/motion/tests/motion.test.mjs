// The motion system's pure helpers (workspace/motion/motion.js) and its promises: the first screen assembles in
// under 900ms, reveals finish before the middle of the window, nothing moves more than it says, and the module
// does nothing on a page that does not wear the instrument look.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import {
  TIMING, revealLength, odometerLength, batchDelay, arrivalPlan, clamp, lerp, damp, easeOutCubic, scrollProgress, viewProgress,
  parallaxOffset, parallaxTop, revealMode, passedMiddle, groupLines, odometer, countAt, tilt, ORRERY, orreryPose, crankPose, skyOptions,
  quietZones, ROLL, TILT, LATE, boot, jumpedPast, FILL, lineFill, wordFill, wordTokens, fillCopies, TRACE, tracePath, traceLengthAt, tracePointAt,
  traceTarget, unionRect, skyBoxes, afterJump, SETTLE,
} from '../motion.js';
import { SKYFIELD_PRESET_NAMES } from '../../skyfield/skyfield.js';
import { pages } from '../../../site/pages.mjs';

const research = pages().get('research/index.html');

test('small maths: clamp, lerp, damping that does not depend on the frame rate, an ease that ends where it should', () => {
  assert.equal(clamp(-1), 0);
  assert.equal(clamp(2), 1);
  assert.equal(clamp(5, -3, 3), 3);
  assert.equal(lerp(10, 20, 0.25), 12.5);
  // Two half steps land where one whole step does.
  const whole = damp(0, 100, 6, 1 / 30);
  const halves = damp(damp(0, 100, 6, 1 / 60), 100, 6, 1 / 60);
  assert.ok(Math.abs(whole - halves) < 1e-9);
  assert.ok(whole > 0 && whole < 100);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5, 'quick start, slow settle');
});

test('scroll and view progress stay in 0 to 1; parallax crosses zero mid-window and never passes its amount', () => {
  assert.equal(scrollProgress(0, 3000, 800), 0);
  assert.equal(scrollProgress(2200, 3000, 800), 1);
  assert.equal(scrollProgress(5000, 3000, 800), 1);
  assert.equal(scrollProgress(100, 500, 800), 1, 'a page shorter than the window is read');
  assert.equal(viewProgress(800, 100, 800), 0, 'entering at the bottom');
  assert.equal(viewProgress(-100, 100, 800), 1, 'leaving at the top');
  assert.equal(parallaxOffset(800, 100, 800, 28), -28);
  assert.equal(parallaxOffset(-100, 100, 800, 28), 28);
  assert.ok(Math.abs(parallaxOffset(350, 100, 800, 28)) < 1e-9, 'zero with the heading in the middle');
  for (let top = -2000; top <= 2000; top += 97) assert.ok(Math.abs(parallaxOffset(top, 120, 900, 12)) <= 12);
  // The title: exactly where it is laid out at the top of the page, then at most its amount.
  assert.equal(parallaxTop(0, 900, 14), 0);
  assert.equal(parallaxTop(450, 900, 14), 7);
  assert.equal(parallaxTop(9000, 900, 14), 14);
});

test('a block met above the middle appears at once; one met lower must be done before it gets there', () => {
  assert.equal(revealMode(100, 800), 'instant');
  assert.equal(revealMode(399, 800), 'instant');
  assert.equal(revealMode(400, 800), 'animate');
  assert.equal(passedMiddle(399, 800), true);
  assert.equal(passedMiddle(500, 800), false);
});

test('reveal lengths: every kind finishes, staggers are capped, and the first screen assembles in under 900ms', () => {
  for (const kind of ['rise', 'lines', 'items', 'rule', 'plate', 'plot', 'orrery', 'header', 'footer', 'eyebrow', 'art', 'scene']) {
    const ms = revealLength(kind, 3);
    assert.ok(ms > 0 && ms <= 1100, `${kind}: ${ms}ms`);
  }
  assert.equal(revealLength('lines', 40), revealLength('lines', TIMING.lineCap), 'long paragraphs do not keep the reader waiting');
  assert.equal(revealLength('items', 40), revealLength('items', TIMING.itemCap));
  assert.equal(batchDelay(0, false), 0);
  assert.equal(batchDelay(99, false), TIMING.stepCap);
  assert.equal(batchDelay(99, true), TIMING.arriveCap);
  // The arrival as it is on the Research page: the opening's six blocks, in order, with the most lines and items any
  // width can give them (a +40ms allowance covers the two frames between arming a block and letting it go). The
  // illustration also waits for its image to decode (at most TIMING.artWait): that wait is the network's, not the plan's.
  const body = research.slice(research.indexOf('<body'));
  const first = [...body.matchAll(/data-reveal="([\w-]+)"/g)].slice(0, 6).map(m => m[1]);
  assert.deepEqual(first, ['header', 'eyebrow', 'lines', 'rise', 'rise', 'art']);
  const plan = arrivalPlan(first.map(kind => [kind, 99]));
  assert.ok(plan.end + 40 < 900, `the first screen assembles in ${plan.end}ms (+40)`);
  assert.deepEqual(plan.starts, [...plan.starts].sort((a, b) => a - b), 'in order: header, eyebrow, title, lede, interests, illustration');
  // The readout below it would still fit, were a short window to show it on arrival.
  const all = [...body.matchAll(/data-reveal="([\w-]+)"/g)].slice(0, 9).map(m => m[1]);
  assert.ok(arrivalPlan(all.map(kind => [kind, kind === 'items' ? 4 : 99])).end + 40 < 900);
});

test('a block the window jumped past is shown at once', () => {
  assert.equal(jumpedPast(1200, 1500), true, 'wholly above the window');
  assert.equal(jumpedPast(1500, 1500), true);
  assert.equal(jumpedPast(1600, 1500), false, 'still reaching into the window: the observer has it');
  // In reveal(), a block given a top above the middle (-1 here) appears instantly.
  assert.equal(revealMode(-1, 900), 'instant');
});

test('lead paragraphs: each line fills from 70% to 40% of the window, its words one after another, in steps', () => {
  const h = 1000;
  assert.equal(lineFill(700, h), 0, 'at 70%: not yet');
  assert.equal(lineFill(900, h), 0, 'below');
  assert.equal(lineFill(400, h), 1, 'at 40%: done');
  assert.equal(lineFill(100, h), 1, 'above');
  assert.ok(Math.abs(lineFill(550, h) - 0.5) < 1e-9, 'half way');
  // Words: the first starts with the line, the last finishes with it, each in turn; reversible (a function of p only).
  const n = 9;
  for (let k = 0; k < n; k++) {
    assert.equal(wordFill(0, k, n), 0);
    assert.equal(wordFill(1, k, n), 1);
  }
  assert.ok(wordFill(0.2, 0, n) > wordFill(0.2, 4, n), 'the first word ahead of the middle one');
  assert.equal(wordFill(0.2, n - 1, n), 0, 'the last not started');
  assert.equal(wordFill(0.5, 0, 1), 1, 'a one-word line fills over the first part of the travel');
  for (let p = 0; p <= 1; p += 0.01) for (const k of [0, 3, 8]) {
    const v = wordFill(p, k, n);
    assert.ok(v >= 0 && v <= 1 && Math.abs(v / FILL.step - Math.round(v / FILL.step)) < 1e-6, `${v} in steps of ${FILL.step}`);
  }
  // Words and their spaces, exactly: joining them gives the sentence back, so nothing reflows.
  const text = 'Deep learning on  brain imaging\ndata, at UNC PRIMES.';
  const tokens = wordTokens(text);
  assert.equal(tokens.map(t => t.text).join(''), text);
  assert.deepEqual(tokens.filter(t => t.word).map(t => t.text), ['Deep', 'learning', 'on', 'brain', 'imaging', 'data,', 'at', 'UNC', 'PRIMES.']);
});

test('a filling paragraph\'s two copies: plain text, or with a word marked as another language, which both copies keep', () => {
  // Just enough of the DOM for fillCopies(): text nodes and elements with attributes, children and textContent.
  const text = value => ({ nodeType: 3, textContent: value, cloneNode: () => text(value) });
  const element = (localName, attrs = {}, children = []) => ({
    nodeType: 1, localName, className: '', attrs: { ...attrs }, childNodes: [...children],
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return this.attrs[name] ?? null; },
    append(...nodes) { this.childNodes.push(...nodes.map(node => (typeof node === 'string' ? text(node) : node))); },
    get textContent() { return this.childNodes.map(node => node.textContent).join(''); },
    set textContent(value) { this.childNodes = [text(value)]; },
    cloneNode() { return element(localName, this.attrs, this.childNodes.map(node => node.cloneNode(true))); },
  });
  const doc = { createElement: name => element(name) };
  const words = copies => copies.words.map(w => w.textContent);

  // Plain text, as every lede and chapter lead is: the sentence once, the words once each, the spaces kept.
  const plain = 'Deep learning on  brain imaging.';
  const one = fillCopies(doc, element('p', {}, [text(plain)]));
  assert.equal(one.sr.className, 'visually-hidden fill-sr');
  assert.equal(one.sr.textContent, plain);
  assert.equal(one.shown.getAttribute('aria-hidden'), 'true');
  assert.equal(one.shown.textContent, plain, 'nothing reflows');
  assert.deepEqual(words(one), ['Deep', 'learning', 'on', 'brain', 'imaging.']);
  assert.ok(one.words.every(w => w.className === 'fw'));

  // Domain Expansion's lede: its effect's Chinese name marked as Chinese, kept on the sentence that is read out and
  // round the word that is shown.
  const lang = element('span', { lang: 'zh-Hans' }, [text('尘遁')]);
  const two = fillCopies(doc, element('p', {}, [text('or release '), lang, text(' with both palms.')]));
  assert.equal(two.sr.textContent, 'or release 尘遁 with both palms.');
  const readOut = two.sr.childNodes.find(node => node.nodeType === 1);
  assert.equal(readOut.getAttribute('lang'), 'zh-Hans');
  assert.notEqual(readOut, lang, 'a copy: the original goes back when the fill stops');
  assert.equal(two.shown.textContent, 'or release 尘遁 with both palms.');
  assert.deepEqual(words(two), ['or', 'release', '尘遁', 'with', 'both', 'palms.']);
  const drawn = two.shown.childNodes.find(node => node.nodeType === 1 && node.getAttribute('lang'));
  assert.equal(drawn.getAttribute('lang'), 'zh-Hans');
  assert.deepEqual(drawn.childNodes.map(node => node.textContent), ['尘遁']);
  assert.deepEqual(two.original.length, 3);

  // Anything else stays as it is: a link, emphasis, a span without a language, nothing at all.
  assert.equal(fillCopies(doc, element('p', {}, [text('See '), element('a', { href: '/' }, [text('home')])])), null);
  assert.equal(fillCopies(doc, element('p', {}, [element('em', {}, [text('Now')])])), null);
  assert.equal(fillCopies(doc, element('p', {}, [element('span', {}, [text('x')])])), null);
  assert.equal(fillCopies(doc, element('p', {}, [element('span', { lang: 'fr' }, [element('em', {}, [text('x')])])])), null);
  assert.equal(fillCopies(doc, element('p')), null);
});

test('the drawn line: from the eyebrow to the invitation, an orbit round each dial, a swing in each tall gap', () => {
  const input = {
    rail: 227, start: [249, 170], end: [253, 5200], swing: 280, loop: 11,
    stops: [
      { from: 900, to: 1125, dial: 1163 },   // readout to Experience: a 225px gap, then its dial
      { from: 2000, to: 2225, dial: 2263 },
      { from: 3000, to: 3040, dial: 3078 },  // a gap too short to swing in
      { from: 4200, to: 5100, dial: null },  // the last chapter to the footer's invitation
    ],
  };
  const a = tracePath(input);
  assert.deepEqual(tracePath(input), a, 'deterministic');
  assert.match(a.d, /^M249 170C/, 'starts at the eyebrow');
  assert.match(a.d, /C\d+(?:\.\d)? 5188 239 5200 253 5200$/, 'ends turning right into the invitation');
  assert.doesNotMatch(a.d, /[^MLC\d .-]/, 'lines and cubic curves only');
  const xs = a.samples.map(s => s[1]);
  const ys = a.samples.map(s => s[2]);
  // Never into the reading column except in a gap; never further left than its loops.
  for (const [length, x, y] of a.samples) {
    if (x > 249 + 0.5) assert.ok(input.stops.some(s => y >= s.from - 1 && y <= s.to + 1) || y <= 220 || y >= 5150, `x ${x} at y ${y} (length ${length})`);
    assert.ok(x >= 227 - 2 * 11 - 0.5, `x ${x}`);
  }
  assert.ok(Math.max(...xs) >= 227 + 280 - 1, 'it swings out as far as asked');
  // An orbit round each dial: a full circle left of the gutter, back where it began.
  for (const dial of [1163, 2263, 3078]) {
    const near = a.samples.filter(([, x, y]) => Math.abs(y - dial) <= 11.5 && x < 227);
    assert.ok(near.some(([, x]) => x <= 227 - 21.5), `the loop at ${dial} reaches the far side`);
  }
  // The short gap is a straight run: no point right of the gutter between 3000 and 3040.
  assert.ok(a.samples.filter(([, , y]) => y > 2990 && y < 3050).every(([, x]) => x <= 227.5));
  // Lengths grow along it; the reach (the lowest point drawn so far) never goes back up.
  a.samples.forEach((s, i) => { if (i) { assert.ok(s[0] >= a.samples[i - 1][0]); assert.ok(s[3] >= a.samples[i - 1][3]); } });
  assert.equal(a.samples.at(-1)[0], a.length);
  assert.ok(Math.max(...ys) === 5200);
  // The scroll finds it: drawn as far as the head has reached, from none to all of it.
  assert.equal(traceLengthAt(a.samples, 0), 0);
  assert.equal(traceLengthAt(a.samples, 99999), a.length);
  let last = -1;
  for (let y = 0; y <= 5300; y += 37) { const l = traceLengthAt(a.samples, y); assert.ok(l >= last); last = l; }
  const mid = traceLengthAt(a.samples, 2600);
  const [hx, hy] = tracePointAt(a.samples, mid);
  assert.ok(Math.abs(hy - 2600) < 2 && Math.abs(hx - 227) < 1, `the head at ${hx},${hy}`);
  assert.deepEqual(tracePointAt(a.samples, a.length).map(Math.round), [253, 5200]);
  // The head is on the reading line (62% down the window), then runs to the bottom over the page's last 12%.
  assert.equal(traceTarget(1000, 900, 0.5), 1000 + 900 * TRACE.lead);
  assert.equal(traceTarget(1000, 900, 1), 1900);
  assert.ok(traceTarget(1000, 900, 0.94) > traceTarget(1000, 900, 0.88));
  // With no gaps tall enough and no swing, it is the gutter and the loops only.
  const plain = tracePath({ ...input, swing: 0 });
  assert.ok(Math.max(...plain.samples.map(s => s[1])) <= 253 + 0.5);
});

test('the quiet boxes for the sky leave the hero illustration and the footer scene bright', () => {
  // A stand-in page: main from 70 to 5000 with the opening's bottom at 900; the opening's words; a footer scene.
  const els = {
    main: { top: 70, left: 249, width: 942, height: 4930 },
    '.opening': { top: 70, left: 249, width: 942, height: 830 },
    '.site-header': { top: 0, left: 36, width: 1368, height: 70 },
    '.footer-call': { top: 5300, left: 249, width: 700, height: 140 },
    '.site-footer': { top: 5100, left: 0, width: 1440, height: 1200 },
  };
  // The eyebrow, the title, the lede, the interests at the opening's foot.
  const words = [['P', { top: 150, left: 249, width: 300, height: 20 }], ['H1', { top: 190, left: 245, width: 830, height: 190 }], ['P', { top: 420, left: 249, width: 600, height: 100 }], ['P', { top: 820, left: 249, width: 400, height: 22 }]];
  const notes = [{ rect: { top: 1200, left: 1240, width: 170, height: 160 }, offsetParent: {} }, { rect: { top: 2200, left: 1240, width: 170, height: 160 }, offsetParent: null }];
  const doc = {
    querySelector: s => (els[s] ? { rect: els[s] } : null),
    querySelectorAll: s => (s === '.opening-text > *' ? words.map(([tagName, rect]) => ({ tagName, rect })) : s === '.margin-note' ? notes : []),
  };
  const { column, rest } = skyBoxes(doc, el => el.rect);
  assert.deepEqual(column, { left: 249, top: 900, width: 942, height: 4100 }, 'the column starts under the opening and ends with <main>');
  // The words as two boxes: the eyebrow and the wide title; then the narrower lede and interests, left of the
  // illustration (one box round all four would dim the sky behind its left half).
  assert.deepEqual(rest, [els['.site-header'], { left: 245, top: 150, width: 830, height: 230 }, { left: 249, top: 420, width: 600, height: 422 }, els['.footer-call'], notes[0].rect], 'the header, the words, the invitation (not the whole footer), a shown note');
  // A part hidden until a script fills it in (404's address line) has no box: it does not stretch the words' box.
  words.push(['P', { top: 0, left: 0, width: 0, height: 0 }]);
  assert.deepEqual(skyBoxes(doc, el => el.rect).rest[2], { left: 249, top: 420, width: 600, height: 422 });
  assert.equal(unionRect([]), null);
  // A page without a scene or an opening: the column from <main>'s top, and the whole footer.
  const plain = { querySelector: s => (s === 'main' ? { rect: els.main } : s === '.site-footer' ? { rect: els['.site-footer'] } : null), querySelectorAll: () => [] };
  assert.deepEqual(skyBoxes(plain, el => el.rect), { column: { left: 249, top: 70, width: 942, height: 4930 }, rest: [els['.site-footer']] });
});

test('words become lines by their tops; dials roll digit by digit and count from zero', () => {
  assert.deepEqual(groupLines([0, 0, 1, 30, 30, 61, 60]), [[0, 1, 2], [3, 4], [5, 6]]);
  assert.deepEqual(groupLines([]), []);
  assert.deepEqual(odometer('03.2'), [{ ch: '0', digit: 0 }, { ch: '3', digit: 3 }, { ch: '.', digit: null }, { ch: '2', digit: 2 }]);
  assert.equal(odometerLength('03.4'), 80 + 2 * TIMING.odoStep + TIMING.odo);
  assert.ok(odometerLength('03.4') < 900);
  assert.equal(countAt(100, 0), 0);
  assert.equal(countAt(100, 1), 100);
  let last = -1;
  for (let t = 0; t <= 1; t += 0.05) { const v = countAt(75, t); assert.ok(v >= last); last = v; }
});

test('cards lean at most a degree, towards the pointer', () => {
  assert.deepEqual(tilt(50, 50, 100, 100), { rx: 0, ry: 0 });
  const corner = tilt(100, 0, 100, 100, 1);
  assert.deepEqual(corner, { rx: 1, ry: 1 }, 'top right: the top comes forward, the right side back');
  for (const [x, y] of [[-500, -500], [900, 900], [0, 100]]) {
    const { rx, ry } = tilt(x, y, 200, 80, 0.6);
    assert.ok(Math.abs(rx) <= 0.6 && Math.abs(ry) <= 0.6);
  }
});

test('the orrery: the scroll turns its dial and runs the planet round, the pointer tilts it a little', () => {
  const rest = orreryPose(0, 0, 0, 134);
  assert.equal(rest.dial, 0);
  assert.equal(rest.angle, 134);
  assert.ok(rest.planet.front);
  assert.ok(Math.abs(rest.planet.x - Math.cos((134 * Math.PI) / 180) * ORRERY.rx) < 0.01);
  assert.deepEqual([rest.ecliptic, rest.equator], [0, 1]);
  const down = orreryPose(1000, 0, 0, 134);
  assert.equal(down.dial, 1000 * ORRERY.dialPerPx);
  assert.ok(down.angle >= 0 && down.angle < 360);
  // Round the back of its orbit the planet is behind the sphere.
  const behind = orreryPose(0, 0, 0, 270);
  assert.equal(behind.planet.front, false);
  const leaning = orreryPose(0, 5, -5, 0);
  assert.equal(leaning.ecliptic, ORRERY.eclipticPerPointer, 'the pointer is clamped');
  assert.equal(leaning.equator, +(1 - ORRERY.equatorPerPointer).toFixed(3));
  assert.ok(ORRERY.eclipticPerPointer <= 5 && ORRERY.equatorPerPointer <= 0.15, 'a few degrees, not a spin');
});

test('the crank: lit as far as the reader has come, four turns a page', () => {
  assert.deepEqual(crankPose(0), { fill: 0, angle: 0 });
  assert.deepEqual(crankPose(1), { fill: 1, angle: 1440 });
  assert.deepEqual(crankPose(2), { fill: 1, angle: 1440 });
  assert.equal(crankPose(0.5).angle, 720);
});

test('the live sky: options from the page\'s canvas, the sky\'s own tiers, quiet zones kept to the window', () => {
  // The Research page's canvas, as pages.mjs writes it: its preset is one the sky knows, and no seed (its own).
  const canvas = research.match(/<canvas class="skyfield" aria-hidden="true" data-preset="([\w-]+)"(?: data-seed="(\d+)")?><\/canvas>/);
  assert.ok(canvas, 'the sky canvas');
  assert.deepEqual(skyOptions({ preset: canvas[1], seed: canvas[2] }), { preset: 'research', tier: 'auto' });
  assert.ok(SKYFIELD_PRESET_NAMES.includes(skyOptions({ preset: canvas[1] }).preset));
  assert.deepEqual(skyOptions({}), { preset: 'page', tier: 'auto' }, "'page' keeps the homepage's seed");
  assert.deepEqual(skyOptions({ preset: 'art', seed: '7' }), { preset: 'art', tier: 'auto', seed: 7 });
  assert.deepEqual(skyOptions({ preset: 'art', seed: 'x' }), { preset: 'art', tier: 'auto' }, 'a seed that is not a number is ignored');
  assert.equal(skyOptions({ preset: 'research' }, { saveData: true }), null, 'no sky when saving data');
  const zones = quietZones([
    { x: 300.4, width: 840.2 }, // the reading column: the window's full height
    { x: 40, y: -20, width: 100, height: 600 }, // the page scale, partly above the window
    { x: 1200, y: 2000, width: 200, height: 100 }, // a margin note far below: dropped
    { x: 1300, y: 500, width: 400, height: 100 }, // one past the right edge: kept to it
  ], 1440, 900);
  assert.deepEqual(zones, [{ x: 300, width: 841 }, { x: 40, y: 0, width: 100, height: 580 }, { x: 1300, y: 500, width: 140, height: 100 }]);
  assert.equal(quietZones(Array.from({ length: 10 }, (_, i) => ({ x: i * 10, y: 0, width: 5, height: 5 })), 1000, 800).length, 6, 'at most the six the sky draws');
});

test('the hover selectors name things the instrument pages have, and the late-marked blocks exist', () => {
  // Across every page on the look (Research has the plate, the ledger and the readout; About and the others the rest).
  const html = [...pages().values()].filter(page => page.includes('data-look="instrument"')).join('\n');
  const classes = new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(/\s+/)));
  for (const selector of [...ROLL.split(','), ...TILT.split(','), ...LATE.map(([s]) => s)]) {
    if (selector === '.stone-next') continue; // added by the stones build (workspace/stones), after pages.mjs
    for (const name of selector.match(/\.[\w-]+/g)) assert.ok(classes.has(name.slice(1)), `${selector}: .${name.slice(1)}`);
  }
});

test('after a jump, once the scroll settles, nothing at or above the window\'s foot stays hidden', async () => {
  const [top, bottom] = [5000, 5600];
  // Wholly above the window: at once.
  assert.equal(afterJump(top, bottom, 6000, 900), -1);
  assert.equal(revealMode(afterJump(top, bottom, 6000, 900), 900), 'instant');
  // Straddling the top, or in its upper half: at once (revealMode); lower in the window: it plays.
  assert.equal(revealMode(afterJump(top, bottom, 5200, 900), 900), 'instant');
  assert.equal(revealMode(afterJump(top, bottom, 4700, 900), 900), 'instant');
  assert.equal(revealMode(afterJump(top, bottom, 4300, 900), 900), 'animate');
  // In the strip at the foot the observer does not count (its -8% margin): still shown once the scroll settles.
  assert.equal(afterJump(top, bottom, 4130, 900), 870);
  // Still below the window: left for the observer.
  assert.equal(afterJump(top, bottom, 4100, 900), null);
  assert.equal(afterJump(top, bottom, 3000, 900), null);
  // It runs on a timer after the last scroll event, not on a frame (frames wait while a page is hidden), and only once.
  assert.ok(SETTLE >= 100 && SETTLE <= 300);
  const source = await readFile(new URL('../motion.js', import.meta.url), 'utf8');
  assert.match(source, /win\.addEventListener\('scroll', \(\) => \{ win\.clearTimeout\(settling\); settling = win\.setTimeout\(settle, SETTLE\); \}, \{ passive: true \}\);/);
  assert.match(source, /const at = afterJump\(top, bottom, view\.y, view\.h\);/);
});

test('the module does nothing on a page without the instrument look, and is small', async () => {
  const touched = [];
  const documentElement = { dataset: {}, classList: { add: c => touched.push(c), remove() {}, contains: () => false } };
  boot({ document: { documentElement }, matchMedia: () => ({ matches: false, addEventListener() {} }) });
  assert.deepEqual(touched, []);
  // The budget for /research/: motion.js plus the Canvas UI adapter and both vendored components under 120 KB.
  const sizes = await Promise.all(['../motion.js', '../../canvasui/adapter.js', '../../canvasui/vendor/ripple.js', '../../canvasui/vendor/glass.js'].map(async f => (await stat(new URL(f, import.meta.url))).size));
  const total = sizes.reduce((a, b) => a + b, 0);
  assert.ok(total < 120 * 1024, `${(total / 1024).toFixed(1)} KB`);
  // No timers or listeners that run forever: the loop only runs when something asked for a frame.
  const source = await readFile(new URL('../motion.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /setInterval/);
  assert.match(source, /if \(again\) request\(\); else last = 0;/);
  assert.doesNotMatch(source, /\.innerHTML\s*=|eval\(|new Function/);
});

test('the module ships without its comments, and is the same module', async () => {
  const { stripComments, buildMotion } = await import('../build.mjs');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const source = await readFile(new URL('../motion.js', import.meta.url), 'utf8');
  const out = await mkdtemp(join(tmpdir(), 'motion-build-'));
  try {
    assert.deepEqual(await buildMotion(out), ['motion/motion.js']);
    const shipped = await readFile(join(out, 'motion', 'motion.js'), 'utf8');
    assert.equal(shipped, stripComments(source));
    assert.ok(shipped.length < source.length * 0.8, `${shipped.length} of ${source.length} bytes`);
    assert.doesNotMatch(shipped, /^\s*\/\//m, 'no comment lines');
    // It loads, and exports exactly what the source does, with the same values.
    const built = await import(pathToFileURL(join(out, 'motion', 'motion.js')).href);
    const original = await import('../motion.js');
    assert.deepEqual(Object.keys(built).sort(), Object.keys(original).sort());
    assert.deepEqual(built.TIMING, original.TIMING);
    assert.deepEqual(built.arrivalPlan([['header', 9], ['eyebrow', 1], ['lines', 2]]), original.arrivalPlan([['header', 9], ['eyebrow', 1], ['lines', 2]]));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
  // Strings, template literals and comments after code are left alone; a template literal's lines are kept verbatim.
  assert.equal(stripComments("// a\nconst a = '//x'; // b\n/**\n * c\n */\nconst t = `\n// kept\n`;\n\n"), "const a = '//x'; // b\nconst t = `\n// kept\n`;\n");
  assert.throws(() => stripComments('/* open\nconst a = 1;'), /never closed/);
});
