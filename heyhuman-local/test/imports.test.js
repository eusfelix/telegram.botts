import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * Smoke-test: toate modulele aplicației se importă fără erori (prinde typo-uri
 * în căi de import, export-uri lipsă sau erori de sintaxă). Nu pornește botul
 * și nu deschide socket-uri — doar verifică graficul de dependințe.
 */
test('toate modulele se importă fără erori', async () => {
  const mods = await Promise.all([
    import('../src/config.js'),
    import('../src/lib/logger.js'),
    import('../src/lib/safe.js'),
    import('../src/lib/crypto.js'),
    import('../src/services/telegram.js'),
    import('../src/services/owner.js'),
    import('../src/services/message-store.js'),
    import('../src/services/question-store.js'),
    import('../src/services/reply-router.js'),
    import('../src/mcp/instructions.js'),
    import('../src/mcp/server.js'),
    import('../src/mcp/auth.js'),
    import('../src/mcp/stdio.js'),
    import('../src/mcp/http.js'),
    import('../src/bot/keyboards.js'),
    import('../src/bot/bot.js'),
    import('../src/bot/handlers/start.js'),
    import('../src/bot/handlers/status.js'),
    import('../src/bot/handlers/setup.js'),
    import('../src/bot/handlers/replies.js'),
    import('../src/bot/handlers/help.js'),
    import('../src/bot/handlers/language.js'),
    import('../src/bot/handlers/question.js'),
  ]);
  assert.equal(mods.length, 23);

  // Exporturi-cheie există.
  assert.equal(typeof mods[0].loadConfig, 'function');
  assert.equal(typeof mods[10].buildMcpServer, 'function');
  assert.equal(typeof mods[13].createHttpServer, 'function');
  assert.equal(typeof mods[12].startStdio, 'function');
  assert.equal(typeof mods[15].createBot, 'function');
});