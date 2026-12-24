// /blog/commonplace/ in the browser: the catalogue's filter, and everything round the library that is not its picture
// (library.js): when it loads, the way in and out, the buttons, the keys, and the open book's words, which are the
// catalogue's own. Without WebGL 2 the still picture stays and the catalogue is the page.

/** Does an entry belong in what was asked for? entry: { kind, person, words }. */
export function matches(entry, { q = '', kind = '', person = '' } = {}) {
  if ((kind && entry.kind !== kind) || (person && entry.person !== person)) return false;
  const words = entry.words.toLowerCase().replace(/[’‘]/g, "'");
  return q.toLowerCase().replace(/[’‘]/g, "'").split(/\s+/).filter(Boolean).every(part => words.includes(part));
}

function catalogue(doc) {
  const form = doc.querySelector('[data-filter]'); const found = doc.querySelector('[data-found]');
  const shelves = [...doc.querySelectorAll('.cp-shelf')].map(section => ({ section, rows: [...section.querySelectorAll('.cp-entry')].map(row => ({ row, kind: row.dataset.kind, person: row.dataset.person || '', words: `${row.textContent} ${section.querySelector('h2').textContent}` })) }));
  const apply = () => {
    const ask = { q: form.elements.q.value, kind: form.elements.kind.value, person: form.elements.person.value }; let n = 0;
    for (const { section, rows } of shelves) { let any = false; for (const r of rows) { const show = matches(r, ask); r.row.hidden = !show; if (show) { any = true; n += 1; } } section.hidden = !any; }
    const asked = ask.q.trim() || ask.kind || ask.person;
    found.textContent = !asked ? '' : n ? `${n} ${n === 1 ? 'book' : 'books'}` : 'No book has that. Try fewer words.';
  };
  form.hidden = false; form.addEventListener('input', apply); form.addEventListener('submit', e => e.preventDefault());
  // A link to one book shows it even while a filter would hide it.
  const land = () => { const row = doc.getElementById(decodeURIComponent(doc.location.hash.slice(1))); if (row?.closest('[hidden]') && row.matches('.cp-entry,.cp-shelf')) { form.reset(); apply(); row.scrollIntoView(); } };
  doc.defaultView.addEventListener('hashchange', land); apply(); land();
}

const readTopics = doc => [...doc.querySelectorAll('.cp-shelf')].map(section => ({
  id: section.id, name: section.querySelector('h2').lastChild.textContent.trim(),
  entries: [...section.querySelectorAll('.cp-entry')].map(row => ({ id: row.id, title: row.querySelector('h3').textContent, person: row.dataset.person || '', kind: row.dataset.kind, topic: section.id })),
}));

