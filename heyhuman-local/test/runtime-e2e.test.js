import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRuntime } from '../src/runtime.js';
import { startFakeTelegram } from './helpers/fake-telegram.js';

const logger = { info() {}, warn() {}, error() {}, debug() {} };
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('timeout'); };

test('runtime e2e (Telegram fals): token din GUI → bot pornește → /start revendică ownerul → MCP cere cheie', async () => {
  const tg = await startFakeTelegram();
  const prev = process.env.TELEGRAM_API_ROOT;
  process.env.TELEGRAM_API_ROOT = tg.root;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-e2e-'));
  const env = { HEYHUMAN_HOME: home, PORT: '0' };
  const rt = createRuntime({ logger, env });
  try {
    await rt.start();
    assert.equal(rt.status().state, 'needs_token');
    const me = await rt.setToken('123456789:FAKE_TOKEN_FOR_TEST_ONLY');
    assert.equal(me.username, 'heyhuman_demo_bot');
    await until(() => rt.status().state === 'running');
    assert.equal(rt.status().bot.username, 'heyhuman_demo_bot');
    assert.match(fs.readFileSync(path.join(home, '.env'), 'utf8'), /BOT_TOKEN=123456789:FAKE/);
    if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(home, '.env')).mode & 0o077, 0, '.env doar pentru owner');
    assert.equal(rt.status().ownerClaimed, false);
    tg.say('/start');
    await until(() => rt.status().ownerClaimed);
    assert.ok(rt.status().destinationKnown);
    await rt.sendTest('ping');
    assert.ok(tg.sent.some((m) => m.text === 'ping'));
    assert.match(rt.apiKey(), /^[a-f0-9]{48}$/);
  } finally {
    await rt.stop();
    await tg.close();
    if (prev === undefined) delete process.env.TELEGRAM_API_ROOT; else process.env.TELEGRAM_API_ROOT = prev;
  }
});
