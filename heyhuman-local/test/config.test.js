import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, ConfigError } from '../src/config.js';

test('loadConfig: lipsește BOT_TOKEN → ConfigError', () => {
  assert.throws(() => loadConfig({}), ConfigError);
  assert.throws(() => loadConfig({ MCP_TRANSPORT: 'http', MCP_API_KEY: 'k' }), /BOT_TOKEN/);
});

test('loadConfig: transport implicit http, cere MCP_API_KEY', () => {
  assert.throws(() => loadConfig({ BOT_TOKEN: 't' }), /MCP_API_KEY/);
  const cfg = loadConfig({ BOT_TOKEN: 't', MCP_API_KEY: 'k' });
  assert.equal(cfg.transport, 'http');
  assert.equal(cfg.port, 3000);
  assert.equal(cfg.apiKey, 'k');
});

test('loadConfig: stdio nu cere cheie', () => {
  const cfg = loadConfig({ BOT_TOKEN: 't', MCP_TRANSPORT: 'stdio' });
  assert.equal(cfg.transport, 'stdio');
  assert.equal(cfg.apiKey, null);
});

test('loadConfig: transport invalid → ConfigError', () => {
  assert.throws(() => loadConfig({ BOT_TOKEN: 't', MCP_TRANSPORT: 'ftp' }), ConfigError);
});

test('loadConfig: OWNER_TELEGRAM_ID trebuie numeric', () => {
  const cfg = loadConfig({ BOT_TOKEN: 't', MCP_TRANSPORT: 'stdio', OWNER_TELEGRAM_ID: '12345' });
  assert.equal(cfg.ownerTelegramId, 12345);
  assert.throws(
    () => loadConfig({ BOT_TOKEN: 't', MCP_TRANSPORT: 'stdio', OWNER_TELEGRAM_ID: 'abc' }),
    ConfigError
  );
});

test('loadConfig: valorile opționale au default-uri', () => {
  const cfg = loadConfig({ BOT_TOKEN: 't', MCP_TRANSPORT: 'stdio' });
  assert.equal(cfg.defaultLanguage, 'en');
  assert.equal(cfg.chatId, null);
  assert.equal(cfg.publicUrl, null);
  assert.equal(cfg.ownerTelegramId, null);
});

test('loadConfig: case-insensitive + trim pentru MCP_TRANSPORT', () => {
  const cfg = loadConfig({ BOT_TOKEN: 't', MCP_TRANSPORT: ' STDIO ' });
  assert.equal(cfg.transport, 'stdio');
});