// A locked post's page (workspace/blog/seal.mjs): decrypts the sealed box in #post-sealed with the password typed in
// the form, then puts the post and its contents where the form was. Nothing is stored: a reload asks again.
const form = document.querySelector('[data-post-lock]');
const box = document.getElementById('post-sealed');

const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function open(sealed, password) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: sealed.hash, salt: bytes(sealed.salt), iterations: sealed.rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(sealed.iv) }, key, bytes(sealed.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

if (form && box) {
  const sealed = JSON.parse(box.textContent);
  const error = form.querySelector('.post-lock-error');
  const button = form.querySelector('button');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    error.hidden = true;
    button.disabled = true;
    button.textContent = 'Unlocking…';
    try {
      const { body, toc } = await open(sealed, form.elements.password.value);
      const layout = form.closest('.post-layout');
      const article = form.closest('.blog-body');
      if (toc) {
        layout.classList.add('post-layout--toc');
        layout.insertAdjacentHTML('afterbegin', toc);
      }
      article.innerHTML = body;
      layout.removeAttribute('data-locked');
      // The line down the page and anything else laid out from the page's size measure again.
      window.dispatchEvent(new Event('resize'));
      const first = article.querySelector('h2, h3, p');
      if (first) { first.setAttribute('tabindex', '-1'); first.focus({ preventScroll: true }); }
    } catch {
      error.hidden = false;
      button.disabled = false;
      button.textContent = 'Unlock';
      form.elements.password.select();
    }
  });
}
