import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGuiServer } from '../src/gui/server.js';
import { MASCOT } from '../src/gui/mascot.js';
import { tokenHint, isValidTokenFormat } from '../src/runtime.js';

const SECRET = '123456789:SUPERSECRETtokenVALUE';
function fakeRuntime() {
  return {
    status: () => ({ state: 'running', tokenSet: true, tokenHint: tokenHint(SECRET), bot: { username: 'b' }, transport: 'http', port: 3000 }),
    apiKey: () => 'k'.repeat(48),
    setToken: async () => { throw new Error('unauthorized'); },
    restart: async () => {}, sendTest: async () => { throw new Error('no_destination'); },
  };
}
const logger = { info() {}, warn() {}, error() {}, debug() {} };

async function boot() {
  const gui = createGuiServer({ runtime: fakeRuntime(), logger, autostart: { state: async () => ({ installed: false, platform: 'linux' }), apply: async () => {} } });
  const port = await gui.listen(0);
  const base = `http://127.0.0.1:${port}`;
  const page = await (await fetch(base + '/')).text();
  return { gui, port, base, page, csrf: page.match(/const CSRF="([a-f0-9]+)"/)[1] };
}

test('GUI: pagina se servește, cu CSP și fără token', async () => {
  const { gui, base } = await boot();
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.doesNotMatch(await r.text(), /SUPERSECRET/);
  await gui.close();
});

test('GUI: Host străin (DNS rebinding) → 421', async () => {
  const { gui, port } = await boot();
  const { request } = await import('node:http');
  const status = await new Promise((resolve) => {
    request({ host: '127.0.0.1', port, path: '/', headers: { Host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); }).end();
  });
  assert.equal(status, 421);
  await gui.close();
});

test('GUI: API cere token CSRF, JSON și Origin corect', async () => {
  const { gui, base, csrf } = await boot();
  assert.equal((await fetch(base + '/api/status')).status, 403);
  assert.equal((await fetch(base + '/api/status', { headers: { 'X-HH-Token': 'x'.repeat(48) } })).status, 403);
  const ok = await fetch(base + '/api/status', { headers: { 'X-HH-Token': csrf } });
  assert.equal(ok.status, 200);
  const body = await ok.text();
  assert.doesNotMatch(body, /SUPERSECRET/);
  assert.match(body, /123456789:••••/);
  const h = { 'X-HH-Token': csrf };
  assert.equal((await fetch(base + '/api/restart', { method: 'POST', headers: { ...h, 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await fetch(base + '/api/restart', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json', Origin: 'http://evil.example' }, body: '{}' })).status, 403);
  assert.equal((await fetch(base + '/api/restart', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: '{}' })).status, 200);
  await gui.close();
});

test('GUI: token invalid → eroare fără a-l ecoua', async () => {
  const { gui, base, csrf } = await boot();
  const h = { 'X-HH-Token': csrf, 'Content-Type': 'application/json' };
  const bad = await fetch(base + '/api/token', { method: 'POST', headers: h, body: JSON.stringify({ token: 'nope' }) });
  assert.equal(bad.status, 400);
  const rej = await fetch(base + '/api/token', { method: 'POST', headers: h, body: JSON.stringify({ token: SECRET }) });
  assert.equal(rej.status, 401);
  assert.doesNotMatch(await rej.text(), /SUPERSECRET/);
  await gui.close();
});

test('GUI: cheia se dă doar pe POST', async () => {
  const { gui, base, csrf } = await boot();
  assert.equal((await fetch(base + '/api/key', { headers: { 'X-HH-Token': csrf } })).status, 404);
  const r = await fetch(base + '/api/key', { method: 'POST', headers: { 'X-HH-Token': csrf, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal((await r.json()).key.length, 48);
  await gui.close();
});

test('mascota: 5 ipostaze SVG valide', () => {
  assert.deepEqual(Object.keys(MASCOT).sort(), ['ask', 'error', 'party', 'sleep', 'wave']);
  for (const svg of Object.values(MASCOT)) assert.match(svg, /^<svg [^>]*viewBox="[^"]+"[^>]*>[\s\S]*<\/svg>$/);
});

test('token: format și hint mascat', () => {
  assert.ok(isValidTokenFormat('123456:ABCDEFGHIJKL'));
  assert.ok(!isValidTokenFormat('abc'));
  assert.equal(tokenHint(SECRET), '123456789:••••••••');
});

import { hostAllowed, isLoopbackHost } from '../src/gui/server.js';

test('hostAllowed: loopback ok; DNS străin respins; IP literal doar cu auth', () => {
  const o = { port: 3939, authRequired: false };
  assert.ok(hostAllowed('127.0.0.1:3939', o));
  assert.ok(hostAllowed('localhost:3939', o));
  assert.ok(hostAllowed('[::1]:3939', o));
  assert.ok(!hostAllowed('127.0.0.1:1', o));
  assert.ok(!hostAllowed('evil.example:3939', o));
  assert.ok(!hostAllowed('10.8.0.1:3939', o));
  const a = { port: 3939, authRequired: true };
  assert.ok(hostAllowed('10.8.0.1:3939', a));
  assert.ok(!hostAllowed('evil.example:3939', a), 'nume DNS rămâne respins chiar și cu auth');
  assert.ok(hostAllowed('gui.vpn.lan:3939', { ...a, extra: ['gui.vpn.lan'] }));
  assert.ok(isLoopbackHost('127.0.0.1') && !isLoopbackHost('0.0.0.0'));
});

test('GUI exposed (non-loopback): cere login cu cheia, cookie HttpOnly+Strict, fără sesiune → 401/login', async () => {
  const gui = createGuiServer({ runtime: fakeRuntime(), logger, autostart: { state: async () => ({ installed: false, platform: 'linux' }), apply: async () => {} } });
  const port = await gui.listen(0, '0.0.0.0');
  assert.equal(gui.authRequired, true);
  const base = `http://127.0.0.1:${port}`;
  const page = await (await fetch(base + '/')).text();
  assert.match(page, /login_title/);
  assert.doesNotMatch(page, /const CSRF=/, 'pagina de login nu conține token CSRF');
  assert.equal((await fetch(base + '/api/status')).status, 401);
  const bad = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'x'.repeat(48) }) });
  assert.equal(bad.status, 401);
  const ok = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'k'.repeat(48) }) });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const sess = cookie.split(';')[0];
  const page2 = await (await fetch(base + '/', { headers: { Cookie: sess } })).text();
  const csrf = page2.match(/const CSRF="([a-f0-9]+)"/)[1];
  assert.equal((await fetch(base + '/api/status', { headers: { Cookie: sess } })).status, 403, 'sesiunea singură nu ajunge: trebuie și CSRF');
  assert.equal((await fetch(base + '/api/status', { headers: { Cookie: sess, 'X-HH-Token': csrf } })).status, 200);
  await gui.close();
});

test('GUI exposed: rate-limit pe login', async () => {
  const gui = createGuiServer({ runtime: fakeRuntime(), logger, autostart: { state: async () => ({}), apply: async () => {} } });
  const port = await gui.listen(0, '0.0.0.0');
  let last = 0;
  for (let i = 0; i < 7; i++) {
    last = (await fetch(`http://127.0.0.1:${port}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'nope' }) })).status;
  }
  assert.equal(last, 429);
  await gui.close();
});