async function library(doc, stage) {
  const win = doc.defaultView; const root = doc.documentElement; const $ = name => stage.querySelector(`[data-${name}]`);
  const [view, hover, gate, enter, status, bar, full, help, reader] = ['view', 'hover', 'gate', 'enter', 'status', 'bar', 'full', 'help', 'reader'].map($);
  const probe = doc.createElement('canvas').getContext('webgl2'); if (!probe) return; probe.getExtension('WEBGL_lose_context')?.loseContext();
  const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches; const touch = win.matchMedia('(pointer: coarse)').matches; const lite = touch || win.innerWidth < 760 || (win.navigator.hardwareConcurrency || 8) <= 4;
  const topics = readTopics(doc); const order = topics.flatMap(t => t.entries);
  let hall = null; let loading = null; let seen = false; let inside = false; let reading = null;

  const alive = () => hall?.run((seen || doc.fullscreenElement === stage) && !doc.hidden);
  const load = () => (loading ||= (async () => {
    status.textContent = 'Lighting the candles…';
    try {
      const { createLibrary } = await import('./library.js');
      hall = createLibrary({ host: view, topics, still, lite, on: {
        hover(entry, at) { hover.hidden = !entry || touch; if (entry) { hover.textContent = entry.person ? `${entry.title} · ${entry.person}` : entry.title; const r = stage.getBoundingClientRect(); hover.style.transform = `translate(${Math.min(r.width - hover.offsetWidth - 12, at.x - r.left + 16)}px, ${Math.max(8, at.y - r.top - 40)}px)`; } },
        open(entry) { help.classList.add('is-used'); mark(entry.topic); if (!reader.hidden) reader.hidden = true; status.textContent = `Walking to “${entry.title}”`; },
        opened: read, closed() { reader.hidden = true; reader.replaceChildren(); reading = null; }, walk: mark,
      } });
      hall.hold(root.classList.contains('motion-held')); stage.library = hall; stage.classList.add('is-live'); status.textContent = ''; alive(); return hall;
    } catch (error) { console.error(error); stage.classList.add('is-still'); gate.hidden = true; status.textContent = 'The library can’t be drawn here. Every book is in the catalogue below.'; return null; }
  })());
  const mark = topic => { if (inside) help.classList.add('is-used'); for (const b of bar.querySelectorAll('[data-walk]')) b.toggleAttribute('data-here', b.dataset.walk === topic); };

  // The open book: the catalogue's own words on two pages.
  const make = (tag, className, text) => { const el = doc.createElement(tag); if (className) el.className = className; if (text) el.textContent = text; return el; };
  function read(entry) {
    const words = doc.getElementById(entry.id).querySelector('.cp-words'); const left = make('div', 'cp-page cp-page--left'); const right = make('div', 'cp-page cp-page--right'); const at = order.indexOf(entry);
    const title = make('h2', '', entry.title); title.id = 'cp-reader-title'; title.tabIndex = -1;
    left.append(make('p', 'cp-kind', doc.getElementById(entry.id).querySelector('.cp-kind').textContent), title);
    for (const el of words.children) if (el.matches('.cp-person,.cp-source')) left.append(el.cloneNode(true)); else if (el.tagName !== 'H3') right.append(el.cloneNode(true));
    const controls = make('div', 'cp-turn'); const button = (label, act) => { const b = make('button', '', label); b.type = 'button'; b.addEventListener('click', act); controls.append(b); return b; };
    if (order.length > 1) { button('← Previous', () => hall.take(order[(at - 1 + order.length) % order.length].id)); button('Next →', () => hall.take(order[(at + 1) % order.length].id)); }
    button('Put it back', () => close()); const pages = make('div', 'cp-pages'); pages.append(left, right);
    reader.replaceChildren(pages, controls); reader.hidden = false; reading = entry; status.textContent = ''; title.focus({ preventScroll: true });
  }
  const close = () => { hall.shut(); hall.canvas.focus({ preventScroll: true }); };

  // In and out. Inside, a drag looks around; outside, the page scrolls over the picture as it does anywhere.
  async function go() {
    enter.disabled = true; const ready = await load(); enter.disabled = false; if (!ready || inside) return;
    inside = true; stage.classList.add('is-inside'); gate.hidden = true; bar.hidden = false; full.hidden = !stage.requestFullscreen; help.hidden = false;
    help.textContent = touch ? 'Drag to look. Tap the floor to walk, or a book to read it.' : 'Drag to look. Click the floor or use W A S D to walk. Click a book to read it.';
    ready.canvas.tabIndex = 0; ready.canvas.setAttribute('role', 'application'); ready.canvas.setAttribute('aria-label', 'The library. Arrow keys walk and turn, Enter opens the book in front of you, Escape steps out.'); ready.enter(); ready.canvas.focus({ preventScroll: true });
    stage.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  }
  function leave() { if (!inside) return; inside = false; if (doc.fullscreenElement) doc.exitFullscreen(); hall.leave(); stage.classList.remove('is-inside'); gate.hidden = false; bar.hidden = help.hidden = hover.hidden = true; hall.canvas.tabIndex = -1; mark(null); enter.focus({ preventScroll: true }); }
  enter.addEventListener('click', go); gate.hidden = false;
  const out = make('button', 'cp-out', 'Step out'); out.type = 'button'; out.addEventListener('click', leave); bar.append(out);
  bar.addEventListener('click', e => { const topic = e.target.closest('[data-walk]')?.dataset.walk; if (topic) { hall.walkTo(topic); hall.canvas.focus({ preventScroll: true }); } });
  full.addEventListener('click', () => (doc.fullscreenElement ? doc.exitFullscreen() : stage.requestFullscreen().catch(() => {})));
  doc.addEventListener('fullscreenchange', () => { full.textContent = doc.fullscreenElement === stage ? 'Leave full screen' : 'Full screen'; alive(); });

  // Keys, only while the hall itself has the focus, so the page's own keys are left alone.
  const down = new Set(); const KEYS = { ArrowUp: ['ahead', 1], KeyW: ['ahead', 1], ArrowDown: ['ahead', -1], KeyS: ['ahead', -1], ArrowLeft: ['turn', -1], ArrowRight: ['turn', 1], KeyA: ['side', -1], KeyD: ['side', 1], KeyR: ['tilt', 1], KeyF: ['tilt', -1] };
  const press = () => { const now = { ahead: 0, side: 0, turn: 0, tilt: 0 }; for (const code of down) now[KEYS[code][0]] += KEYS[code][1]; Object.assign(hall.keys, now); };
  stage.addEventListener('keydown', e => {
    if (!inside) return;
    if (e.key === 'Escape') { e.preventDefault(); if (reading || !reader.hidden) close(); else leave(); return; }
    if (e.target !== hall.canvas || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!hall.take()) status.textContent = 'No book in front of you yet.'; } else if (KEYS[e.code]) { e.preventDefault(); help.classList.add('is-used'); down.add(e.code); press(); }
  });
  win.addEventListener('keyup', e => { if (down.delete(e.code)) press(); }); win.addEventListener('blur', () => { if (down.size) { down.clear(); press(); } });
  view.addEventListener('focusout', () => { if (down.size) { down.clear(); press(); } });

  doc.addEventListener('motion-held', e => hall?.hold(e.detail.held)); doc.addEventListener('visibilitychange', alive);
  // Building the hall takes about half a second, so the page's opening plays first.
  const settled = new Promise(done => { const soon = () => win.setTimeout(done, 1400); if (doc.readyState === 'complete') soon(); else win.addEventListener('load', soon, { once: true }); });
  new win.IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting; alive();
    // On a computer the hall is lit as you reach it; a phone, or someone who asked for less, waits for the button.
    if (seen && !lite && !still && !win.navigator.connection?.saveData) settled.then(load);
  }, { rootMargin: '120px' }).observe(stage);
}

if (typeof document !== 'undefined') {
  catalogue(document);
  const stage = document.querySelector('[data-library]'); if (stage) library(document, stage);
}
