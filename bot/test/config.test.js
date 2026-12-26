import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, ConfigError } from '../src/config.js';

test('aruncă ConfigError când lipsește BOT_TOKEN', () => {
  assert.throws(() => loadConfig({}), ConfigError);
  assert.throws(() => loadConfig({ BOT_TOKEN: '' }), ConfigError);
});

test('mesajul de eroare enumeră variabilele lipsă', () => {
  try {
    loadConfig({});
    assert.fail('ar fi trebuit să arunce');
  } catch (err) {
    assert.match(err.message, /BOT_TOKEN/);
  }
});

test('încarcă configurația completă', () => {
  const cfg = loadConfig({
    BOT_TOKEN: '123:abc',
    PORT: '8080',
    DB_SOCKET: '/run/mysqld/mysqld.sock',
    DB_HOST: '127.0.0.1',
    DB_PORT: '3307',
    DB_USER: 'bot',
    DB_PASSWORD: 'secret',
    DB_NAME: 'telegram_botts',
    DEFAULT_LANGUAGE: 'ro',
  });
  assert.equal(cfg.botToken, '123:abc');
  assert.equal(cfg.port, 8080);
  assert.equal(cfg.db.socket, '/run/mysqld/mysqld.sock');
  assert.equal(cfg.db.host, '127.0.0.1');
  assert.equal(cfg.db.port, 3307);
  assert.equal(cfg.db.user, 'bot');
  assert.equal(cfg.db.name, 'telegram_botts');
  assert.equal(cfg.defaultLanguage, 'ro');
});

test('aplică default-uri când opționalele lipsesc', () => {
  const cfg = loadConfig({ BOT_TOKEN: 't' });
  assert.equal(cfg.port, 3000);
  assert.equal(cfg.defaultLanguage, 'en');
  assert.equal(cfg.db.socket, null);
  assert.equal(cfg.db.host, null);
  assert.equal(cfg.db.port, 3306);
});
test('HEYHUMAN_BOT_TOKEN are prioritate față de BOT_TOKEN, oricare merge singur', () => {
  assert.equal(loadConfig({ BOT_TOKEN: 'old' }).botToken, 'old');
  assert.equal(loadConfig({ HEYHUMAN_BOT_TOKEN: 'new' }).botToken, 'new');
  assert.equal(loadConfig({ BOT_TOKEN: 'old', HEYHUMAN_BOT_TOKEN: 'new' }).botToken, 'new');
  assert.equal(loadConfig({ BOT_TOKEN: 'old', HEYHUMAN_BOT_TOKEN: '  ' }).botToken, 'old');
  assert.throws(() => loadConfig({ BOT_TOKEN: '', HEYHUMAN_BOT_TOKEN: '' }), ConfigError);
});
