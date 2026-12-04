/* One small server for Railway: public pages for the bilingual quote website.
 * No packages, database, Gmail credentials, or visitor-data logging.
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const site = fileURLToPath(new URL('./Draft/concepts/', import.meta.url));
// Explicit routes prevent archives, notes, test reports, or .env files being served.
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/terms.html', ['terms.html', 'text/html; charset=utf-8']],
  ['/privacy.html', ['privacy.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/assets/go-pro-logo.png', ['assets/go-pro-logo.png', 'image/png']]
]);
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https://images.unsplash.com; font-src 'self'; connect-src 'self' https://formspree.io; object-src 'none'; base-uri 'none'; form-action https://formspree.io; frame-ancestors 'none'";

export function configuration(env = process.env) {
  return { production: env.NODE_ENV === 'production' };
}

export function createApp({ config = configuration() } = {}) {
  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cache-Control', 'no-store');
    if (config.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/health' && req.method === 'GET') return json(200, { status: 'ok' });
      if (!['GET', 'HEAD'].includes(req.method)) return json(405, { error: 'method' });
      const asset = assets.get(url.pathname);
      if (!asset) return json(404, { error: 'not_found' });
      const contents = await readFile(path.join(site, asset[0]));
      // Revalidate assets on each visit, so updates do not leave stale JavaScript.
      res.setHeader('Cache-Control', asset[1].startsWith('text/html') ? 'no-cache' : 'public, max-age=0, must-revalidate');
      res.writeHead(200, { 'Content-Type': asset[1], 'Content-Length': contents.length });
      res.end(req.method === 'HEAD' ? undefined : contents);
    } catch (error) {
      if (!res.headersSent && !res.destroyed) json(error.status || 500, { error: error.status ? 'invalid_request' : 'server_error' });
    }
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  return server;
}

// Imports in tests never start a listener; only `node server.js` does.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const server = createApp();
  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => console.log(`Go Pro listening on port ${port}`));
  // Railway can replace the container without abruptly cutting off active requests.
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 12_000).unref();
  });
}
