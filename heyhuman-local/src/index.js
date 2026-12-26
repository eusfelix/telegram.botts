#!/usr/bin/env node
/**
 * Entry point: pornește Botul Telegram (long-polling) și Serverul MCP
 * (stdio sau http, după MCP_TRANSPORT) într-un singur proces.
 *
 * Fără bază de date: ownership-ul, limbile, mesajele și întrebările trăiesc
 * doar în memoria procesului (store-urile din services/) și dispar la restart.
 * Ambele Integrări vorbesc cu Internet-ul OUTBOUND (api.telegram.org), deci nu
 * e nevoie de webhook; în modul http, portul (default 3000) expune /mcp + /health.
 */

import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import net from 'node:net';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { ConfigError } from './config.js';
import { createLogger } from './lib/logger.js';
import { dataDir, loadOrCreateApiKey } from './lib/keyfile.js';
import { createRuntime } from './runtime.js';
import { createGuiServer } from './gui/server.js';
import { SERVER_INFO } from './mcp/server.js';
import { runServiceCli, serviceInfo, HELP as SERVICE_HELP } from './service/cli.js';

// Config: ./.env (cwd) are prioritate, apoi ~/.heyhuman-local/.env; variabilele deja setate câștigă.
dotenv.config({ quiet: true });
dotenv.config({ path: path.join(dataDir(), '.env'), quiet: true });

const arg = process.argv[2];
if (arg === '--version' || arg === '-v') {
  console.log(SERVER_INFO.version);
  process.exit(0);
}
if (arg === '--help' || arg === '-h') {
  console.log(`heyhuman-local — self-hosted Telegram MCP bridge

Usage:  BOT_TOKEN=123:abc heyhuman-local        (MCP http pe 127.0.0.1:3000/mcp)
        MCP_TRANSPORT=stdio BOT_TOKEN=... heyhuman-local

Config: variabile de mediu sau .env (./.env, ~/.heyhuman-local/.env). Vezi .env.example / README.
Env:    BOT_TOKEN (obligatoriu), MCP_API_KEY (auto-generat dacă lipsește), HOST, PORT,
        OWNER_TELEGRAM_ID, MCP_TRANSPORT, HEYHUMAN_HOME

${SERVICE_HELP}`);
  process.exit(0);
}
const logger = createLogger(process.env.LOG_LEVEL ?? 'info');

