/* Test actual frontend submission logic without launching a browser or sending mail. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';

const source = readFileSync(new URL('../Draft/concepts/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../Draft/concepts/index.html', import.meta.url), 'utf8');
function element() {
  return {
    dataset: {}, disabled: true, textContent: '', listeners: {},
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; },
    addEventListener(key, fn) { this.listeners[key] = fn; }
  };
}
function page(language, fetcher) {
  const button = element(), form = element(), status = element(), photo = element(), prompt = element(), submit = element();
  submit.dataset = { en: 'Send quote request', es: 'Enviar solicitud de cotización' };
  const fields = [element(), element(), element(), element(), element(), submit];
  fields.forEach(field => { field.disabled = false; });
  const values = {
    name: 'Aldo', email: 'aldo@example.com', service: 'deep-cleaning', website: '',
    message: language === 'es' ? 'SOLO PRUEBA — Aldo. Una oficina pequeña. ¡Gracias!' : 'TEST ONLY — Aldo. A small office.'
  };
  form.action = 'https://formspree.io/f/xyejgagb';
  form.reportValidity = () => true;
  form.querySelectorAll = () => fields;
  const select = { disabled: false, value: 'deep-cleaning', selectedOptions: [{ textContent: language === 'es' ? 'Limpieza profunda' : 'Deep cleaning' }] };
  const serviceLink = element();
  serviceLink.dataset.service = 'windows-glass';
  form.querySelector = selector => selector === 'select' ? select : submit;
  form.resetCount = 0;
  form.reset = () => { form.resetCount++; };
  const nodes = { '#language': button, '#quote-form': form, '#form-status': status, '.photo img': photo, '#language-prompt': prompt };
  const document = { documentElement: {}, querySelector: key => nodes[key], querySelectorAll: selector => selector === '[data-service]' ? [serviceLink] : [] };
  const context = {
    document, URL, URLSearchParams, AbortSignal, crypto: { randomUUID },
    location: { search: `?lang=${language}`, href: `https://coop.example.com/?lang=${language}` },
    history: { replaceState() {} },
    FormData: class { get(name) { return values[name]; } }, fetch: fetcher
  };
  vm.runInNewContext(source, context);
  return { form, status, submit, values, button, fields, select, serviceLink, submitForm: () => form.listeners.submit({ preventDefault() {} }) };
}

for (const language of ['en', 'es']) {
  test(`Aldo submits ${language} directly; success clears the form and restores controls`, async () => {
    let sent;
    const app = page(language, async (url, options) => {
      sent = { url, options };
      return { ok: true, json: async () => ({ ok: true }) };
    });
    await app.submitForm();
    const payload = JSON.parse(sent.options.body);
    assert.equal(sent.url, 'https://formspree.io/f/xyejgagb');
    assert.equal(sent.options.method, 'POST');
    assert.equal(payload.name, 'Aldo');
    assert.equal(payload.language, language);
    assert.equal(Object.hasOwn(payload, 'access_key'), false);
    assert.equal(sent.options.referrerPolicy, 'strict-origin-when-cross-origin');
    assert.equal(payload.service, language === 'es' ? 'Limpieza profunda' : 'Deep cleaning');
    assert.equal(app.form.resetCount, 1);
    assert.equal(app.fields.every(field => !field.disabled), true);
    assert.match(app.status.textContent, language === 'es' ? /solicitud.*se envió/ : /request has been sent/);
    assert.equal(app.button.textContent, language === 'es' ? 'View in English' : 'Ver en español');
  });
}

test('provider errors and network failures preserve values', async () => {
  const sent = [];
  let attempt = 0;
  const app = page('es', async (_url, options) => {
    sent.push(JSON.parse(options.body));
    if (++attempt === 1) return { ok: false, status: 503, json: async () => ({ error: 'not_configured' }) };
    throw new Error('simulated disconnect');
  });
  await app.submitForm();
  assert.match(app.status.textContent, /no podemos recibir solicitudes/);
  await app.submitForm();
  assert.equal(app.form.resetCount, 0);
  assert.equal(sent.length, 2);
  assert.equal(app.values.name, 'Aldo');
  assert.match(app.status.textContent, /No pudimos confirmar/);
});

test('a pending submission blocks repeat clicks and restores the button afterward', async () => {
  let resolve, count = 0;
  const app = page('en', async () => {
    count++;
    return new Promise(done => { resolve = done; });
  });
  const pending = app.submitForm();
  assert.equal(app.submit.disabled, true);
  await app.submitForm();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(count, 1);
  resolve({ ok: true, json: async () => ({ ok: true }) });
  await pending;
  assert.equal(app.submit.disabled, false);
});

test('provider rejection keeps input and reports failure', async () => {
  const app = page('en', async () => ({ ok: false, status: 403, json: async () => ({ error: 'origin' }) }));
  await app.submitForm();
  assert.match(app.status.textContent, /could not send your request/);
  assert.equal(app.form.resetCount, 0);
  assert.equal(app.values.name, 'Aldo');
});

test('public HTML enables same-origin fetch and keeps credentials out of the page', () => {
  assert.match(html, /connect-src 'self'/);
  assert.match(html, /name="website"/);
  assert.match(html, /type="submit" disabled/);
  assert.ok(!html.includes('RESEND_API_KEY'));
  assert.ok(!source.includes('mailto:'));
});

test('a filled honeypot blocks submission without claiming success', async () => {
  let calls = 0;
  const app = page('en', async () => { calls++; });
  app.values.website = 'spam';
  await app.submitForm();
  assert.equal(calls, 0);
  assert.equal(app.form.resetCount, 0);
});
for (const language of ['en', 'es']) {
  test(`Formspree validation reason is visible (${language}) without clearing input`, async () => {
    const reason = 'Please enter a valid email address';
    const app = page(language, async () => ({ ok: false, status: 422,
      json: async () => ({ errors: [{ field: 'email', message: reason }] }) }));
    await app.submitForm();
    assert.ok(app.status.textContent.includes(reason));
    assert.equal(app.form.resetCount, 0);
    assert.equal(app.submit.disabled, false);
  });
}
test('HTTP 200 without Formspree acknowledgement never clears input', async () => {
  const app = page('en', async () => ({ ok: true, json: async () => ({}) }));
  await app.submitForm();
  assert.equal(app.form.resetCount, 0);
});

test('service link selects its option without clearing entered details', () => {
  const app = page('en', async () => {});
  app.serviceLink.listeners.click();
  assert.equal(app.select.value, 'windows-glass');
  assert.equal(app.values.name, 'Aldo');
  assert.equal(app.form.resetCount, 0);
  app.select.disabled = true;
  app.select.value = 'deep-cleaning';
  app.serviceLink.listeners.click();
  assert.equal(app.select.value, 'deep-cleaning');
});
