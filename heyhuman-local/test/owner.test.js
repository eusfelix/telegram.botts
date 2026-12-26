import test from 'node:test';
import assert from 'node:assert/strict';
import { createOwnerState } from '../src/services/owner.js';

test('owner: primul /start revendică și blochează', () => {
  const s = createOwnerState({});
  assert.equal(s.isClaimed, false);
  assert.equal(s.userId, null);
  assert.equal(s.isOwner(111), false); // încă nerevendicat

  const r1 = s.claim({ telegramId: 111, chatId: 111 });
  assert.deepEqual(r1, { ok: true, claimed: true });
  assert.equal(s.isClaimed, true);
  assert.equal(s.userId, 111);
  assert.equal(s.chatId, 111);
  assert.equal(s.isOwner(111), true);

  // A doua persoană e refuzată (deja revendicat).
  const r2 = s.claim({ telegramId: 222, chatId: 222 });
  assert.deepEqual(r2, { ok: false, reason: 'already_owned' });
  assert.equal(s.isOwner(222), false);
  assert.equal(s.userId, 111);
});

test('owner: locked din env acceptă doar userul fixat', () => {
  const s = createOwnerState({ ownerTelegramId: 999 });
  assert.equal(s.isLocked, true);
  assert.equal(s.isClaimed, true);
  assert.equal(s.userId, 999);

  const r = s.claim({ telegramId: 111, chatId: 111 });
  assert.deepEqual(r, { ok: false, reason: 'not_owner' });

  const rOk = s.claim({ telegramId: 999, chatId: 555 });
  assert.deepEqual(rOk, { ok: true, claimed: false });
  assert.equal(s.chatId, 555);
});

test('owner: setChatId / setRepliesEnabled / setLanguage', () => {
  const s = createOwnerState({ language: 'en' });
  s.claim({ telegramId: 1, chatId: 1 });

  s.setChatId(-100);
  assert.equal(s.chatId, -100);
  s.setChatId(null); // no-op
  assert.equal(s.chatId, -100);

  assert.equal(s.repliesEnabled, true);
  s.setRepliesEnabled(false);
  assert.equal(s.repliesEnabled, false);
  s.setRepliesEnabled(true);
  assert.equal(s.repliesEnabled, true);

  s.setLanguage('ro');
  assert.equal(s.language, 'ro');
  s.setLanguage(''); // no-op
  assert.equal(s.language, 'ro');
});

test('owner: chatIdOverride din env are prioritate', () => {
  const s = createOwnerState({ chatIdOverride: -100 });
  s.claim({ telegramId: 1, chatId: 1 });
  assert.equal(s.chatId, -100);
});

test('owner: claim cu telegramId invalid → not_owner', () => {
  const s = createOwnerState({});
  const r = s.claim({ telegramId: 'abc' });
  assert.deepEqual(r, { ok: false, reason: 'not_owner' });
  assert.equal(s.isClaimed, false);
});