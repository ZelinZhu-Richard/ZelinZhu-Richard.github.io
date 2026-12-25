// /blog/commonplace/ in the browser. The page holds the great book's words; this file brings up the hall (library.js),
// plays the way in, turns the great book's leaves, and opens the books on the shelves, whose words are copied from the
// great book. Where WebGL 2 is missing, the great book is the page.
import { drawn, leavesAt } from './leaves.js';
import { createBell } from './bell.js';

const make = (doc, tag, className, text) => { const el = doc.createElement(tag); if (className) el.className = className; if (text) el.textContent = text; return el; };

function start(doc) {
  const win = doc.defaultView; const root = doc.documentElement; const $ = name => doc.querySelector(`[data-${name}]`);
  const [view, hover, status, skip, bar, reader, spread, turn, motion, call] = ['view', 'hover', 'status', 'skip', 'bar', 'reader', 'spread', 'turn', 'motion', 'call'].map($); const mute = $('mute');
  const leaves = [...spread.children]; const text = el => el?.textContent.trim() || '';
  const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches; const touch = win.matchMedia('(pointer: coarse)').matches; const narrow = win.matchMedia('(max-width: 760px)');
  const lite = touch || win.innerWidth < 760 || (win.navigator.hardwareConcurrency || 8) <= 4;
  const probe = doc.createElement('canvas').getContext('webgl2'); const able = Boolean(probe); probe?.getExtension('WEBGL_lose_context')?.loseContext();
  let hall = null; let loading = null; let inside = false; let after = null;
  root.classList.add('cp-started');

  // ---- The great book ----
  let at = 0; let turning = null; const per = () => (narrow.matches ? 1 : 2);
  function lay(i) {
    at = leavesAt(i, per(), leaves.length)[0]; const shown = leavesAt(at, per(), leaves.length);
    leaves.forEach((leaf, k) => { leaf.hidden = !shown.includes(k); leaf.classList.toggle('is-right', k % per() === 1); });
    $('page').textContent = `${shown.length > 1 ? `Pages ${shown[0] + 1} and ${shown[1] + 1}` : `Page ${shown[0] + 1}`} of ${leaves.length}`;
    $('back').disabled = at === 0; $('next').disabled = at + per() >= leaves.length;
  }
  const copy = leaf => { const c = leaf ? leaf.cloneNode(true) : make(doc, 'div', 'cp-leaf'); c.hidden = false; c.removeAttribute('id'); for (const el of c.querySelectorAll('[id]')) el.removeAttribute('id'); return c; };
  function show(i, { still: cut = false } = {}) {
    turning?.finish(); const was = at; const [to] = leavesAt(i, per(), leaves.length); if (to === was) { lay(to); return; }
    if (cut || still || per() === 1 || !spread.animate) { lay(to); for (const k of leavesAt(to, per(), leaves.length)) leaves[k].scrollTop = 0; return; }
    // The leaf that goes over carries the old page on one side and the new one on the other; the pages beneath are already the new ones.
    const ahead = to > was; const flip = make(doc, 'div', 'cp-flip'); flip.setAttribute('aria-hidden', 'true'); flip.inert = true;
    const front = copy(leaves[(ahead ? was : to) + 1]); const back = copy(leaves[ahead ? to : was]); front.classList.add('is-right'); back.classList.remove('is-right'); flip.append(front, back);
    lay(to); const stay = copy(leaves[ahead ? was : was + 1]); stay.setAttribute('aria-hidden', 'true'); stay.inert = true; stay.classList.toggle('is-right', !ahead); stay.style.zIndex = 1; spread.append(stay, flip);
    turning = flip.animate(ahead ? [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }] : [{ transform: 'rotateY(-180deg)' }, { transform: 'rotateY(0deg)' }], { duration: 620, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'both' });
    turning.onfinish = () => { flip.remove(); stay.remove(); turning = null; };
  }
  const isOpen = () => root.classList.contains('is-reading');
  function openBook(i = at) { show(i, { still: !isOpen() }); if (!isOpen()) { root.classList.add('is-reading'); hover.hidden = true; status.textContent = ''; } spread.focus({ preventScroll: true }); }
  function closeBook() { root.classList.remove('is-reading'); hall.toStart(); hall.canvas.focus({ preventScroll: true }); }
  const leafOf = hash => { let id = ''; try { id = decodeURIComponent(hash.slice(1)); } catch { /* not one of ours */ } const el = id && doc.getElementById(id); return el ? leaves.indexOf(el.closest('.cp-leaf')) : -1; };
  spread.setAttribute('role', 'group'); spread.setAttribute('aria-label', 'The open book'); turn.hidden = false; lay(0);
  $('back').addEventListener('click', () => show(at - per())); $('next').addEventListener('click', () => show(at + per()));
  $('close').hidden = !able; $('close').addEventListener('click', async () => { if (hall) { closeBook(); return; } $('close').disabled = true; if (await load()) { root.classList.remove('is-reading', 'is-flat'); comeIn(); } $('close').disabled = false; });
  narrow.addEventListener('change', () => { turning?.finish(); lay(at); });
  spread.addEventListener('click', e => { const to = leafOf(e.target.closest('a[href^="#"]')?.hash || ''); if (to >= 0) { e.preventDefault(); show(to); spread.focus({ preventScroll: true }); } });
  let swipe = null; spread.addEventListener('pointerdown', e => { swipe = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; }); spread.addEventListener('pointerup', e => { if (swipe) { const dx = e.clientX - swipe.x; if (Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(e.clientY - swipe.y)) show(at + (dx < 0 ? per() : -per())); } swipe = null; });

  // ---- The hall ----
  const topics = drawn(leaves.filter(l => l.matches('.cp-entry')).map(l => ({ id: l.id, topic: l.dataset.topic, name: text(l.querySelector('.cp-head')), title: text(l.querySelector('h2')), person: l.dataset.person || '' }))); const order = topics.flatMap(t => t.entries);
  const words = { title: text(doc.querySelector('.cp-leaf--title h2')), about: text($('about')), ways: [...$('ways').children].map(d => [text(d.querySelector('dt')), text(d.querySelector('dd'))]), hint: 'Read the big book', call: 'Pick up the phone' };
  const mark = topic => { for (const b of bar.querySelectorAll('[data-walk]')) b.toggleAttribute('data-here', b.dataset.walk === topic); };
  const load = () => (loading ||= (async () => {
    status.textContent = 'Lighting the candles…';
    try {
      const { createLibrary } = await import('./library.js');
      hall = createLibrary({ host: view, topics, words, still, lite, on: {
        hover(label, p) { hover.hidden = !label || touch; if (label) { hover.textContent = label; hover.style.transform = `translate(${Math.min(win.innerWidth - hover.offsetWidth - 12, p.x + 16)}px, ${Math.max(8, p.y - 40)}px)`; } },
        open(entry) { mark(entry.topic); reader.hidden = true; status.textContent = `Walking to “${entry.title}”`; }, opened: read, closed() { reader.hidden = true; reader.replaceChildren(); status.textContent = ''; },
        book: () => openBook(), bell: how => { if (!isOpen()) bell.ring(how); }, nearer: bell.nearer, hush: bell.hush, phone: answer, hungUp() { call.hidden = true; }, walk(topic) { mark(topic); status.textContent = ''; }, arrived,
      } });
      hall.canvas.tabIndex = 0; hall.canvas.setAttribute('role', 'application'); hall.canvas.setAttribute('aria-label', 'The library. Arrow keys walk and turn, Enter opens the book in front of you.');
      hall.canvas.addEventListener('webglcontextlost', () => { hall.run(false); flat('The library stopped drawing. Everything is in this book.'); });
      $('library').library = hall; hold(held); motion.hidden = still; mute.hidden = !bell.able; root.classList.add('is-live'); status.textContent = ''; return hall;
    } catch (error) { console.error(error); flat('The library can’t be drawn here. Everything is in this book.'); return null; }
  })());
  function flat(why = '') { root.classList.add('is-flat'); if (why) { $('close').hidden = true; const way = $('ways').lastElementChild.querySelector('dd'); way.textContent = why; way.closest('.cp-leaf').querySelector('.cp-small')?.remove(); } bell.hush(); mute.hidden = bar.hidden = skip.hidden = reader.hidden = call.hidden = true; openBook(isOpen() || wanted < 0 ? at : wanted); status.textContent = why; }
  function comeIn() { hall.intro(); hall.run(!doc.hidden); if (!inside) { skip.hidden = false; hall.canvas.focus({ preventScroll: true }); } }
  function arrived() { inside = true; skip.hidden = true; bar.hidden = false; if (doc.activeElement === doc.body || doc.activeElement === skip) hall.canvas.focus({ preventScroll: true }); after?.(); after = null; }
  skip.addEventListener('click', () => hall.skip()); view.addEventListener('pointerdown', () => { if (!inside) hall?.skip(); });
  bar.addEventListener('click', e => { const topic = e.target.closest('[data-walk]')?.dataset.walk; if (topic) { hall.walkTo(topic); hall.canvas.focus({ preventScroll: true }); } else if (e.target.closest('[data-great]')) hall.toBook(); else if (e.target.closest('[data-phone]')) { hall.toPhone(); hall.canvas.focus({ preventScroll: true }); } });

  // The telephone outside: each time you pick it up, the next message.
  const calls = [...doc.querySelectorAll('.cp-calls li')]; let line = Math.floor(Math.random() * calls.length);
  function answer() { $('said').replaceChildren(...[...calls[line].children].map(el => el.cloneNode(true))); line = (line + 1) % calls.length; call.hidden = false; $('said').focus({ preventScroll: true }); }
  const hangUp = () => { hall.hangUp(); hall.canvas.focus({ preventScroll: true }); };
  $('again').hidden = calls.length < 2; $('again').addEventListener('click', answer); $('hang').addEventListener('click', hangUp);

  // Its bell. Browsers let a page sound only after a press or a key, so it is silent until the first one. "Mute phone" is remembered.
  const bell = createBell(win); let muted = false; try { muted = win.localStorage.getItem('commonplace-phone') === 'muted'; } catch { /* storage is optional */ }
  const quiet = value => { muted = value; bell.mute(value); mute.textContent = value ? 'Unmute phone' : 'Mute phone'; }; quiet(muted);
  for (const type of ['pointerup', 'click', 'keydown']) win.addEventListener(type, () => bell.unlock(), { capture: true });
  mute.addEventListener('click', () => { quiet(!muted); try { win.localStorage.setItem('commonplace-phone', muted ? 'muted' : 'on'); } catch { /* storage is optional */ } if (!muted) { bell.unlock(); bell.ring({ near: 0.6 }); } });

  // A book from a shelf: the great book's own words, on two pages.
  function read(entry) {
    const leaf = doc.getElementById(entry.id); const left = make(doc, 'div', 'cp-page cp-page--left'); const right = make(doc, 'div', 'cp-page cp-page--right'); const i = order.findIndex(o => o.id === entry.id);
    const title = make(doc, 'h2', '', entry.title); title.id = 'cp-reader-title'; title.tabIndex = -1; left.append(leaf.querySelector('.cp-kind').cloneNode(true), title);
    for (const el of leaf.children) if (el.matches('.cp-person,.cp-source')) left.append(el.cloneNode(true)); else if (!el.matches('.cp-head,.cp-kind,h2')) right.append(el.cloneNode(true));
    const controls = make(doc, 'div', 'cp-shut'); const button = (label, act) => { const b = make(doc, 'button', '', label); b.type = 'button'; b.addEventListener('click', act); controls.append(b); };
    if (order.length > 1) { button('← Previous', () => hall.take(order[(i - 1 + order.length) % order.length].id)); button('Next →', () => hall.take(order[(i + 1) % order.length].id)); }
    button('Put it back', putBack); const pages = make(doc, 'div', 'cp-pages'); pages.append(left, right); reader.replaceChildren(pages, controls); reader.hidden = false; status.textContent = ''; title.focus({ preventScroll: true });
  }
  const putBack = () => { hall.shut(); hall.canvas.focus({ preventScroll: true }); };

  // ---- Keys: the hall's only while it has the focus ----
  const down = new Set(); const KEYS = { ArrowUp: ['ahead', 1], KeyW: ['ahead', 1], ArrowDown: ['ahead', -1], KeyS: ['ahead', -1], ArrowLeft: ['turn', -1], ArrowRight: ['turn', 1], KeyA: ['side', -1], KeyD: ['side', 1], KeyR: ['tilt', 1], KeyF: ['tilt', -1] };
  const press = () => { const now = { ahead: 0, side: 0, turn: 0, tilt: 0 }; for (const code of down) now[KEYS[code][0]] += KEYS[code][1]; if (hall) Object.assign(hall.keys, now); }; const release = () => { if (down.size) { down.clear(); press(); } };
  doc.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isOpen()) { if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); show(at + per()); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); show(at - per()); } else if (e.key === 'Escape' && hall && !root.classList.contains('is-flat')) closeBook(); return; }
    if (!hall) return; if (!inside) { if (['Escape', 'Enter', ' '].includes(e.key) && e.target === hall.canvas) { e.preventDefault(); hall.skip(); } return; }
    if (e.key === 'Escape') { if (!call.hidden) hangUp(); else if (!reader.hidden) putBack(); return; } if (e.target !== hall.canvas) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!hall.take()) status.textContent = 'Nothing to pick up here yet.'; } else if (KEYS[e.code]) { e.preventDefault(); status.textContent = ''; down.add(e.code); press(); }
  });
  win.addEventListener('keyup', e => { if (down.delete(e.code)) press(); }); win.addEventListener('blur', release); view.addEventListener('focusout', release);

  // ---- Motion: the site's own switch (workspace/motion keeps it under this name) ----
  let held = false; try { held = win.localStorage.getItem('motion-held') === '1'; } catch { /* storage is optional */ }
  function hold(value) { held = value; hall?.hold(value); motion.textContent = value ? 'Play motion' : 'Pause motion'; }
  motion.addEventListener('click', () => { hold(!held); try { win.localStorage.setItem('motion-held', held ? '1' : '0'); } catch { /* storage is optional */ } });
  doc.addEventListener('visibilitychange', () => { release(); bell.rest(doc.hidden); hall?.run(!doc.hidden); });

  // ---- Which way in: a link to one entry opens the book at it; a link to a shelf walks there; anything else comes in by the doors ----
  const wanted = leafOf(win.location.hash); const topic = win.location.hash === '#telephone' ? 'telephone' : topics.find(t => `#${t.id}` === win.location.hash)?.id; const goTo = place => (place === 'telephone' ? hall.toPhone() : hall.walkTo(place));
  win.addEventListener('hashchange', () => { const { hash } = win.location; const shelf = hash === '#telephone' ? 'telephone' : topics.find(t => `#${t.id}` === hash)?.id; const to = leafOf(hash); if (shelf && inside && !root.classList.contains('is-flat')) { root.classList.remove('is-reading'); goTo(shelf); } else if (to >= 0) { if (inside) hall.shut(); openBook(to); } });
  if (topic) after = () => goTo(topic);
  if (!able || win.navigator.connection?.saveData) flat(able ? '' : 'Walking around needs WebGL 2, which this browser doesn’t have. Everything is in this book.');
  if (wanted >= 0 && !topic) { openBook(wanted); if (able) load().then(ready => { if (ready && isOpen()) { ready.skipTo(); ready.run(!doc.hidden); spread.focus({ preventScroll: true }); } }); } else if (able && !isOpen()) load().then(ready => ready && comeIn());
}

if (typeof document !== 'undefined') start(document);
