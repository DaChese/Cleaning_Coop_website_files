import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createApp, configuration, sendEmail } from '../server.js';

const origin = 'https://coop.example.com';
const config = { origin, budget: 20, to: 'goprocleaningcoop@gmail.com', from: 'Quotes <quotes@example.com>', key: 'test-key-not-real', production: true };
const example = (language = 'en') => ({
  name: 'Aldo', email: 'aldo@example.com', service: 'deep-cleaning', language,
  message: language === 'es' ? 'SOLO PRUEBA — Revisor: Aldo. Quisiera una cotización para una oficina pequeña. ¡Gracias!' : 'TEST ONLY — Reviewer: Aldo. Please quote a deep clean for a small office.',
  requestId: randomUUID(), website: ''
});

async function fixture(t, overrides = {}, mailer = async () => 'mock-email-id') {
  const server = createApp({ config: { ...config, ...overrides }, mailer });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    post: (body, headers = {}) => fetch(`${base}/api/quotes`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
    })
  };
}

test('serves only approved public files with security headers', async t => {
  const app = await fixture(t);
  for (const route of ['/', '/styles.css', '/app.js', '/terms.html', '/privacy.html', '/assets/go-pro-logo.png', '/health']) {
    const response = await fetch(app.base + route);
    assert.equal(response.status, 200, route);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  }
  for (const route of ['/.env', '/server.js', '/package.json', '/README.md', '/tests/server.test.js', '/assets/flyer-reference.png', '/Draft/archive/backup.zip']) {
    assert.equal((await fetch(app.base + route)).status, 404, route);
  }
});

test('Aldo submits English and Spanish quotes; server fixes recipient and reply-to', async t => {
  const delivered = [];
  const app = await fixture(t, {}, async (payload, id) => { delivered.push({ payload, id }); return 'mock-id'; });
  for (const language of ['en', 'es']) {
    const body = example(language);
    body.to = 'attacker@example.com'; // An extra client field cannot redirect mail.
    const response = await app.post(body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  }
  assert.equal(delivered.length, 2);
  assert.deepEqual(delivered[0].payload.to, ['goprocleaningcoop@gmail.com']);
  assert.equal(delivered[0].payload.reply_to, 'aldo@example.com');
  assert.equal(delivered[0].payload.subject, 'Cleaning quote request — Deep cleaning');
  assert.equal(delivered[1].payload.subject, 'Solicitud de cotización — Limpieza profunda');
  assert.match(delivered[1].payload.text, /¡Gracias!/);
  assert.ok(!Object.hasOwn(delivered[1].payload, 'html'));
});

test('server rejects invalid fields, invalid origins, wrong content type, and oversized bodies', async t => {
  let sent = 0;
  const app = await fixture(t, {}, async () => { sent++; });
  for (const changes of [
    { name: '   ' }, { name: 'Aldo\r\nBcc: bad@example.com' }, { email: 'bad' },
    { email: 'a@example.com\r\nCc:x@example.com' }, { service: 'unknown' },
    { language: 'fr' }, { requestId: 'bad' }, { message: 'x'.repeat(2001) }, { name: ['Aldo'] }
  ]) assert.equal((await app.post({ ...example(), ...changes })).status, 400);
  assert.equal((await app.post(example(), { Origin: 'https://bad.example' })).status, 403);
  assert.equal((await app.post(example(), { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await app.post({ ...example(), message: 'x'.repeat(20_000) })).status, 413);
  assert.equal(sent, 0);
});

test('a repeated request sends once, and changed content cannot reuse its ID', async t => {
  let sent = 0;
  const app = await fixture(t, {}, async () => { sent++; });
  const body = example();
  const replies = await Promise.all([app.post(body), app.post(body)]);
  assert.ok(replies.every(response => response.status === 200));
  assert.equal(sent, 1);
  assert.equal((await app.post({ ...body, message: 'Different message' })).status, 409);
});

test('missing credentials and provider failure do not report success', async t => {
  const missing = await fixture(t, { key: '' });
  assert.equal((await missing.post(example())).status, 503);
  const failed = await fixture(t, {}, async () => { throw new Error('simulated'); });
  const response = await failed.post(example());
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'email_unavailable' });
});

test('honeypot discards bots; global email budget limits send volume', async t => {
  let sent = 0;
  const app = await fixture(t, { budget: 1 }, async () => { sent++; });
  assert.equal((await app.post({ ...example(), website: 'spam' })).status, 200);
  assert.equal(sent, 0);
  assert.equal((await app.post(example())).status, 200);
  assert.equal((await app.post(example())).status, 429);
  assert.equal(sent, 1);
});

test('configuration validates production origin and recipient', () => {
  assert.throws(() => configuration({ PUBLIC_ORIGIN: 'https://site.example/path' }));
  assert.throws(() => configuration({ NODE_ENV: 'production', PUBLIC_ORIGIN: 'http://site.example' }));
  assert.throws(() => configuration({ QUOTE_TO: 'not-an-email' }));
  assert.throws(() => configuration({ QUOTE_MAX_PER_HOUR: '0' }));
  assert.throws(() => configuration({ RAILWAY_PUBLIC_DOMAIN: 'https://bad.example/path' }));
});

test('Railway public domain works without manually setting PUBLIC_ORIGIN', async t => {
  const domain = 'cleaningcoopwebsitefiles-production.up.railway.app';
  const platform = configuration({ NODE_ENV: 'production', RAILWAY_PUBLIC_DOMAIN: domain });
  assert.equal(platform.railwayOrigin, `https://${domain}`);
  let sent = 0;
  const app = await fixture(t, { origin: '', railwayOrigin: platform.railwayOrigin }, async () => { sent++; });
  assert.equal((await app.post(example(), { Origin: platform.railwayOrigin })).status, 200);
  assert.equal((await app.post(example(), { Origin: 'https://attacker.example' })).status, 403);
  assert.equal(sent, 1);
});

test('configured custom and Railway domains work together, but missing origin still fails closed', async t => {
  const railwayOrigin = 'https://coop.up.railway.app';
  const app = await fixture(t, { railwayOrigin });
  assert.equal((await app.post(example())).status, 200);
  assert.equal((await app.post(example(), { Origin: railwayOrigin })).status, 200);
  const unconfigured = await fixture(t, { origin: '', railwayOrigin: '' });
  assert.equal((await unconfigured.post(example())).status, 403);
});

test('Resend adapter uses authentication, timeout, and idempotency without a real network call', async t => {
  let observed;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    observed = { url, options };
    return { ok: true, json: async () => ({ id: 'mock-provider-id' }) };
  });
  const id = randomUUID();
  assert.equal(await sendEmail({ text: 'TEST ONLY — Aldo' }, id, config), 'mock-provider-id');
  assert.equal(observed.url, 'https://api.resend.com/emails');
  assert.equal(observed.options.headers['Idempotency-Key'], `quote-${id}`);
  assert.equal(observed.options.headers.Authorization, 'Bearer test-key-not-real');
});