async function main() {
  // Subcomenzi de serviciu (autostart): install | uninstall | status.
  if (['install', 'uninstall', 'status'].includes(arg)) {
    try {
      process.exit(await runServiceCli(process.argv.slice(2)));
    } catch (err) {
      console.error(`Eroare: ${err.message}`);
      process.exit(1);
    }
  }

  const runtime = createRuntime({ logger });
  const transportHttp = (process.env.MCP_TRANSPORT ?? 'http').trim().toLowerCase() === 'http';
  const guiOn = (process.env.GUI ?? (transportHttp ? 'on' : 'off')).trim().toLowerCase() !== 'off';

  // PID file (folosit de `uninstall`/reinstalare ca să oprească procesul; best effort).
  const pidFile = path.join(dataDir(), 'heyhuman-local.pid');
  try {
    fs.mkdirSync(path.dirname(pidFile), { recursive: true });
    fs.writeFileSync(pidFile, String(process.pid));
    process.on('exit', () => {
      try { if (fs.readFileSync(pidFile, 'utf8').trim() === String(process.pid)) fs.rmSync(pidFile, { force: true }); } catch {}
    });
  } catch {}

  // 1. GUI local (setup token, status, config MCP, autostart) — doar loopback.
  let gui = null;
  const guiPort = Number(process.env.GUI_PORT ?? 3939);
  let guiHost = (process.env.GUI_HOST ?? '').trim() || '127.0.0.1';
  const openGui = () => guiOn && gui && `http://127.0.0.1:${guiPort}/`;
  if (guiOn) {
    const autostart = {
      state: async () => serviceInfo(),
      async apply(enable) {
        if (enable) {
          await runtime.stop();
          await gui.close();
          let code = 1;
          try { code = await runServiceCli(['install'], { log: (m) => logger.info(m) }); } catch (e) { logger.error('Autostart:', e.message); }
          if (code === 0) process.exit(0); // serviciul a preluat porturile
          await gui.listen(guiPort, guiHost); // eșec → revenim
          await runtime.start().catch(() => {});
        } else {
          await runServiceCli(['uninstall'], { log: (m) => logger.info(m) });
        }
      },
    };
    const localAddrs = () => Object.values(os.networkInterfaces()).flat().filter((a) => a && !a.internal && a.family === 'IPv4').map((a) => a.address);
    const network = {
      get: () => ({
        host: process.env.HOST || '127.0.0.1',
        guiHost: process.env.GUI_HOST || '127.0.0.1',
        addresses: localAddrs(),
      }),
      validate({ host, guiExposed }) {
        const h = String(host ?? '').trim();
        const wildcard = ['0.0.0.0', '::'].includes(h);
        const loop = ['127.0.0.1', '::1'].includes(h);
        if (!wildcard && !loop && !(net.isIP(h) && localAddrs().includes(h))) return { error: 'bad_host' };
        return { host: h, guiExposed: Boolean(guiExposed) && !loop };
      },
      async apply({ host, guiExposed }) {
        const newGui = guiExposed ? host : '127.0.0.1';
        const guiChanged = newGui !== (process.env.GUI_HOST || '127.0.0.1');
        runtime.saveEnvVar('HOST', host); process.env.HOST = host;
        runtime.saveEnvVar('GUI_HOST', newGui); process.env.GUI_HOST = newGui;
        if (host !== '127.0.0.1') logger.warn(`MCP ascultă pe ${host} — accesibil din rețea. Folosește VPN/firewall (HTTP simplu).`);
        await runtime.restart().catch(() => {});
        if (guiChanged) {
          await gui.close();
          await gui.listen(guiPort, newGui);
          logger.info(`GUI: ascultă acum pe ${newGui}:${guiPort}${gui.authRequired ? ' (login cu cheia de acces)' : ''}`);
        }
      },
    };
    gui = createGuiServer({ runtime, logger, autostart, network });
    try {
      await gui.listen(guiPort, guiHost);
      if (gui.authRequired) {
        logger.warn(`GUI ascultă pe ${guiHost}:${guiPort} — accesibil din rețea; intrarea cere cheia de acces (HTTP simplu: folosește VPN).`);
        if (transportHttp) { const k = loadOrCreateApiKey(); if (k.created) { logger.info(`Cheie de acces generată: ${k.key} (salvată în ${k.file})`); } }
      } else {
        logger.info(`GUI: http://127.0.0.1:${guiPort}/  (doar local)`);
      }
      if (process.stdout.isTTY && process.env.NO_BROWSER !== '1' && !process.env.INVOCATION_ID) openBrowser(`http://127.0.0.1:${guiPort}/`);
    } catch (err) {
      gui = null;
      logger.warn(`GUI indisponibil (${err.code ?? err.message}) — portul ${guiPort} e ocupat? Setează GUI_PORT sau GUI=off.`);
    }
  }

  // 2. Botul + serverul MCP.
  try {
    await runtime.start();
  } catch (err) {
    if (err instanceof ConfigError || !gui) {
      logger.error(err.message);
      if (!gui) process.exit(1);
    } else {
      logger.error(err.message ?? err);
    }
  }
  if (!process.env.BOT_TOKEN) {
    if (!gui) {
      logger.error('Lipsește BOT_TOKEN. Setează-l în mediu / .env sau pornește GUI-ul (GUI=on).');
      process.exit(1);
    }
    logger.info('Lipsește BOT_TOKEN — deschide GUI-ul ca să îl setezi.');
  }

  if (process.env.MCP_TRANSPORT === 'stdio') {
    // Când clientul MCP se deconectează (stdin se închide) ieșim, ca să nu rămână orphan / double-polling.
    const exitOnStdioClose = () => {
      logger.info('MCP stdio închis — opresc botul și ies.');
      runtime.stop().catch(() => {}).finally(() => process.exit(0));
    };
    process.stdin.on('end', exitOnStdioClose);
    process.stdin.on('close', exitOnStdioClose);
  }

  // Oprire grațioasă (semnale de la Docker/systemd).
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Primit ${signal} — opresc și ies.`);
    runtime.stop().catch(() => {}).finally(() => process.exit(0));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

function openBrowser(url) {
  try {
    const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    const c = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
    c.on('error', () => {});
    c.unref();
  } catch {}
}

main().catch((err) => {
  logger.error('Eroare fatală:', err.stack ?? err.message);
  process.exit(1);
});