/* Draft 02 uses fixed HTML and CSS. This script only switches languages,
 * handles a failed stock photo, and submits quote requests. No libraries needed.
 */
const params = new URLSearchParams(location.search);
// Only these two language values are used; other URL values become English.
let language = params.get('lang') === 'es' ? 'es' : 'en';
const languageButton = document.querySelector('#language');
const form = document.querySelector('#quote-form');
const status = document.querySelector('#form-status');

// Support only the tiny bit of formatting used by our copy. Everything else,
// including HTML-looking input, becomes a text node rather than executable HTML.
// This avoids innerHTML and does not rely on a browser-specific sanitizer API.
function renderCopy(element, copy) {
  const fragment = document.createDocumentFragment();
  const stack = [fragment];
  // Exact tokens only: tags with attributes, scripts, and other tags are just text.
  const parts = copy.split(/(<br>|<em>|<\/em>|<i>|<\/i>)/g);
  parts.forEach(part => {
    const parent = stack[stack.length - 1];
    if (part === '<br>') {
      parent.append(document.createElement('br'));
    } else if (part === '<em>' || part === '<i>') {
      const child = document.createElement(part === '<em>' ? 'em' : 'i');
      parent.append(child);
      stack.push(child);
    } else if (part === '</em>' || part === '</i>') {
      // Only close the matching formatting element; ignore a stray closing tag.
      if (stack.length > 1 && parent.localName === part.slice(2, -1)) stack.pop();
    } else {
      parent.append(document.createTextNode(part));
    }
  });
  element.replaceChildren(fragment);
}

// Keep language in the link, never names, email addresses, or form messages.
function updateLanguageUrl() {
  const url = new URL(location.href);
  url.searchParams.delete('design'); // Old comparison links open the current draft.
  url.searchParams.set('lang', language);
  try {
    history.replaceState(null, '', url);
  } catch (error) {
    // Some file:// viewers block history changes; the page can still work.
    if (error.name !== 'SecurityError') throw error;
  }
}

function translate() {
  // Let screen readers know which pronunciation to use.
  document.documentElement.lang = language === 'es' ? 'es-MX' : 'en';
  document.querySelectorAll('[data-en]').forEach(element => {
    renderCopy(element, element.dataset[language] ?? element.dataset.en);
  });
  // Accessible names and photo descriptions change with the visible wording.
  document.querySelectorAll('[data-en-label]').forEach(element => {
    element.setAttribute('aria-label', element.dataset[`${language}Label`]);
  });
  document.querySelectorAll('[data-en-alt]').forEach(element => {
    element.setAttribute('alt', element.dataset[`${language}Alt`]);
  });
  // Use full language names so first-time visitors do not have to decode ES/EN.
  languageButton.textContent = language === 'en' ? 'Ver en español' : 'View in English';
  languageButton.lang = language === 'en' ? 'es-MX' : 'en';
  languageButton.setAttribute('aria-label', language === 'en' ? 'Ver esta página en español' : 'View this page in English');
  const prompt = document.querySelector('#language-prompt');
  prompt.textContent = language === 'en' ? '¿Prefieres español?' : 'Prefer English?';
  prompt.lang = language === 'en' ? 'es-MX' : 'en';
  status.textContent = '';
  updateLanguageUrl();
}

// Use an external listener, so the CSP can block all inline event handlers.
const photo = document.querySelector('.photo img');
function showPhotoFallback() {
  photo.hidden = true; // The CSS illustration is already underneath the photo.
}
photo.addEventListener('error', showPhotoFallback);
// A cached failure might happen before this deferred script starts listening.
if (photo.complete && photo.naturalWidth === 0) showPhotoFallback();

languageButton.addEventListener('click', () => {
  language = language === 'en' ? 'es' : 'en';
  translate();
});

// Service links still jump to the form without JS. With JS, save a little typing
// by choosing the matching service. Never clear anything the visitor has entered.
document.querySelectorAll('[data-service]').forEach(link => {
  link.addEventListener('click', () => {
    const select = form.querySelector('select');
    if (select.disabled) return; // Leave an in-flight request alone.
    select.value = link.dataset.service;
    status.textContent = '';
  });
});

