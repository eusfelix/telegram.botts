/**
 * Teste pentru serveStatic (SERVE_STATIC=1): fișiere, index de director
 * (/ro/ → ro/index.html), 301 cu-slash (Apache-style), guard anti-traversal,
 * MIME .xml (sitemap) și HEAD.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

import { createMcpServer } from '../src/mcp/server.js';

const noopLogger = { info() {}, warn() {}, error() {}, debug() {} };

function makeSite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-static-'));
  fs.mkdirSync(path.join(dir, 'ro'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html lang="en"><body>EN</body></html>');
  fs.writeFileSync(path.join(dir, 'ro', 'index.html'), '<!doctype html><html lang="ro"><body>RO</body></html>');
  fs.writeFileSync(path.join(dir, 'sitemap.xml'), '<?xml version="1.0"?><urlset/>');
  fs.writeFileSync(path.join(dir, 'llms.txt'), '# HeyHuman\n');
  return dir;
}

function withSite(fn) {
  return async () => {
    const dir = makeSite();
    const prev = process.env.PUBLIC_HTML_DIR;
    process.env.PUBLIC_HTML_DIR = dir;
    try {
      const srv = createMcpServer({
        db: {},
        config: { botToken: 'x', serveStatic: true, port: 0, defaultLanguage: 'en', mcpUrl: 'u' },
        logger: noopLogger,
        runtime: { botRunning: true },
      });
      const httpServer = await srv.start(0);
      const base = `http://127.0.0.1:${httpServer.address().port}`;
      try {
        await fn(base);
      } finally {
        httpServer.close();
      }
    } finally {
      if (prev === undefined) delete process.env.PUBLIC_HTML_DIR;
      else process.env.PUBLIC_HTML_DIR = prev;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

test('GET / → index.html (EN)', withSite(async (base) => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(await res.text(), '<!doctype html><html lang="en"><body>EN</body></html>');
}));

test('GET /ro/ → directory index ro/index.html', withSite(async (base) => {
  const res = await fetch(`${base}/ro/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(await res.text(), '<!doctype html><html lang="ro"><body>RO</body></html>');
}));

test('GET /ro (fără slash) → 301 canonical către /ro/', withSite(async (base) => {
  const res = await fetch(`${base}/ro`, { redirect: 'manual' });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), '/ro/');
}));

test('GET /ro?x=1 → 301 păstrează query-ul', withSite(async (base) => {
  const res = await fetch(`${base}/ro?x=1`, { redirect: 'manual' });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), '/ro/?x=1');
}));

test('GET /sitemap.xml → application/xml; GET /llms.txt → text/plain', withSite(async (base) => {
  const xml = await fetch(`${base}/sitemap.xml`);
  assert.equal(xml.status, 200);
  assert.match(xml.headers.get('content-type'), /application\/xml/);
  const txt = await fetch(`${base}/llms.txt`);
  assert.equal(txt.status, 200);
  assert.match(txt.headers.get('content-type'), /text\/plain/);
  assert.match(await txt.text(), /HeyHuman/);
}));

test('GET /lipsa → 404 JSON; HEAD / → 200 fără corp', withSite(async (base) => {
  const res = await fetch(`${base}/lipsa`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'not_found' });

  const head = await fetch(`${base}/`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
}));

test('path traversal → 403 (raw request, fără normalizare în client)', withSite(async (base) => {
  // fetch()/URL normalizează "%2e%2e", deci trimitem raw via http (calea ajunge
  // la server exact cum se testează: decodeURIComponent → resolve în afara root).
  const port = base.slice('http://127.0.0.1:'.length);
  const status = await new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: '/%2e%2e%2f%2e%2e%2fetc%2fpasswd', method: 'GET' },
      (res) => { res.resume(); resolve(res.statusCode); }
    );
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 403);
}));

test('MCP worker-ul NU mai servește /geo (mutat în worker-ul geo/ separat) → 404', async () => {
  const srv = createMcpServer({
    db: {
      health: async () => ({ connected: true, missing: [], tablesPresent: ['a'], tablesExpected: ['a'] }),
    },
    config: { botToken: 'x', serveStatic: false, port: 0, defaultLanguage: 'en', mcpUrl: 'u' },
    logger: noopLogger,
    runtime: { botRunning: true },
  });
  const httpServer = await srv.start(0);
  try {
    // geo-ul e infrastructură de site, nu parte din MCP (va fi open-source):
    // worker-ul MCP nu are nici ruta /geo, nici dependința geoip.
    const res = await fetch(`http://127.0.0.1:${httpServer.address().port}/geo`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not_found' });
    // rutele publice rămase ale worker-ului MCP funcționează totuși:
    const health = await fetch(`http://127.0.0.1:${httpServer.address().port}/health`);
    assert.equal(health.status, 200);
  } finally {
    httpServer.close();
  }
});
