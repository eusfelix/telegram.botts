import test from 'node:test';
import assert from 'node:assert/strict';
import { t, availableLanguages } from '../src/i18n/index.js';

test('traduce în română', () => {
  assert.equal(t('ro', 'language_set'), 'Limba a fost setată pe română.');
});

test('traduce în engleză', () => {
  assert.equal(t('en', 'language_set'), 'Language set to English.');
});

test('interpolare de parametri', () => {
  assert.equal(t('en', 'welcome', { bot: 'MyBot' }), 'Welcome to MyBot! I relay messages between your AI agents and you.');
  assert.equal(t('ro', 'key_created', { key: 'tb_live_x' }).includes('tb_live_x'), true);
});

test('fallback pe EN pentru limbă necunoscută', () => {
  assert.equal(t('de', 'language_set'), t('en', 'language_set'));
});

test('cheie inexistentă → returnează cheia', () => {
  assert.equal(t('ro', 'cheie_inexistenta'), 'cheie_inexistenta');
});

test('limbile disponibile includ en și ro', () => {
  const langs = availableLanguages();
  assert.ok(langs.includes('en'));
  assert.ok(langs.includes('ro'));
});

test('help nu mai menționează /link, /unlink sau /chats; explică destinația agentului', () => {
  for (const lang of ['en', 'ro']) {
    const help = t(lang, 'help');
    assert.doesNotMatch(help, /\/link|\/unlink|\/chats/);
    assert.match(help, /\/agent new/);
    assert.match(help, /chat|grup/i);
  }
});

test('mesajele de agent folosesc destinația {chat} în ambele limbi', () => {
  const en = t('en', 'agent_registered', { name: 'Claude', key: 'k', chat: 'Team' });
  assert.match(en, /Claude/);
  assert.match(en, /arrive in: Team/);
  const ro = t('ro', 'agent_registered', { name: 'Claude', key: 'k', chat: 'Echipă' });
  assert.match(ro, /vor ajunge în: Echipă/);
  assert.equal(t('en', 'destination_private'), 'private chat');
  assert.equal(t('ro', 'destination_private'), 'chat privat');
});