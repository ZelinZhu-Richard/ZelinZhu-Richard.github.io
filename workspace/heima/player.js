// Puts the film on a canvas in the page: in a worker where the browser can, on the page's own thread where it cannot.

/**
 * @param {HTMLCanvasElement} canvas it may be replaced by a fresh one if the worker cannot draw on it
 * @param {{ base: string, loop?: boolean, still?: boolean }} options
 * @param {(event: { type: string, name?: string }) => void} say 'ready', 'cue', 'end', 'held', or 'error' when nothing can draw it
 */
export function createPlayer(canvas, options, say) {
  let target = null;                                  // what takes the calls once it is there
  let gone = false;
  const waiting = [];
  const send = (call, ...args) => { if (gone) return; if (target) target(call, args); else waiting.push([call, args]); };
  const box = () => [canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, devicePixelRatio || 1];
  const start = () => { const [width, height, ratio] = box(); return { ...options, width, height, ratio }; };
  const flush = () => { for (const [call, args] of waiting.splice(0)) target(call, args); };

  async function here() {
    try {
      const { startLoop } = await import('./loop.js');
      const loop = await startLoop(canvas, start(), event => { if (!gone) say(event); });
      if (gone) { loop.dispose(); return; }
      target = (call, args) => loop[call](...args);
      flush();
    } catch (error) {
      if (!gone) say({ type: 'error', message: String(error?.message || error) });
    }
  }

  function away() {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    let drawn = false;
    const fail = () => {
      if (gone) return;
      worker.terminate();
      target = null;
      if (drawn) { say({ type: 'error', message: 'the worker stopped' }); return; }
      const fresh = canvas.cloneNode(false);          // the first canvas belongs to the worker now
      canvas.replaceWith(fresh);
      canvas = fresh;
      here();
    };
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (gone) return;
      if (data.type === 'error') fail();
      else { if (data.type === 'ready') drawn = true; say(data); }
    };
    const surface = canvas.transferControlToOffscreen();
    worker.postMessage({ call: 'start', args: [surface, start()] }, [surface]);
    target = (call, args) => { worker.postMessage({ call, args }); if (call === 'dispose') setTimeout(() => worker.terminate(), 100); };
    flush();
  }

  const fits = () => send('resize', ...box());
  const observer = new ResizeObserver(fits);
  if (typeof Worker === 'function' && typeof canvas.transferControlToOffscreen === 'function') away(); else here();
  observer.observe(canvas.parentElement);
  return {
    pause: () => send('pause'),
    play: () => send('play'),
    restart: () => send('restart'),
    dispose() { observer.disconnect(); send('dispose'); gone = true; },
  };
}
