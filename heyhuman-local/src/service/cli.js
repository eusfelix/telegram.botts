/**
 * CLI de serviciu: `install`, `uninstall`, `status`.
 *   heyhuman-local install [--token <BOT_TOKEN>] [--owner <telegram id>] [--port N] [--dry-run]
 *   heyhuman-local uninstall [--purge] [--dry-run]
 *   heyhuman-local status
 * Instalează aplicația ca serviciu de utilizator care pornește automat și se repornește la eșec.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { isSea } from 'node:sea';
import { dataDir as getDataDir, loadOrCreateApiKey } from '../lib/keyfile.js';
import { buildPlan } from './plan.js';

function parseArgs(argv) {
  const out = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split('=');
      if (['dry-run', 'purge', 'help'].includes(k)) out.flags[k] = true;
      else out.flags[k] = inline ?? argv[++i];
    } else out._.push(a);
  }
  return out;
}

function readEnvFile(file) {
  const map = new Map();
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=(.*)$/);
      if (m) map.set(m[1], m[2]);
    }
  } catch {}
  return map;
}

function writeEnvFile(file, map) {
  const body = [...map].map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
  fs.writeFileSync(file, body, { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch {}
}

function run(cmd, log) {
  const [bin, ...args] = cmd.argv;
  const r = spawnSync(bin, args, { encoding: 'utf8', windowsHide: true });
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  if (r.error || r.status !== 0) {
    if (cmd.ignoreFail) {
      log(`  (ignorat) ${cmd.argv.join(' ')}${cmd.note ? ' — ' + cmd.note : ''}: ${r.error?.message ?? text.split('\n')[0] ?? r.status}`);
      return false;
    }
    throw new Error(`Comanda a eșuat: ${cmd.argv.join(' ')}\n${r.error?.message ?? text}`);
  }
  return true;
}

export function context() {
  const platform = process.platform;
  const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
  return {
    platform,
    dataDir: getDataDir(),
    home: os.homedir(),
    isSea: isSea(),
    execPath: process.execPath,
    entry,
    uid: typeof process.getuid === 'function' ? process.getuid() : undefined,
    user: os.userInfo().username,
    userId: process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\${os.userInfo().username}` : os.userInfo().username,
  };
}

function stopRunning(plan, log) {
  for (const c of plan.uninstall) run(c, log);
  try {
    const pid = Number(fs.readFileSync(plan.pidFile, 'utf8').trim());
    if (pid > 0 && pid !== process.pid) {
      if (plan.killPid) run(plan.killPid(pid), log);
      else { try { process.kill(pid, 'SIGTERM'); } catch {} }
    }
  } catch {}
}

async function askToken() {
  if (!process.stdin.isTTY) return null;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question('BOT_TOKEN (de la @BotFather): ')).trim();
  } finally { rl.close(); }
}

async function waitHealth(port, ms = 20000) {
  const until = Date.now() + ms;
  let last = 'nicio conexiune';
  while (Date.now() < until) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health`);
      const j = await r.json().catch(() => ({}));
      last = `HTTP ${r.status}`;
      if (r.ok) return { ok: true, bot: j.bot?.username ?? null };
    } catch (e) { last = e.cause?.code ?? e.message; }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return { ok: false, last };
}

export const HELP = `Serviciu (autostart):
  heyhuman-local install [--token <BOT_TOKEN>] [--owner <telegram id>] [--port 3000] [--dry-run]
  heyhuman-local uninstall [--purge]      (--purge șterge și config + cheia din ~/.heyhuman-local)
  heyhuman-local status`;

export async function runServiceCli(argv, { log = console.log } = {}) {
  const { _: [cmd], flags } = parseArgs(argv);
  const ctx = context();
  const plan = buildPlan(ctx);
  const envFile = path.join(ctx.dataDir, '.env');

  if (cmd === 'status') {
    log(`Platformă: ${ctx.platform} · ${plan.kind} · pornește la: ${plan.startsAt}`);
    const installed = plan.files.every((f) => fs.existsSync(f.path));
    log(`Instalat: ${installed ? 'da' : 'nu'}`);
    run({ ...plan.status, ignoreFail: true }, log);
    const port = Number(readEnvFile(envFile).get('PORT') ?? 3000);
    const h = await waitHealth(port, 1500);
    log(h.ok ? `Health: ok (bot @${h.bot})` : `Health: ${h.last}`);
    return installed ? 0 : 1;
  }

  if (cmd === 'uninstall') {
    if (flags['dry-run']) {
      log(`[dry-run] ${plan.kind}: ${plan.uninstall.map((c) => c.argv.join(' ')).join(' ; ')}`);
      log(`[dry-run] șterge: ${plan.removeOnUninstall.join(', ')}${flags.purge ? `, ${ctx.dataDir}` : ''}`);
      return 0;
    }
    stopRunning(plan, log);
    for (const f of plan.removeOnUninstall) fs.rmSync(f, { force: true });
    if (flags.purge) fs.rmSync(ctx.dataDir, { recursive: true, force: true });
    log(`Dezinstalat (${plan.kind}).${flags.purge ? ' Config și cheia șterse.' : ` Config păstrat în ${ctx.dataDir} (folosește --purge ca să-l ștergi).`}`);
    return 0;
  }

  if (cmd !== 'install') {
    log(HELP);
    return cmd ? 2 : 0;
  }

  // ── install ──
  const existing = readEnvFile(envFile);
  const token = flags.token || process.env.BOT_TOKEN || existing.get('BOT_TOKEN') || (flags['dry-run'] ? '<BOT_TOKEN>' : await askToken());
  if (!token || (!/^\d+:\S{10,}$/.test(token) && !flags['dry-run'])) {
    throw new Error('BOT_TOKEN lipsă sau invalid. Folosește --token 123456:ABC… (creează un bot la @BotFather).');
  }
  const port = Number(flags.port ?? existing.get('PORT') ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port invalid.');
  const owner = flags.owner ?? existing.get('OWNER_TELEGRAM_ID');
  if (owner && !/^\d+$/.test(String(owner))) throw new Error('--owner trebuie să fie un ID numeric Telegram.');

  if (flags['dry-run']) {
    log(`[dry-run] ${plan.kind} · pornește la: ${plan.startsAt}`);
    log(`[dry-run] lansare: ${[plan.launch.cmd, ...plan.launch.args].join(' ')}`);
    if (plan.launch.copyFrom) log(`[dry-run] copiez ${plan.launch.copyFrom} → ${plan.launch.copyTo}`);
    log(`[dry-run] scriu ${envFile} (BOT_TOKEN, PORT${owner ? ', OWNER_TELEGRAM_ID' : ''})`);
    for (const f of plan.files) log(`[dry-run] fișier ${f.path}:\n${f.content}`);
    for (const c of plan.install) log(`[dry-run] $ ${c.argv.join(' ')}`);
    return 0;
  }

  fs.mkdirSync(plan.logDir, { recursive: true });
  stopRunning(plan, () => {}); // reinstalare curată: oprește versiunea veche înainte de copiere
  if (plan.launch.copyFrom) {
    fs.mkdirSync(path.dirname(plan.launch.copyTo), { recursive: true });
    fs.copyFileSync(plan.launch.copyFrom, plan.launch.copyTo);
    fs.chmodSync(plan.launch.copyTo, 0o755);
  }
  existing.set('BOT_TOKEN', token);
  existing.set('PORT', String(port));
  if (owner) existing.set('OWNER_TELEGRAM_ID', String(owner));
  writeEnvFile(envFile, existing);
  const { key } = loadOrCreateApiKey({ ...process.env, HEYHUMAN_HOME: ctx.dataDir });

  for (const f of plan.files) {
    fs.mkdirSync(path.dirname(f.path), { recursive: true });
    if (f.encoding === 'utf16le') fs.writeFileSync(f.path, '\ufeff' + f.content, 'utf16le');
    else fs.writeFileSync(f.path, f.content);
  }
  log(`Instalez serviciul: ${plan.kind}`);
  for (const c of plan.install) run(c, log);

  const h = await waitHealth(port);
  log(h.ok ? `✔ Pornit — bot @${h.bot}. Trimite-i /start în Telegram.` : `⚠ Serviciul e instalat dar nu răspunde încă (${h.last}). Vezi ${plan.logFile}`);
  log(`Pornește automat la: ${plan.startsAt}. Loguri: ${plan.logFile}`);
  log(`\nConfig pentru clientul MCP:\n${JSON.stringify({ mcpServers: { heyhuman: { url: `http://127.0.0.1:${port}/mcp`, headers: { Authorization: `Bearer ${key}` } } } }, null, 2)}`);
  return h.ok ? 0 : 1;
}

/** Starea autostart-ului pentru GUI. */
export function serviceInfo() {
  const ctx = context();
  const plan = buildPlan(ctx);
  return { installed: plan.files.every((f) => fs.existsSync(f.path)), platform: ctx.platform, kind: plan.kind, startsAt: plan.startsAt };
}
