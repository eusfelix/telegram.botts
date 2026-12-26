/**
 * GUI web local. Ascultă DOAR pe loopback (127.0.0.1; override doar prin GUI_HOST, pentru Docker
 * unde portul e publicat tot pe loopback). Apărare:
 *  - verificare header Host (blochează DNS rebinding),
 *  - API doar cu token CSRF per-proces (X-HH-Token), livrat în pagină (nu e citibil cross-origin),
 *  - POST doar application/json, Origin identic, Sec-Fetch-Site != cross-site,
 *  - CSP strictă (script cu nonce), no-store, frame-deny,
 *  - token-ul de bot NU e returnat niciodată (doar un hint mascat).
 * Dacă GUI-ul e legat pe o adresă ne-loopback (0.0.0.0 / IP de VPN), accesul cere LOGIN cu cheia de acces
 * (cookie de sesiune HttpOnly + SameSite=Strict, rate-limit) și Host trebuie să fie IP literal / din GUI_ALLOWED_HOSTS
 * (un nume DNS nu poate fi țintă de rebinding autentificat). HTTP simplu: folosește-l doar prin VPN/TLS.
 */

import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { ASSETS } from './assets.js';
import { renderPage } from './page.js';
import { isValidTokenFormat } from '../runtime.js';

const MAX_BODY = 4096;

export function isLoopbackHost(h) {
  return ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(String(h).toLowerCase()) || /^127\./.test(String(h));
}

/** Host-ul din header e acceptat? (anti DNS-rebinding) */
export function hostAllowed(hostHeader, { port, authRequired, extra = [] }) {
  const m = String(hostHeader ?? '').toLowerCase().match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/);
  if (!m || Number(m[2]) !== port) return false;
  const name = m[1];
  const bare = name.replace(/^\[|\]$/g, '');
  if (isLoopbackHost(name)) return true;
  if (extra.includes(bare)) return true;
  return authRequired && net.isIP(bare) !== 0; // doar IP literal (nu nume DNS)
}

const SESSION_TTL = 12 * 3600 * 1000;

/** Adresele pe care poate fi atins serverul (pentru afișare în GUI). */
export function localAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) if (!a.internal && a.family === 'IPv4') out.push(a.address);
  }
  return out;
}

