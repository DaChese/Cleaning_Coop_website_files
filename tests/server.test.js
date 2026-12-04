import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp, configuration } from '../server.js';
async function fixture(t, overrides = {}) {
  const server = createApp({ config: { ...configuration(), production: true, ...overrides } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return { base: `http://127.0.0.1:${server.address().port}` };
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


test('public form configuration is uncached and never accepts submissions', async t => {
  const app = await fixture(t);
  const response = await fetch(app.base + '/api/form-config');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { accessKey: configuration().accessKey });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-security-policy'), /connect-src 'self' https:\/\/api.web3forms.com/);
  assert.equal((await fetch(app.base + '/api/form-config', { method: 'POST' })).status, 405);
  assert.equal((await fetch(app.base + '/api/quotes', { method: 'POST' })).status, 405);
  const missing = await fixture(t, { accessKey: '' });
  assert.equal((await fetch(missing.base + '/api/form-config')).status, 503);
});
test('configuration validates the form key', () => {
  assert.throws(() => configuration({ WEB3FORMS_ACCESS_KEY: 'not-a-key' }));
  assert.equal(configuration({ WEB3FORMS_ACCESS_KEY: '' }).accessKey, '');
});
