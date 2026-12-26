/**
 * Runtime: pornește/oprește botul Telegram + serverul MCP într-un singur obiect,
 * ca GUI-ul local să poată seta token-ul și (re)porni fără să închidă procesul.
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, ConfigError } from './config.js';
import { dataDir, loadOrCreateApiKey } from './lib/keyfile.js';
import { createOwnerState } from './services/owner.js';
import { createMessageStore } from './services/message-store.js';
import { createReplyRouter } from './services/reply-router.js';
import { createQuestionStore } from './services/question-store.js';
import { createTelegramApi } from './services/telegram.js';
import { createBot } from './bot/bot.js';
import { startStdio } from './mcp/stdio.js';
import { createHttpServer } from './mcp/http.js';
import os from 'node:os';
import { SERVER_INFO } from './mcp/server.js';

const TOKEN_RE = /^\d+:\S{10,}$/;

export function isValidTokenFormat(t) {
  return typeof t === 'string' && TOKEN_RE.test(t);
}

/** Validează token-ul la Telegram (getMe). Nu loghează / returnează niciodată token-ul. */
export async function checkToken(token, fetchImpl = fetch) {
  if (!isValidTokenFormat(token)) throw new Error('invalid_format');
  const root = (process.env.TELEGRAM_API_ROOT || 'https://api.telegram.org').replace(/\/+$/, '');
  const res = await fetchImpl(`${root}/bot${token}/getMe`, {
    signal: AbortSignal.timeout(10000),
  });
  const j = await res.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.error_code === 401 ? 'unauthorized' : 'telegram_error');
  return { id: j.result.id, username: j.result.username };
}

export function tokenHint(token) {
  if (!token) return null;
  const id = String(token).split(':')[0];
  return `${id}:••••••••`;
}

