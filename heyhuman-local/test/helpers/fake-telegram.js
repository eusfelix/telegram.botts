/** Telegram Bot API fals (local) pentru teste e2e și capturi: getMe, getUpdates (long-poll), sendMessage, restul → ok. */
import http from 'node:http';

export async function startFakeTelegram({ username = 'heyhuman_demo_bot', id = 123456789 } = {}) {
  const queue = [];
  const sent = [];
  let updateId = 1;
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let body = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch {}
    const method = req.url.split('/').pop();
    const reply = (result) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, result })); };
    if (method === 'getMe') return reply({ id, is_bot: true, first_name: 'HeyHuman Demo', username, can_join_groups: true });
    if (method === 'getUpdates') {
      const until = Date.now() + 700;
      while (!queue.length && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
      return reply(queue.splice(0, queue.length));
    }
    if (method === 'sendMessage') { sent.push(body); return reply({ message_id: sent.length, chat: { id: body.chat_id }, date: 0, text: body.text }); }
    return reply(true);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const root = `http://127.0.0.1:${server.address().port}`;
  return {
    root, sent,
    /** Simulează un mesaj al utilizatorului către bot. */
    say(text, from = { id: 4242, is_bot: false, first_name: 'Felix' }) {
      queue.push({ update_id: updateId++, message: { message_id: updateId, date: Math.floor(Date.now() / 1000), chat: { id: from.id, type: 'private', first_name: from.first_name }, from, text, ...(text.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } : {}) } });
    },
    close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.(); }),
  };
}