// Disable repeat clicks while Formspree processes this submission.
let submitting = false;
const submitButton = form.querySelector('[type="submit"]');

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting || !form.reportValidity()) return;
  const data = new FormData(form);
  const payload = {
    name: String(data.get('name') || '').trim(),
    email: String(data.get('email') || '').trim(),
    service: String(data.get('service') || ''),
    message: String(data.get('message') || '').trim(),
    website: String(data.get('website') || ''),
    language
  };
  // This local trap is only a small extra filter; provider spam protection still matters.
  if (payload.website) {
    status.textContent = language === 'en'
      ? 'We could not send your request. Please call or email us.'
      : 'No pudimos enviar tu solicitud. Llámanos o escríbenos por correo.';
    return;
  }
  if (!payload.name || !payload.message) {
    status.textContent = language === 'en'
      ? 'Please enter your name and tell us what you need cleaned.'
      : 'Escribe tu nombre y cuéntanos qué necesitas limpiar.';
    return;
  }
  const fields = form.querySelectorAll('input, select, textarea, button');
  try {
    submitting = true;
    form.setAttribute('aria-busy', 'true');
    // Prevent edits and duplicate clicks while this particular request is in flight.
    fields.forEach(field => { field.disabled = true; });
    submitButton.textContent = language === 'en' ? 'Sending…' : 'Enviando…';
    status.textContent = '';
    // Submit straight to our public Formspree endpoint. No Gmail credentials.
    // Only the site's origin is shared, for Formspree's domain restriction setting.
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      referrerPolicy: 'strict-origin-when-cross-origin',
      body: JSON.stringify({
        name: payload.name, email: payload.email,
        service: form.querySelector('select').selectedOptions[0].textContent,
        message: payload.message, language: payload.language,
        _subject: language === 'es' ? 'Solicitud de cotización — Go Pro' : 'Cleaning quote request — Go Pro'
      }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      const messages = {
        400: ['Please check the form and try again.', 'Revisa el formulario e inténtalo de nuevo.'],
        403: ['We could not send your request. Please call or email us.', 'No pudimos enviar tu solicitud. Llámanos o escríbenos por correo.'],
        429: ['Too many requests right now. Please call or email us.', 'Recibimos demasiadas solicitudes. Inténtalo más tarde o llámanos.'],
        503: ['Online requests are not ready yet. Please call or email us.', 'Por ahora no podemos recibir solicitudes en línea. Llámanos o escríbenos por correo.']
      };
      const message = messages[response.status] || ['We could not send your request. Please try again or call us.', 'No pudimos enviar tu solicitud. Inténtalo de nuevo o llámanos.'];
      // Keep the provider's reason visible instead of hiding every 400 error.
      // textContent keeps this external text harmless; never render it as HTML.
      // Formspree returns validation details in an errors array.
      const providerReason = Array.isArray(result.errors)
        ? result.errors.map(error => error.message).filter(value => typeof value === 'string').join(' ')
        : result.error ?? result.message;
      const reason = typeof providerReason === 'string' ? providerReason.trim().slice(0, 300) : '';
      status.textContent = message[language === 'es' ? 1 : 0]
        + (reason ? ` ${language === 'es' ? 'Detalle' : 'Details'}: ${reason}` : '');
      return;
    }
    // Only clear visitor input after Formspree confirms acceptance.
    form.reset();
    status.textContent = language === 'en'
      ? 'Your quote request has been sent. Thank you! We’ll contact you to discuss the details.'
      : '¡Listo! Tu solicitud se envió. Nos pondremos en contacto contigo para revisar los detalles.';
  } catch {
    // A connection error is not a success. Leave values intact so retrying is easy.
    status.textContent = language === 'en'
      ? 'We could not confirm your request was sent. Please retry, or contact us by phone or email.'
      : 'No pudimos confirmar si se envió tu solicitud. Inténtalo de nuevo o llámanos.';
  } finally {
    submitting = false;
    form.removeAttribute('aria-busy');
    fields.forEach(field => { field.disabled = false; });
    submitButton.textContent = submitButton.dataset[language];
  }
});

// Enable controls only after their listeners exist. Direct contact links work
// even if this script fails or JavaScript is disabled.
translate();
languageButton.disabled = false;
form.querySelector('[type="submit"]').disabled = false;
