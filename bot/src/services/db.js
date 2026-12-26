/**
 * Serviciu MySQL (mysql2/promise).
 * Pe Enhance: socket /run/mysqld/mysqld.sock; local: host/port opțional.
 * Toate accesele la date trec prin aici (handlerele nu construiesc SQL).
 *
 * Model: `users` = omul (ID Telegram + limbă, fără chei); `agents` = agenții AI
 * ai omului — fiecare cu nume, cheie tb_live_... stocată DOAR ca hash SHA-256
 * și chatul destinație (chat_id/chat_type/chat_title) în care a fost creat.
 * Mesajele primite de la useri NU se stochează în MySQL: trăiesc doar în
 * memoria efemeră a procesului (services/message-store.js, max 10 minute).
 */

import mysql from 'mysql2/promise';
import { hashApiKey } from '../lib/keys.js';

/**
 * @param {object} config — din loadConfig()
 */
export function createPool(config) {
  const { db } = config;
  const connection = db.socket
    ? { socketPath: db.socket }
    : { host: db.host ?? '127.0.0.1', port: db.port };

  return mysql.createPool({
    ...connection,
    user: db.user ?? undefined,
    password: db.password ?? '',
    database: db.name ?? undefined,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
  });
}

/** Fereastră de timp în ore, sanitizată (întreg pozitiv; altfel fallback). */
function sanitizeHours(hours, fallback = 24) {
  const h = Number(hours);
  return Number.isFinite(h) && h > 0 ? Math.floor(h) : fallback;
}

/**
 * Operații pe utilizatori, agenți și mesaje. `pool` injectabil pentru teste (fake pool).
 * @param {{ execute: (sql: string, params?: any[]) => Promise<any> }} pool
 */
