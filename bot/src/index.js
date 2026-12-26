/**
 * Entry point: pornește Serverul MCP (HTTP, /mcp) și Botul Telegram
 * (long-polling) într-un singur proces — worker process pe Enhance.
 *
 * Ambele vorbesc cu Internet-ul OUTBOUND (api.telegram.org), deci nu e nevoie
 * de webhook. Port-ul HTTP (default 3000) e expus prin proxy-ul Enhance la /mcp.
 */

import dotenv from 'dotenv';
import { loadConfig, ConfigError } from './config.js';
import { createLogger } from './lib/logger.js';
import { createPool, createDbService } from './services/db.js';
import { applySchema } from './services/schema.js';
import { createMessageStore } from './services/message-store.js';
import { createReplyRouter } from './services/reply-router.js';
import { createQuestionStore } from './services/question-store.js';
import { createEventBus } from './lib/events.js';
import { createBot } from './bot/bot.js';
import { setupBotProfile } from './bot/profile.js';
import { createMcpServer } from './mcp/server.js';

dotenv.config();

const logger = createLogger(process.env.LOG_LEVEL ?? 'info');

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      logger.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  if (!config.db.name) {
    logger.warn(
      'MySQL nu e configurat (DB_NAME lipsă) — comenzile botului și tool-urile MCP vor eșua până setezi DB_* (sau DB_SOCKET pe Enhance).'
    );
  }

  const pool = createPool(config);

  // 0. Schema auto-aplicată la pornire (idempotentă: CREATE TABLE IF NOT
  // EXISTS). Fără ea, o bază goală pe server dă "Table ... doesn't exist".
  // Eșecul NU oprește procesul: botul răspunde cu eroare prietenoasă și
  // log-ul arată exact ce lipsește (ex. utilizator DB fără drept CREATE).
  try {
    const count = await applySchema(pool);
    logger.info(`Schema MySQL aplicată (${count} statements, CREATE TABLE IF NOT EXISTS).`);
  } catch (err) {
    logger.error(
      `Schema MySQL NU a putut fi aplicată: ${err.message} — ` +
        'comenzile vor eșa până creezi tabelele (bot/db/schema.sql).'
    );
  }

  const db = createDbService(pool);
  // Mesajele primite de la useri NU se salvează în DB/disc/loguri: stau doar
  // în memoria acestui proces, max 10 minute (vezi services/message-store.js).
  const messages = createMessageStore();
  // Rutare pe reply: message_id trimis → agent/sesiune (doar ID-uri, în RAM).
  const routes = createReplyRouter();
  // Întrebările active (ask_question: butoane + răspunsuri) — tot doar în RAM,
  // cu TTL mai lung (implicit 30 min), ca userul să poată răspunde de pe telefon.
  const questions = createQuestionStore();
  // Bus intern bot → MCP: /replies on|off ascunde/arată tool-urile de input
  // ale sesiunilor userului (hardening; enforcement-ul rămâne la fiecare apel).
  const events = createEventBus();
  const deps = { db, config, logger, messages, routes, questions, events };
  // Stare partajată pentru /health: botul marchează running la onStart.
  const runtime = { botRunning: false, botUsername: null };

  // 1. Serverul MCP — ascultă pe 0.0.0.0:PORT (proxy Enhance → /mcp).
  const mcp = createMcpServer({ db, config, logger, runtime, messages, routes, questions, events });
  await mcp.start(config.port);

  // 2. Botul — long-polling outbound către api.telegram.org.
  const bot = createBot(config.botToken, deps);
  bot.catch((err) =>
    logger.error('Eroare bot:', err.error?.message ?? err.error ?? err.message)
  );

  await bot.start({
    drop_pending_updates: true,
    onStart: (info) => {
      runtime.botRunning = true;
      runtime.botUsername = info.username;
      logger.info(`Bot pornit: @${info.username}`);
      // Comenzi + descrieri în Telegram (best-effort, nu blochează pornirea).
      setupBotProfile(bot.api, logger).catch((err) =>
        logger.warn('Profil bot eșuat:', err?.message ?? err)
      );
    },
  });

  // Procesul rămâne viu: polling-ul botului + serverul HTTP țin event loop-ul ocupat.
  // Dacă unul moare neașteptat, Enhance (worker Automatic) repornește procesul.
}

main().catch((err) => {
  logger.error('Eroare fatală:', err.stack ?? err.message);
  process.exit(1);
});