function safeEq(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createGuiServer({ runtime, logger, autostart, network, env = process.env }) {
  const csrf = randomBytes(24).toString('hex');
  let port = 0;
  let tokenAttempts = [];
  let boundHost = '127.0.0.1';
  let authRequired = false;
  const sessions = new Map(); // id -> expiresAt
  let loginAttempts = [];
  const extraHosts = String(env.GUI_ALLOWED_HOSTS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const hostOk = (h) => hostAllowed(h, { port, authRequired, extra: extraHosts });

  function sessionOk(req) {
    const c = String(req.headers.cookie ?? '').split(/;\s*/).find((x) => x.startsWith('hh_session='));
    if (!c) return false;
    const id = c.slice('hh_session='.length);
    const exp = sessions.get(id);
    if (!exp || exp < Date.now()) { sessions.delete(id); return false; }
    return true;
  }

  const baseHeaders = (nonce) => ({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy':
      `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  });

  function json(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...baseHeaders('x') });
    res.end(JSON.stringify(body));
  }

  async function readJson(req) {
    let size = 0;
    const chunks = [];
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) throw Object.assign(new Error('too_large'), { status: 413 });
      chunks.push(c);
    }
    if (!chunks.length) return {};
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('bad_json'), { status: 400 }); }
  }

  async function login(req, res) {
    if (!authRequired) return json(res, 200, { ok: true });
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return json(res, 415, { error: 'json_required' });
    const origin = req.headers.origin;
    if (origin && !hostOk(origin.replace(/^https?:\/\//, '').toLowerCase())) return json(res, 403, { error: 'bad_origin' });
    const now = Date.now();
    loginAttempts = loginAttempts.filter((t) => now - t < 60000);
    if (loginAttempts.length >= 5) return json(res, 429, { error: 'too_many' });
    loginAttempts.push(now);
    const { key } = await readJson(req);
    const real = runtime.apiKey();
    if (!real || typeof key !== 'string' || !safeEq(key.trim(), real)) return json(res, 401, { error: 'bad_key' });
    const id = randomBytes(24).toString('hex');
    sessions.set(id, now + SESSION_TTL);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...baseHeaders('x'),
      'Set-Cookie': `hh_session=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}` });
    res.end(JSON.stringify({ ok: true }));
  }

  async function api(req, res, url) {
    if (url.pathname === '/api/login' && req.method === 'POST') return login(req, res);
    if (authRequired && !sessionOk(req)) return json(res, 401, { error: 'login_required' });
    if (!safeEq(req.headers['x-hh-token'], csrf)) return json(res, 403, { error: 'forbidden' });
    if (req.method === 'POST') {
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return json(res, 415, { error: 'json_required' });
      const origin = req.headers.origin;
      if (origin && !hostOk(origin.replace(/^https?:\/\//, '').toLowerCase())) return json(res, 403, { error: 'bad_origin' });
    }
    const r = url.pathname;

    if (r === '/api/status' && req.method === 'GET') {
      return json(res, 200, { ...runtime.status(), autostart: await autostart.state(), network: network ? network.get() : null, guiAuth: authRequired });
    }
    if (r === '/api/key' && req.method === 'POST') {
      const key = runtime.apiKey();
      return key ? json(res, 200, { key }) : json(res, 404, { error: 'no_key' });
    }
    if (r === '/api/token' && req.method === 'POST') {
      const now = Date.now();
      tokenAttempts = tokenAttempts.filter((t) => now - t < 60000);
      if (tokenAttempts.length >= 6) return json(res, 429, { error: 'too_many' });
      tokenAttempts.push(now);
      const { token } = await readJson(req);
      if (!isValidTokenFormat(token)) return json(res, 400, { error: 'invalid_format' });
      try {
        const me = await runtime.setToken(token);
        logger.info(`Token nou salvat din GUI (bot @${me.username}).`);
        return json(res, 200, { ok: true, username: me.username });
      } catch (err) {
        const code = ['unauthorized', 'invalid_format'].includes(err.message) ? err.message : 'telegram_error';
        return json(res, code === 'unauthorized' ? 401 : 502, { error: code }); // niciodată token-ul în răspuns
      }
    }
    if (r === '/api/restart' && req.method === 'POST') {
      await runtime.restart().catch(() => {});
      return json(res, 200, { ok: true });
    }
    if (r === '/api/test' && req.method === 'POST') {
      try {
        await runtime.sendTest('🐐 Bleat! HeyHuman Local e conectat. / HeyHuman Local is connected.');
        return json(res, 200, { ok: true });
      } catch (err) {
        return json(res, 409, { error: err.message === 'no_destination' ? 'no_destination' : 'telegram_error' });
      }
    }
    if (r === '/api/network' && req.method === 'POST' && network) {
      const body = await readJson(req);
      const v = network.validate(body);
      if (v.error) return json(res, 400, { error: v.error });
      json(res, 202, { ok: true });
      setTimeout(() => network.apply(v).catch((e) => logger.error('Network:', e.message)), 300);
      return;
    }
    if (r === '/api/autostart' && req.method === 'POST') {
      const { enable } = await readJson(req);
      json(res, 202, { ok: true, handover: true });
      setTimeout(() => autostart.apply(Boolean(enable)).catch((e) => logger.error('Autostart:', e.message)), 300);
      return;
    }
    return json(res, 404, { error: 'not_found' });
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!hostOk(req.headers.host)) {
        res.writeHead(421, { 'Content-Type': 'text/plain' });
        return res.end('Misdirected request');
      }
      if (req.headers['sec-fetch-site'] === 'cross-site') {
        res.writeHead(403); return res.end();
      }
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      if (url.pathname === '/' || url.pathname === '/index.html') {
        const nonce = randomBytes(16).toString('base64');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...baseHeaders(nonce) });
        return res.end(renderPage({ nonce, csrf: authRequired && !sessionOk(req) ? null : csrf }));
      }
      const m = url.pathname.match(/^\/assets\/(hero|avatar|peek|favicon)\.(jpg|png)$/);
      if (m && ASSETS[m[1]]) {
        res.writeHead(200, { 'Content-Type': ASSETS[m[1]].type, 'Cache-Control': 'max-age=3600', 'X-Content-Type-Options': 'nosniff' });
        return res.end(ASSETS[m[1]].data);
      }
      if (url.pathname === '/favicon.ico') {
        res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(ASSETS.favicon.data);
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found');
    } catch (err) {
      if (!res.headersSent) json(res, err.status ?? 500, { error: err.status ? err.message : 'internal_error' });
      else res.end();
    }
  });

  return {
    server,
    csrf,
    get authRequired() { return authRequired; },
    listen(p, host = '127.0.0.1') {
      boundHost = host;
      authRequired = !isLoopbackHost(host);
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(p, host, () => {
          port = server.address().port;
          server.off('error', reject);
          resolve(port);
        });
      });
    },
    close() {
      return new Promise((r) => { server.close(() => r()); server.closeAllConnections?.(); });
    },
  };
}
