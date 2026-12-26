/**
 * Aplică bot/db/schema.sql la pornire (idempotent: toate tabelele sunt
 * CREATE TABLE IF NOT EXISTS) și migrările pentru bazele existente.
 *
 * De ce: pe Enhance nu avem SSH, deci nu rulează `mysql < schema.sql` din
 * pipeline; fără tabele, fiecare comandă a botului și tool MCP eșuează cu
 * "Table ... doesn't exist". Aplicarea la pornire garantează că o bază goală
 * primește tabelele la primul restart al worker-ului, iar o bază deja
 * populată rămâne neatinsă (IF NOT EXISTS + migrări idempotente).
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const SCHEMA_PATH = fileURLToPath(new URL('../../db/schema.sql', import.meta.url));

/**
 * Îndepărtează liniile de comentariu `--` și împarte scriptul în instructiuni
 * separate. Conștient de ghilimele: un `;` ÎNTRUN string SQL (ex.
 * COMMENT '...; ...') nu desparte instructiunea; `\` și `''` sunt tratate ca
 * escape-uri în string.
 *
 * @param {string} sql
 * @returns {string[]} instructiuni individuale, liniile goale eliminate
 */
export function splitStatements(sql) {
  const noComments = sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');

  const statements = [];
  let current = '';
  let inString = false;

  for (let i = 0; i < noComments.length; i += 1) {
    const ch = noComments[i];
    if (inString) {
      current += ch;
      if (ch === '\\' && i + 1 < noComments.length) {
        current += noComments[i + 1];
        i += 1;
      } else if (ch === "'") {
        // `''` = ghilimele dublă escape-uită → rămâne în string
        if (noComments[i + 1] === "'") {
          current += "'";
          i += 1;
        } else {
          inString = false;
        }
      }
    } else if (ch === "'") {
      inString = true;
      current += ch;
    } else if (ch === ';') {
      statements.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  statements.push(current);

  return statements.map((s) => s.trim()).filter((s) => s.length > 0);
}

/** Există coloana în tabelă? (cere informatii din information_schema) */
async function columnExists(pool, table, column) {
  const [rows] = await pool.query(
    'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() ' +
      'AND table_name = ? AND column_name = ? LIMIT 1',
    [table, column]
  );
  return rows.length > 0;
}

/** Există indexul pe tabelă? */
async function indexExists(pool, table, indexName) {
  const [rows] = await pool.query(
    'SELECT 1 FROM information_schema.statistics WHERE table_schema = DATABASE() ' +
      'AND table_name = ? AND index_name = ? LIMIT 1',
    [table, indexName]
  );
  return rows.length > 0;
}

/**
 * Migrări idempotente pentru bazele create cu schema veche:
 * - coloana `users.replies_enabled` (implicit 1 = primirea mesajelor de pe
 *   Telegram este pornită; /replies off o dezactivează);
 * - coloanele de destinație ale agentului (chat_id, chat_type, chat_title);
 * - indexul unic pe (user_id, name) pentru agenți;
 * - indexul pe agents.chat_id;
 * - agenții vechi (fără chat_id) primesc DM-ul owner-ului ca destinație,
 *   ca să nu rămână fără unde trimite mesajele;
 * - tabela `messages` (mesaje de la useri) este ștearsă: mesajele nu se mai
 *   persistă deloc, stau doar în memoria procesului (max 10 minute).
 */
async function applyMigrations(pool) {
  if (!(await columnExists(pool, 'users', 'replies_enabled'))) {
    await pool.query(
      'ALTER TABLE users ADD COLUMN replies_enabled TINYINT(1) NOT NULL DEFAULT 1'
    );
  }

  for (const [column, definition] of [
    ['chat_id', 'BIGINT NULL'],
    ['chat_type', 'VARCHAR(16) NULL'],
    ['chat_title', 'VARCHAR(255) NULL'],
  ]) {
    if (!(await columnExists(pool, 'agents', column))) {
      await pool.query(`ALTER TABLE agents ADD COLUMN ${column} ${definition}`);
    }
  }

  // Index unic pe nume per user: dacă există duplicate (improbabil), CREATE
  // UNIQUE eșuează — ignorăm și lăsăm guard-ul din handler/registerAgent activ.
  try {
    if (!(await indexExists(pool, 'agents', 'uq_agents_user_name'))) {
      await pool.query('CREATE UNIQUE INDEX uq_agents_user_name ON agents(user_id, name)');
    }
  } catch {
    /* duplicate sau sintaxă nesuportată; guard-ul aplicației rămâne activ */
  }

  try {
    if (!(await indexExists(pool, 'agents', 'idx_agents_chat'))) {
      await pool.query('CREATE INDEX idx_agents_chat ON agents (chat_id)');
    }
  } catch {
    /* indexul e doar pentru performanță */
  }

  // Agenții creați înainte de modelul „agent → chat" n-au destinație: îi legăm
  // de chatul privat al owner-ului (comportamentul implicit dorit).
  await pool.query(
    'UPDATE agents a JOIN users u ON u.id = a.user_id ' +
      "SET a.chat_id = u.telegram_user_id, a.chat_type = 'private' " +
      'WHERE a.chat_id IS NULL AND u.telegram_user_id IS NOT NULL'
  );

  // PRIVACY: mesajele primite de la useri nu mai sunt persistate. Ștergem
  // tabela veche `messages` (cu tot conținutul) la primul start după update.
  await pool.query('DROP TABLE IF EXISTS messages');
}

/**
 * Citește schema.sql, execută fiecare instructiune pe pool-ul dat, apoi
 * aplică migrările idempotente pentru bazele existente.
 * @param {{ query: (sql: string, params?: any[]) => Promise<unknown> }} pool
 * @returns {Promise<number>} numărul de instructiuni din schema.sql executate
 */
export async function applySchema(pool) {
  const sql = await readFile(SCHEMA_PATH, 'utf8');
  const statements = splitStatements(sql);
  for (const statement of statements) {
    await pool.query(statement);
  }
  await applyMigrations(pool);
  return statements.length;
}
