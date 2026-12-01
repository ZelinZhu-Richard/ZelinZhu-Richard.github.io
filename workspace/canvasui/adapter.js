// Canvas UI on the instrument pages: a thin adapter around two vendored components (vendor/README.md).
// - Ripple: a press on one of the page's controls sends a ring of aurora light out from the press point.
// - Glass: a small clear lens, like a loupe, follows a fine pointer over the publication plate.
// Both run in overlay mode only: a transparent canvas over the page, pointer-events none, hidden from assistive
// technology. The page's HTML is never moved or changed, so whatever happens here, the page underneath is
// correct. Each effect mounts lazily, is skipped under prefers-reduced-motion and without WebGL 2, pauses when
// off screen or in a background tab (the components do this themselves), and removes its canvas on any failure
// or a lost context. motion.js imports this file after the page has loaded.

// The site's tokens (site/DESIGN.md), as the components take them.
export const TOKENS = { ink: '#ece9e1', aurora: '#39f0a6', violet: '#7a4dff', night: '#0c0b19' };
export const rgb01 = hex => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Not a #rrggbb colour: ${hex}`);
  return [0, 2, 4].map(i => +(parseInt(m[1].slice(i, i + 2), 16) / 255).toFixed(4));
};
// The controls a press ripples from: the page's primary links and buttons.
export const PRESSABLE = '.readout a,.plate-links a,.cite>summary,.copy-button,.ledger li,.chapter-more a,.stack-link a,.page-scale a';
// Ripple: small, quick and quiet. Overlay mode draws only the light on the crests (in aurora) and a faint shade.
export const RIPPLE = { amplitude: 0.32, speed: 0.6, wavelength: 44, rings: 2, decay: 2.4, refraction: 0, dispersion: 0, shine: 0.55, trigger: 'none', interval: 0, tint: rgb01(TOKENS.aurora) };
// Glass: a clear lens with a bright rim, no zoom (overlay mode cannot magnify the HTML), no frosting.
export const GLASS = { shape: 'circle', size: 58, ior: 1.3, edge: 0.62, bevel: 3, depth: 120, aberration: 0, blur: 0, reflection: 0, shine: 0.9, zoom: 1, targets: '[data-glass-target]', follow: 0.3 };

// Whether the effects may run here at all.
export function eligible({ webgl2 = false, reduced = false, saveData = false } = {}) {
  return webgl2 && !reduced && !saveData;
}

function overlay(doc, className) {
  const canvas = doc.createElement('canvas');
  canvas.className = className;
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}
// Mount one effect: create(), then keep the canvas only while it works.
function mount(canvas, create, onGone = () => {}) {
  let instance = null;
  const remove = () => {
    try { instance?.destroy(); } catch { /* already gone */ }
    instance = null;
    canvas.remove();
    onGone();
  };
  try { instance = create(); } catch { instance = null; }
  if (!instance) { remove(); return null; }
  canvas.addEventListener('webglcontextlost', remove, { once: true });
  return { instance, remove };
}

export async function mountCanvasUi({ root = document } = {}) {
  const win = root.defaultView;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!eligible({ webgl2: 'WebGL2RenderingContext' in win, reduced, saveData: Boolean(win.navigator.connection?.saveData) })) return [];
  const mounted = [];

  // Ripple: one canvas over the window, created now and idle until a press.
  const { createRipple } = await import('./vendor/ripple.js');
  const rippleCanvas = overlay(root, 'cui-ripple');
  root.body.append(rippleCanvas);
  // The components draw from a source canvas; in overlay mode it is never put on the page.
  const ripple = mount(rippleCanvas, () => createRipple({ source: root.createElement('canvas'), content: root.body, output: rippleCanvas }, RIPPLE));
  if (ripple) {
    const press = event => {
      if (event.button > 0 || !event.target.closest?.(PRESSABLE)) return;
      ripple.instance.splash(event.clientX, event.clientY, event.pointerType === 'mouse' ? 1 : 0.8);
    };
    root.addEventListener('pointerdown', press, { passive: true });
    mounted.push({ name: 'ripple', remove() { root.removeEventListener('pointerdown', press); ripple.remove(); } });
  }

  // Glass: over the publication plate, for a mouse or pen only, mounted when the plate comes near the window
  // (its script is not even fetched before that).
  const plate = root.querySelector('.plate');
  if (plate && win.matchMedia('(hover: hover) and (pointer: fine)').matches && 'IntersectionObserver' in win) {
    const io = new win.IntersectionObserver(async entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      io.disconnect();
      try {
        const { createGlass } = await import('./vendor/glass.js');
        const glassCanvas = overlay(root, 'cui-glass');
        plate.append(glassCanvas);
        const glass = mount(glassCanvas, () => createGlass({ source: root.createElement('canvas'), content: plate, output: glassCanvas }, GLASS), () => plate.classList.remove('has-lens'));
        if (glass) {
          plate.classList.add('has-lens');
          mounted.push({ name: 'glass', remove: glass.remove });
        }
      } catch { /* the plate is complete without it */ }
    }, { rootMargin: '300px 0px' });
    io.observe(plate);
  }
  return mounted;
}
