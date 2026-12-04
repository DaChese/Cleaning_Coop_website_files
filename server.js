/* One small server for Railway: public pages + a same-origin quote endpoint.
 * No packages, database, credentials in browser code, or visitor-data logging.
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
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
const services = {
  'deep-cleaning': ['Deep cleaning', 'Limpieza profunda'],
  'carpets-rugs': ['Carpets & rugs', 'Alfombras y tapetes'],
  'windows-glass': ['Windows & glass', 'Ventanas y cristales'],
  'post-construction': ['Post-construction cleaning', 'Limpieza después de una obra']
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/;
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https://images.unsplash.com; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export function configuration(env = process.env) {
  const origin = env.PUBLIC_ORIGIN?.trim().replace(/\/$/, '') || '';
  // Railway supplies a bare hostname after a public domain has been generated.
  // Trust that platform setting, never a hostname supplied by the visitor.
  const railwayDomain = env.RAILWAY_PUBLIC_DOMAIN?.trim() || '';
  if (railwayDomain && !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(railwayDomain)) {
    throw new Error('RAILWAY_PUBLIC_DOMAIN must be a bare hostname.');
  }
  const railwayOrigin = railwayDomain ? new URL(`https://${railwayDomain}`).origin : '';
  if (origin) {
    const url = new URL(origin);
    if (!['https:', 'http:'].includes(url.protocol) || url.origin !== origin) throw new Error('PUBLIC_ORIGIN must be an exact http(s) origin.');
    if (env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error('Production PUBLIC_ORIGIN must use HTTPS.');
  }
  const budget = Number(env.QUOTE_MAX_PER_HOUR || 20);
  if (!Number.isInteger(budget) || budget < 1 || budget > 500) throw new Error('QUOTE_MAX_PER_HOUR must be 1–500.');
  const to = env.QUOTE_TO?.trim() || 'goprocleaningcoop@gmail.com';
  if (!emailPattern.test(to)) throw new Error('QUOTE_TO must be one email address.');
  return { origin, railwayOrigin, budget, to, production: env.NODE_ENV === 'production', key: env.RESEND_API_KEY?.trim(), from: env.EMAIL_FROM?.trim() };
}

// Resend accepts the message for delivery; acceptance is not proof of inbox arrival.
export async function sendEmail(payload, id, config) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `quote-${id}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error('Email provider rejected request.');
  const result = await response.json();
  if (typeof result.id !== 'string' || !result.id) throw new Error('Email provider did not acknowledge the request.');
  return result.id;
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    // Drain oversized bodies without retaining them or breaking the response socket.
    if (size <= 16_384) chunks.push(chunk);
  }
  if (size > 16_384) throw Object.assign(new Error('Body too large'), { status: 413 });
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  for (const key of ['name', 'email', 'service', 'message', 'language', 'requestId', 'website']) {
    if (typeof input[key] !== 'string') return null;
  }
  const data = {
    name: input.name.trim(), email: input.email.trim(), service: input.service,
    message: input.message.trim(), language: input.language, requestId: input.requestId, website: input.website
  };
  if (!data.name || data.name.length > 100 || /[\r\n\x00-\x1f]/.test(data.name)) return null;
  if (data.email.length > 254 || !emailPattern.test(data.email)) return null;
  if (!Object.hasOwn(services, data.service) || !['en', 'es'].includes(data.language)) return null;
  if (!data.message || data.message.length > 2000 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(data.message)) return null;
  if (!uuid.test(data.requestId) || data.website.length > 200) return null;
  return data;
}

function emailPayload(data, config) {
  const spanish = data.language === 'es';
  const service = services[data.service][spanish ? 1 : 0];
  return {
    from: config.from, to: [config.to], reply_to: data.email,
    subject: `${spanish ? 'Solicitud de cotización' : 'Cleaning quote request'} — ${service}`,
    // Plain-text mail: visitor text never becomes HTML or email headers.
    text: `${spanish ? 'Nombre' : 'Name'}: ${data.name}\n${spanish ? 'Correo electrónico' : 'Email'}: ${data.email}\n${spanish ? 'Servicio' : 'Service'}: ${service}\n\n${data.message}`
  };
}

export function createApp({ config = configuration(), mailer = sendEmail } = {}) {
  // Small in-memory controls for a single replica; restart resets them.
  let periodStart = Date.now();
  let accepted = 0;
  const requests = new Map();
  let inbound = 0;
  let inboundStart = Date.now();
  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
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
      if (url.pathname === '/api/quotes') {
        if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(405, { error: 'method' }); }
        // Browsers must submit from our exact origin. This is not bot authentication.
        const allowedOrigins = new Set([config.origin, config.railwayOrigin].filter(Boolean));
        if (!config.production && !allowedOrigins.size) allowedOrigins.add(`http://${req.headers.host}`);
        if (!allowedOrigins.has(req.headers.origin)) return json(403, { error: 'origin' });
        if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return json(403, { error: 'origin' });
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return json(415, { error: 'content_type' });
        // A global inbound ceiling avoids trusting spoofable proxy IP headers.
        if (Date.now() - inboundStart > 60_000) { inboundStart = Date.now(); inbound = 0; }
        if (++inbound > 60) { res.setHeader('Retry-After', '60'); return json(429, { error: 'rate_limit' }); }
        const data = validate(await readJson(req));
        if (!data) return json(400, { error: 'validation' });
        if (data.website) return json(200, { ok: true }); // Quietly discard the bot-trap field.
        if (!config.key || !config.from || /[\r\n]/.test(config.from)) return json(503, { error: 'not_configured' });
        // Keep repeat clicks/retries from sending the same request twice.
        for (const [key, entry] of requests) if (entry.expires < Date.now()) requests.delete(key);
        const fingerprint = createHash('sha256').update(JSON.stringify({ ...data, requestId: '' })).digest('hex');
        let entry = requests.get(data.requestId);
        if (entry && entry.fingerprint !== fingerprint) return json(409, { error: 'request_conflict' });
        if (!entry) {
          if (Date.now() - periodStart > 3_600_000) { periodStart = Date.now(); accepted = 0; }
          if (accepted >= config.budget) { res.setHeader('Retry-After', '3600'); return json(429, { error: 'rate_limit' }); }
          accepted++;
          entry = { fingerprint, expires: Date.now() + 86_400_000 };
          // Only retain a hash and result in memory, never the visitor's form fields.
          entry.result = mailer(emailPayload(data, config), data.requestId, config)
            .then(() => ({ status: 200, body: { ok: true } }))
            .catch(() => {
              requests.delete(data.requestId); // A retry reuses the provider's idempotency key.
              console.error('quote_email_failed'); // No credentials, addresses, or message text.
              return { status: 502, body: { error: 'email_unavailable' } };
            });
          requests.set(data.requestId, entry);
        }
        const result = await entry.result;
        return json(result.status, result.body);
      }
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