export function createRuntime({ logger, env = process.env }) {
  let handle = null; // { bot, mcp, deps, config }
  const info = { state: 'needs_token', error: null, botUsername: null, startedAt: null };
  const runtimeFlags = { botRunning: false, botUsername: null };

  function envFile() {
    return path.join(dataDir(env), '.env');
  }

  function saveEnvVar(key, value) {
    fs.mkdirSync(dataDir(env), { recursive: true });
    const file = envFile();
    let lines = [];
    try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() !== ''); } catch {}
    lines = lines.filter((l) => !l.startsWith(`${key}=`));
    lines.push(`${key}=${value}`);
    fs.writeFileSync(file, lines.join('\n') + '\n', { mode: 0o600 });
    try { fs.chmodSync(file, 0o600); } catch {}
  }

  async function start() {
    if (handle) return;
    info.error = null;
    if (!env.BOT_TOKEN) {
      info.state = 'needs_token';
      return;
    }
    const wantsHttp = (env.MCP_TRANSPORT ?? 'http').trim().toLowerCase() === 'http';
    if (wantsHttp && !env.MCP_API_KEY) {
      const { key, file, created } = loadOrCreateApiKey(env);
      env.MCP_API_KEY = key;
      env.__HH_KEY_AUTO = '1';
      logger.info(created ? `Cheie MCP generată și salvată în ${file} (0600). Vezi-o în GUI sau în fișier.` : `Cheie MCP citită din ${file}.`);
    }
    let config;
    try {
      config = loadConfig(env);
    } catch (err) {
      info.state = 'error';
      info.error = err instanceof ConfigError ? err.message : String(err.message ?? err);
      throw err;
    }
    info.state = 'starting';
    const state = createOwnerState({
      ownerTelegramId: config.ownerTelegramId,
      chatIdOverride: config.chatId,
      language: config.defaultLanguage,
    });
    const messages = createMessageStore();
    const questions = createQuestionStore();
    const routes = createReplyRouter();
    const telegram = createTelegramApi(config.botToken);
    const deps = { telegram, state, messages, questions, routes, config };
    runtimeFlags.botRunning = false;
    runtimeFlags.botUsername = null;

    const bot = createBot(config.botToken, deps);
    bot.catch((err) => logger.error('Eroare bot:', err.error?.message ?? err.error ?? err.message));
    const h = { bot, deps, config, mcp: null };
    handle = h;

    try {
      if (config.transport === 'http') {
        h.mcp = createHttpServer({ config, logger, runtime: runtimeFlags, deps });
        await h.mcp.start(config.port, config.host);
        const shown = config.host === '0.0.0.0' ? '127.0.0.1' : config.host;
        logger.info(`MCP pe http://${shown}:${config.port}/mcp (auth: Bearer <cheia MCP>).`);
        if (!['127.0.0.1', 'localhost', '::1'].includes(config.host)) {
          logger.warn(`Serverul ascultă pe ${config.host} — accesibil în rețea. Pune-l în spatele TLS dacă îl expui.`);
        }
      } else {
        await startStdio(deps, logger);
        logger.info('MCP pe stdio (fără port, fără cheie).');
      }
    } catch (err) {
      handle = null;
      info.state = 'error';
      info.error = err.code === 'EADDRINUSE' ? `Portul ${config.port} e ocupat (altă instanță rulează?).` : String(err.message ?? err);
      throw err;
    }

    // Long-polling: bot.start() se rezolvă abia la oprire → NU îl await-ăm aici.
    h.polling = bot
      .start({
        drop_pending_updates: true,
        onStart: (me) => {
          runtimeFlags.botRunning = true;
          runtimeFlags.botUsername = me.username;
          info.botUsername = me.username;
          info.state = 'running';
          info.startedAt = Date.now();
          logger.info(`Bot pornit: @${me.username}`);
          logger.info(state.isLocked ? `Owner fixat din env: ${state.userId}.` : 'Owner nefixat: primul user care dă /start îl revendică (doar în memorie).');
        },
      })
      .catch((err) => {
        if (handle !== h) return; // oprit intenționat
        info.state = 'error';
        info.error = err?.error_code === 401 || /401|Unauthorized/i.test(String(err?.message))
          ? 'Token respins de Telegram (401).' : String(err?.description ?? err?.message ?? err);
        logger.error('Botul nu a pornit:', info.error);
      });
  }

  async function stop() {
    const h = handle;
    if (!h) return;
    handle = null;
    runtimeFlags.botRunning = false;
    try { await h.bot.stop(); } catch {}
    if (h.mcp) {
      await new Promise((r) => {
        h.mcp.httpServer.close(() => r());
        h.mcp.httpServer.closeAllConnections?.();
      });
    }
    info.state = env.BOT_TOKEN ? 'stopped' : 'needs_token';
    info.startedAt = null;
  }

  async function restart() {
    await stop();
    await start();
  }

  /** Salvează un token nou (după validare) și repornește. */
  async function setToken(token) {
    const me = await checkToken(token);
    saveEnvVar('BOT_TOKEN', token);
    env.BOT_TOKEN = token;
    await stop();
    await start().catch(() => {});
    return me;
  }

  return {
    start, stop, restart, setToken, saveEnvVar,
    get handle() { return handle; },
    status() {
      const cfg = handle?.config;
      const port = cfg?.port ?? Number(env.PORT ?? 3000);
      const transport = cfg?.transport ?? (env.MCP_TRANSPORT ?? 'http');
      return {
        version: SERVER_INFO.version,
        state: info.state,
        error: info.error,
        bot: { username: info.botUsername },
        tokenSet: Boolean(env.BOT_TOKEN),
        tokenHint: tokenHint(env.BOT_TOKEN),
        transport,
        port,
        mcpUrl: transport === 'http' ? `http://127.0.0.1:${port}/mcp` : null,
        mcpUrls: transport === 'http' ? mcpUrls(cfg?.host ?? (env.HOST || '127.0.0.1'), port) : [],
        ownerClaimed: handle?.deps.state.isClaimed === true,
        destinationKnown: handle?.deps.state.chatId != null,
        uptimeS: info.startedAt ? Math.round((Date.now() - info.startedAt) / 1000) : 0,
        dataDir: dataDir(env),
      };
    },
    apiKey() {
      if (!transportIsHttp(env)) return null;
      if (!env.MCP_API_KEY) env.MCP_API_KEY = loadOrCreateApiKey(env).key; // cheia există și înainte de token
      return env.MCP_API_KEY;
    },
    async sendTest(text) {
      const h = handle;
      if (!h || h.deps.state.chatId == null) throw new Error('no_destination');
      await h.deps.telegram.sendMessage({ chatId: h.deps.state.chatId, text });
    },
  };
}

/** URL-urile la care poate fi atins MCP-ul, după adresa de bind. */
export function mcpUrls(host, port) {
  const mk = (h) => `http://${h.includes(':') ? `[${h}]` : h}:${port}/mcp`;
  if (host === '0.0.0.0' || host === '::') {
    const ips = [];
    for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? []) if (!a.internal && a.family === 'IPv4') ips.push(a.address);
    return ['127.0.0.1', ...ips].map(mk);
  }
  return [mk(host === 'localhost' ? '127.0.0.1' : host)];
}

function transportIsHttp(env) {
  return (env.MCP_TRANSPORT ?? 'http').trim().toLowerCase() === 'http';
}
