// Only the reader's browser handles the password. A reload asks again.
import { unseal } from './box.js';

// Authenticated HTML can still contain active markup pasted into a draft. Parse in an inert
// template, keep the blog's formatting, and move the checked nodes without reparsing them.
const tags = new Set(('p h1 h2 h3 h4 h5 h6 div span section aside nav header footer figure figcaption ' +
  'ul ol li dl dt dd blockquote q pre code em strong b i u s small sub sup mark cite abbr br hr wbr ' +
  'time a img details summary table caption thead tbody tfoot tr th td').split(' '));
const attributes = new Set(['id', 'class', 'title', 'lang', 'dir', 'role', 'aria-label', 'aria-hidden', 'datetime', 'alt', 'width', 'height', 'loading', 'decoding']);

function allowed(element, name, value, base) {
  if (attributes.has(name)) return true;
  if (element.localName === 'a' && name === 'target') return value === '_blank';
  // The climb chart uses inline percentage heights.
  if (name === 'style') return /^\s*height\s*:\s*\d+(?:\.\d+)?%\s*;?\s*$/i.test(value);
  try {
    if (element.localName === 'a' && name === 'href') {
      return ['https:', 'http:', 'mailto:'].includes(new URL(value, base).protocol);
    }
    if (element.localName === 'img' && name === 'src') {
      const url = new URL(value, base);
      return ['https:', 'http:'].includes(url.protocol) && url.origin === base.origin;
    }
  } catch { return false; }
  return false;
}

// Heading IDs are sealed too. Keep fragment navigation out of the address bar and history,
// including when a reader copies a contents link or opens it in another tab.
function keepSectionLocal(link, base) {
  const href = link.getAttribute('href');
  if (!href) return;
  const url = new URL(href, base);
  if (!url.hash || url.origin !== base.origin || url.pathname !== base.pathname || url.search !== base.search) return;
  link.setAttribute('href', '#');
  let id = url.hash.slice(1);
  try { id = decodeURIComponent(id); } catch { /* A literal percent may be part of the ID. */ }
  link.addEventListener('click', event => {
    event.preventDefault();
    const heading = link.ownerDocument.getElementById(id);
    if (!heading?.closest('.blog-body')) return;
    heading.scrollIntoView();
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  });
}

export function cleanFragment(fragment, base) {
  for (const element of fragment.querySelectorAll('*')) {
    if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !tags.has(element.localName) || element.hasAttribute('is')) {
      element.remove();
      continue;
    }
    for (const { name, value } of [...element.attributes]) {
      if (!allowed(element, name, value, base)) element.removeAttribute(name);
    }
    if (element.localName === 'a') {
      element.setAttribute('rel', 'noopener noreferrer');
      keepSectionLocal(element, base);
    }
  }
  return fragment;
}

function fragmentOf(doc, html) {
  const template = doc.createElement('template');
  template.innerHTML = html;
  return cleanFragment(template.content, new URL(doc.location.href));
}

export function attachUnlock(doc) {
  const form = doc.querySelector('[data-post-lock]');
  if (!form) return;
  const box = doc.getElementById('post-sealed');
  const input = form.querySelector('#post-password');
  const error = form.querySelector('.post-lock-error');
  const button = form.querySelector('button');
  let failures = 0;
  const enable = () => {
    input.disabled = button.disabled = false;
    button.textContent = 'Unlock';
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const password = input.value;
    input.value = '';
    error.hidden = true;
    input.disabled = button.disabled = true;
    button.textContent = 'Unlocking…';
    try {
      // The route, independent of the JSON, determines which post the reader requested.
      const slug = /^\/blog\/([^/]+)(?:\/(?:index\.html)?)?$/.exec(doc.location.pathname)?.[1];
      const { body, toc } = await unseal(JSON.parse(box.textContent), password, slug);
      const article = form.closest('.blog-body');
      const layout = form.closest('.post-layout');
      const content = fragmentOf(doc, body);
      const contents = toc && fragmentOf(doc, toc);
      article.replaceChildren(content);
      if (contents) {
        layout.prepend(contents);
        layout.classList.add('post-layout--toc');
      }
      layout.removeAttribute('data-locked');
      doc.defaultView.dispatchEvent(new Event('resize'));
      const first = article.querySelector('h2, h3, p');
      if (first) { first.setAttribute('tabindex', '-1'); first.focus({ preventScroll: true }); }
    } catch {
      error.hidden = false;
      // Slows casual retries on this page only. Downloaded boxes have no rate limit.
      failures++;
      const delay = failures < 3 ? 0 : Math.min(30000, 1000 * 2 ** (failures - 3));
      const retry = () => { enable(); input.focus(); };
      if (delay) {
        button.textContent = 'Unlock';
        doc.defaultView.setTimeout(retry, delay);
      } else retry();
    }
  });
  // If the module or handler setup fails, neither native control is usable.
  enable();
}

if (typeof document !== 'undefined') attachUnlock(document);
