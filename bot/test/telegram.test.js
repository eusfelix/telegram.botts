/**
 * Teste pentru wrapper-ul Telegram API (services/telegram.js).
 * global.fetch e înlocuit cu un mock; răspunsurile imită envelope-ul Bot API.
 */

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createTelegramApi, TelegramApiError } from '../src/services/telegram.js';

const origFetch = globalThis.fetch;

/** Response mock cu corp JSON (wrapper-ul citește res.text() și face JSON.parse). */
function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
}

after(() => {
  globalThis.fetch = origFetch;
});

test('getMe — parsează result-ul la succes', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return jsonResponse({
      ok: true,
      result: { id: 5, username: 'test_bot', first_name: 'Test' },
    });
  };

  const api = createTelegramApi('TESTTOKEN');
  const me = await api.getMe();

  assert.deepEqual(me, { id: 5, username: 'test_bot', first_name: 'Test' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.telegram.org/botTESTTOKEN/getMe');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].init.body), {});
});

test('sendMessage — trimite JSON și întoarce Message-ul parseat', async () => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init };
    return jsonResponse({ ok: true, result: { message_id: 42, chat: { id: 123 } } });
  };

  const api = createTelegramApi('T');
  const msg = await api.sendMessage({ chatId: 123, text: 'salut', parseMode: 'HTML', replyToMessageId: 7 });

  assert.deepEqual(msg, { message_id: 42, chat: { id: 123 } });
  assert.equal(captured.url, 'https://api.telegram.org/botT/sendMessage');
  assert.deepEqual(JSON.parse(captured.init.body), {
    chat_id: 123,
    text: 'salut',
    parse_mode: 'HTML',
    reply_to_message_id: 7,
  });
});

test('sendMessage — omite câmpurile undefined (parse_mode/reply lipsă)', async () => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { init };
    return jsonResponse({ ok: true, result: { message_id: 1 } });
  };

  const api = createTelegramApi('T');
  await api.sendMessage({ chatId: 1, text: 'x' });

  const body = JSON.parse(captured.init.body);
  assert.deepEqual(body, { chat_id: 1, text: 'x' });
  assert.ok(!('parse_mode' in body));
  assert.ok(!('reply_to_message_id' in body));
});

test('ok:false → TelegramApiError cu errorCode și description', async () => {
  globalThis.fetch = async () =>
    jsonResponse(
      { ok: false, error_code: 400, description: 'Bad Request: chat not found' },
      400
    );

  const api = createTelegramApi('T');
  await assert.rejects(() => api.sendMessage({ chatId: 1, text: 'x' }), (err) => {
    assert.ok(err instanceof TelegramApiError, `astept TelegramApiError, am ${err?.name}`);
    assert.equal(err.errorCode, 400);
    assert.equal(err.description, 'Bad Request: chat not found');
    assert.match(err.message, /chat not found/);
    return true;
  });
});

test('răspuns non-JSON → TelegramApiError', async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 502,
    text: async () => '<html>502 Bad Gateway</html>',
  });

  const api = createTelegramApi('T');
  await assert.rejects(() => api.getMe(), (err) => {
    assert.ok(err instanceof TelegramApiError);
    assert.equal(err.errorCode, 502);
    assert.match(err.description, /Non-JSON response/);
    return true;
  });
});

test('sendPhoto cu base64 → FormData cu Blob (partea "photo")', async () => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init };
    return jsonResponse({ ok: true, result: { message_id: 9 } });
  };

  const api = createTelegramApi('T');
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
  const res = await api.sendPhoto({
    chatId: '123',
    photo: { base64: bytes.toString('base64'), mimeType: 'image/png', fileName: 'p.png' },
    caption: 'salut',
  });

  assert.deepEqual(res, { message_id: 9 });
  assert.equal(captured.url, 'https://api.telegram.org/botT/sendPhoto');
  assert.ok(captured.init.body instanceof FormData, 'corpul trebuie să fie FormData');
  assert.equal(captured.init.headers, undefined, 'fără Content-Type manual (fetch pune boundary-ul)');

  const form = captured.init.body;
  assert.equal(form.get('chat_id'), '123');
  assert.equal(form.get('caption'), 'salut');
  const file = form.get('photo');
  assert.ok(file instanceof Blob, 'partea photo trebuie să fie Blob');
  assert.equal(file.type, 'image/png');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), bytes);
});

test('sendPhoto cu URL https → URL trimis ca text în JSON', async () => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { init };
    return jsonResponse({ ok: true, result: { message_id: 10 } });
  };

  const api = createTelegramApi('T');
  await api.sendPhoto({ chatId: 42, photo: 'https://example.com/x.jpg' });

  assert.ok(!(captured.init.body instanceof FormData), 'URL-ul nu folosește multipart');
  assert.deepEqual(JSON.parse(captured.init.body), {
    chat_id: 42,
    photo: 'https://example.com/x.jpg',
  });
});

test('sendDocument cu base64 + fileName/mimeType implicite', async () => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init };
    return jsonResponse({ ok: true, result: { message_id: 11 } });
  };

  const api = createTelegramApi('T');
  const bytes = Buffer.from('continut-doc');
  await api.sendDocument({
    chatId: 1,
    document: { base64: bytes.toString('base64'), mimeType: 'text/plain', fileName: 'notita.txt' },
  });

  assert.equal(captured.url, 'https://api.telegram.org/botT/sendDocument');
  const file = captured.init.body.get('document');
  assert.ok(file instanceof Blob);
  assert.equal(file.type, 'text/plain');
  assert.equal(await file.text(), 'continut-doc');
});

test('input de fișier invalid → TypeError (URL ne-https / base64 fără fileName)', async () => {
  const api = createTelegramApi('T');
  await assert.rejects(() => api.sendPhoto({ chatId: 1, photo: 'http://insecure/x.jpg' }), TypeError);
  await assert.rejects(() => api.sendPhoto({ chatId: 1, photo: 'doar-base64-fara-obiect' }), TypeError);
  await assert.rejects(
    () => api.sendDocument({ chatId: 1, document: { base64: 'eA==' } }),
    TypeError
  );
});
