// The ocean engine is loaded only where it will run: a page that opts out (body[data-ambient-background="off"], every
// page on the instrument look) or draws its own sky (the homepage) fetches none of it.
const loadEngine = () => import('./vendor/index.js').then(module => module.OceanEngine);

const canvas = document.querySelector('#ascii-sharks-background');
const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
const storageKey = 'portfolio.sharks.paused';
let engine;
let paused = false;
let observer;
let generation = 0;

try { paused = localStorage.getItem(storageKey) === 'true'; } catch { /* Storage is optional. */ }

const button = document.createElement('button');
button.type = 'button';
button.className = 'sharks-toggle';
button.hidden = true;
button.setAttribute('aria-controls', 'ascii-sharks-background');
const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
icon.setAttribute('viewBox', '0 0 12 12');
icon.setAttribute('aria-hidden', 'true');
const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
icon.append(path);
const label = document.createElement('span');
button.append(icon, label);

function mediaActive() {
  return [...document.querySelectorAll('video')].some(video =>
    !video.paused && !video.ended ||
    video.srcObject?.getTracks?.().some(track => track.readyState === 'live')
  );
}

function sync() {
  if (!engine) return;
  const busy = mediaActive();
  if (paused || document.hidden || busy) engine.pause();
  else engine.resume();
  label.textContent = paused ? 'Play sharks' : 'Pause sharks';
  path.setAttribute('d', paused ? 'M3 1.5 10 6 3 10.5Z' : 'M2 1h3v10H2zm5 0h3v10H7z');
  button.hidden = preference.matches || busy;
}

// The homepage and Contact page (html[data-home], workspace/home) have their own sky: no ocean there.
const ownSky = () => !!document.documentElement?.hasAttribute?.('data-home');

const optedOut = () => !canvas || ownSky() || document.body.dataset.ambientBackground === 'off';

async function start() {
  if (engine || optedOut()) return;
  const run = ++generation;
  let OceanEngine;
  try { OceanEngine = await loadEngine(); } catch (error) { console.warn('ASCII shark background unavailable:', error); return; }
  // A pagehide (or another start) while the engine was loading: this start is stale.
  if (run !== generation || engine) return;
  try {
    const mobile = window.innerWidth < 700;
    engine = new OceanEngine(canvas, mobile ? [
      { kind: 'hammerhead', size: .85 }, { kind: 'classic', size: .65 },
    ] : [
      { kind: 'hammerhead', size: 1 }, { kind: 'classic', size: .78 },
      { kind: 'mako', size: .65 },
    ], mobile ? 85 : 150);
    document.body.append(button);
    sync();
    observer = new MutationObserver(sync);
    // Camera tools change their visible state when streams start/stop.
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-state', 'class'] });
  } catch (error) {
    engine?.destroy();
    engine = undefined;
    button.remove();
    // Canvas availability never gates navigation or page content.
    console.warn('ASCII shark background unavailable:', error);
  }
}

function stop() {
  generation++;
  observer?.disconnect();
  engine?.destroy();
  engine = undefined;
  button.remove();
}

button.addEventListener('click', () => {
  paused = !paused;
  try { localStorage.setItem(storageKey, String(paused)); } catch { /* Storage is optional. */ }
  sync();
});
document.addEventListener('visibilitychange', sync);
for (const event of ['play', 'pause', 'ended', 'loadedmetadata', 'emptied']) {
  document.addEventListener(event, sync, true);
}
preference.addEventListener('change', sync);
window.addEventListener('pagehide', stop);
window.addEventListener('pageshow', start);
start();