export function createDbService(pool) {
  return {
    // ── users (omul) ─────────────────────────────────────────────────────────

    /** Utilizator nou, fără chei (cheile aparțin agenților, creați cu /agent new). */
    async createUser({ telegramUserId, language = 'en' }) {
      const [result] = await pool.execute(
        'INSERT INTO users (telegram_user_id, language) VALUES (?, ?)',
        [telegramUserId, language]
      );
      return { id: result.insertId, language };
    },

    /** Utilizatorul după ID-ul Telegram (pentru handlere). */
    async findUserByTelegramId(telegramUserId) {
      const [rows] = await pool.execute(
        'SELECT id, language, replies_enabled, revoked_at FROM users WHERE telegram_user_id = ? AND revoked_at IS NULL',
        [telegramUserId]
      );
      return rows[0] ?? null;
    },

    async setLanguage(userId, language) {
      await pool.execute('UPDATE users SET language = ? WHERE id = ?', [language, userId]);
    },

    /** Pornește/oprește primirea mesajelor de pe Telegram către agenții userului (/replies). */
    async setRepliesEnabled(userId, enabled) {
      await pool.execute('UPDATE users SET replies_enabled = ? WHERE id = ?', [
        enabled ? 1 : 0,
        userId,
      ]);
    },

    /** Mesajele de pe Telegram mai au voie să ajungă la agenții acestui user? (implicit da) */
    async isRepliesEnabled(userId) {
      const [rows] = await pool.execute(
        'SELECT replies_enabled FROM users WHERE id = ? AND revoked_at IS NULL LIMIT 1',
        [userId]
      );
      if (rows.length === 0) return false;
      return Number(rows[0].replies_enabled) !== 0;
    },

    // ── agents (agenții AI ai userului) ─────────────────────────────────────

    /**
     * Înregistrează un agent nou, legat de chatul în care a fost creat.
     * `apiKeyHash` vine deja hash-uit de caller (handler-ul generează cheia și
     * apelează hashApiKey — cheia în clar nu ajunge în DB).
     */
    async registerAgent({ userId, name, apiKeyHash, chatId, chatType, chatTitle = null }) {
      const [result] = await pool.execute(
        'INSERT INTO agents (user_id, name, api_key_hash, chat_id, chat_type, chat_title) ' +
          'VALUES (?, ?, ?, ?, ?, ?)',
        [userId, name, apiKeyHash, chatId, chatType, chatTitle]
      );
      return { id: result.insertId, name };
    },

    /** Există deja un agent cu acest nume pentru user? (nume unice per user). */
    async findAgentByName(userId, name) {
      const [rows] = await pool.execute(
        'SELECT id, name FROM agents WHERE user_id = ? AND name = ? LIMIT 1',
        [userId, name]
      );
      return rows[0] ?? null;
    },

    /**
     * Auth MCP: cheia în clar → hash intern → rândul agentului + userul owner.
     * Exclud agenții și userii revocați. Contract pentru echipa MCP:
     * câmpurile returnate sunt { agent_id, agent_name, user_id, language,
     * chat_id, chat_type, chat_title } sau null.
     */
    async findAgentByKey(apiKey) {
      const [rows] = await pool.execute(
        'SELECT a.id AS agent_id, a.name AS agent_name, u.id AS user_id, u.language, ' +
          'a.chat_id, a.chat_type, a.chat_title ' +
          'FROM agents a JOIN users u ON u.id = a.user_id ' +
          'WHERE a.api_key_hash = ? AND a.revoked_at IS NULL AND u.revoked_at IS NULL ' +
          'LIMIT 1',
        [hashApiKey(apiKey)]
      );
      return rows[0] ?? null;
    },

    /** Best-effort: marchează folosirea agentului (last_used_at); nu aruncăm erori. */
    async touchAgent(agentId) {
      try {
        await pool.execute(
          'UPDATE agents SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?',
          [agentId]
        );
        return true;
      } catch {
        return false;
      }
    },

    /** Toți agenții unui user (inclusiv revocați — ei se marchează ✗ în UI). */
    async listAgents(userId) {
      const [rows] = await pool.execute(
        'SELECT id, name, api_key_hash, chat_id, chat_type, chat_title, created_at, last_used_at, revoked_at ' +
          'FROM agents WHERE user_id = ? ORDER BY created_at, id',
        [userId]
      );
      return rows;
    },

    /**
     * Revocă un agent. `ref` = id numeric sau nume (case-insensitive).
     * Returnează true dacă a revocat cel puțin un agent.
     * Notă: numele nu sunt unice la nivel de schemă — dacă există duplicate de nume,
     * revocarea după nume se aplică tuturor agenților nevocați cu acel nume.
     */
    async revokeAgent({ userId, ref }) {
      const value = String(ref ?? '').trim();
      if (!value) return false;
      const byId = /^\d+$/.test(value);
      const sql = byId
        ? 'UPDATE agents SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND revoked_at IS NULL'
        : 'UPDATE agents SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND LOWER(name) = LOWER(?) AND revoked_at IS NULL';
      const [result] = await pool.execute(sql, byId ? [userId, Number(value)] : [userId, value]);
      return result.affectedRows > 0;
    },

    /** Există cel puțin un agent activ (nerevocat) cu destinația în acest chat? */
    async hasAgentInChat(chatId) {
      const [rows] = await pool.execute(
        'SELECT 1 FROM agents WHERE chat_id = ? AND revoked_at IS NULL LIMIT 1',
        [chatId]
      );
      return rows.length > 0;
    },

    /** Numărul de agenți activi (nerevocați) legați de acest chat. */
    async countAgentsInChat(chatId) {
      const [rows] = await pool.execute(
        'SELECT COUNT(*) AS n FROM agents WHERE chat_id = ? AND revoked_at IS NULL',
        [chatId]
      );
      return Number(rows[0]?.n ?? 0);
    },

    /**
     * Numărul de agenți activi din chat ai unor useri care AU voie să primească
     * mesaje de pe Telegram (replies_enabled = 1). Doar aceștia contează pentru
     * stocarea/direcționarea mesajelor.
     */
    async countEnabledAgentsInChat(chatId) {
      const [rows] = await pool.execute(
        'SELECT COUNT(*) AS n FROM agents a JOIN users u ON u.id = a.user_id ' +
          'WHERE a.chat_id = ? AND a.revoked_at IS NULL AND u.revoked_at IS NULL ' +
          'AND u.replies_enabled = 1',
        [chatId]
      );
      return Number(rows[0]?.n ?? 0);
    },

    /**
     * Numărul de agenți „văzuți" de server în ultimele `hours` de ore
     * (last_used_at, atestat de touchAgent la fiecare request MCP — fără
     * heartbeat special din partea agenților), nevocați, cu owner nevocat.
     * Destinație: contorul public agregat de pe landing page (/stats).
     * `hours` e un întreg sanitizat (nu vine din request) — concatenarea în
     * SQL e secură; ferestrele negative/NaN cad pe 24.
     */
    async countActiveAgents(hours = 24) {
      const h = sanitizeHours(hours);
      const [rows] = await pool.execute(
        'SELECT COUNT(*) AS n FROM agents a JOIN users u ON u.id = a.user_id ' +
          'WHERE a.revoked_at IS NULL AND u.revoked_at IS NULL ' +
          'AND a.last_used_at >= DATE_SUB(NOW(), INTERVAL ' + h + ' HOUR)'
      );
      return Number(rows[0]?.n ?? 0);
    },

    // ── contoare agregate mesaje relayate (DOAR numere, fără conținut/ID-uri) ──

    /**
     * Incrementează contorul orar pentru direcția dată:
     * - 'out' = dus: mesaj trimis de agent către Telegram (send_message/photo/document, ask_question);
     * - 'in'  = întors: mesaj uman primit în chatul unui agent activ (reținut efemer).
     * Nimic despre conținut, user sau chat nu ajunge în DB — doar (oră, direcție, număr).
     * Best-effort ca touchAgent: nu aruncă, întoarce true/false.
     * Curăță buckets-urile mai vechi de 7 zile când se creează o oră nouă.
     */
    async recordRelayedMessage(direction) {
      if (direction !== 'out' && direction !== 'in') return false;
      try {
        const [result] = await pool.execute(
          'INSERT INTO message_counters (bucket_start, direction, count) ' +
            "VALUES (DATE_FORMAT(NOW(), '%Y-%m-%d %H:00:00'), ?, 1) " +
            'ON DUPLICATE KEY UPDATE count = count + 1',
          [direction]
        );
        // affectedRows = 1 la INSERT (oră nouă) → oportun pentru curățenie.
        if (result?.affectedRows === 1) {
          await pool
            .execute(
              'DELETE FROM message_counters WHERE bucket_start < DATE_SUB(NOW(), INTERVAL 7 DAY)'
            )
            .catch(() => {});
        }
        return true;
      } catch {
        return false;
      }
    },

    /**
     * Suma contoarelor pe ultimele `hours` ore (buckets orare), pe direcții:
     * `{ out, in }` (0 dacă nu există date). Doar numere agregate.
     */
    async countRelayedMessages(hours = 24) {
      const h = sanitizeHours(hours);
      const [rows] = await pool.execute(
        'SELECT direction, SUM(count) AS n FROM message_counters ' +
          'WHERE bucket_start >= DATE_SUB(NOW(), INTERVAL ' + h + ' HOUR) ' +
          'GROUP BY direction'
      );
      const totals = { out: 0, in: 0 };
      for (const row of rows ?? []) {
        if (row?.direction === 'out') totals.out = Number(row.n) || 0;
        else if (row?.direction === 'in') totals.in = Number(row.n) || 0;
      }
      return totals;
    },

    // ── health (pentru endpoint-ul /health al serverului MCP) ───────────────
    /**
     * Verifică conexiunea și prezența tabelelor așteptate. Nu aruncăm erroarea:
     * returnăm { connected:false, error } ca health-ul să poată răspunde 503 clar.
     */
    async health() {
      const expected = ['users', 'agents', 'pending_actions', 'message_counters'];
      try {
        const [rows] = await pool.execute(
          'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()'
        );
        const present = new Set(rows.map((r) => r.name));
        const missing = expected.filter((t) => !present.has(t));
        return {
          connected: true,
          tablesExpected: expected.length,
          tablesPresent: expected.length - missing.length,
          missing,
        };
      } catch (err) {
        return { connected: false, error: err?.message ?? String(err) };
      }
    },
  };
}
