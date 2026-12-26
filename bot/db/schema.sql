-- Schema MySQL pentru HeyHuman (bot/)
-- Rulare pe server (Enhance, prin socket): mysql -u USER -p NUME_DB < db/schema.sql
--
-- Model: un agent este legat de chatul în care a fost creat (/agent new):
--   agents.chat_id + chat_type (+ chat_title) = destinația mesajelor agentului.
--
-- PRIVACY: mesajele primite de la useri NU se stochează în baza de date.
-- Trăiesc doar în memoria efemeră a procesului worker (max 10 minute, vezi
-- src/services/message-store.js) și dispar la restart. Tabela veche `messages`
-- este ștearsă automat la pornire (src/services/schema.js).
--
-- ATENȚIE: IF NOT EXISTS — pe o bază existentă cu vechea schemă, migrările
-- (coloanele chat_* din agents, replies_enabled din users, indexul unic
-- user_id+name, backfill-ul agenților vechi către DM-ul owner-ului,
-- DROP TABLE messages) rulează automat la pornire în src/services/schema.js.
-- Tabela veche `chats` nu mai e folosită.

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  telegram_user_id BIGINT NULL UNIQUE COMMENT 'ID Telegram al utilizatorului (omul, nu agenții)',
  language VARCHAR(8) NOT NULL DEFAULT 'en',
  replies_enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = mesajele de pe Telegram pot ajunge la agenții userului (wait_for_reply/get_messages); /replies off le oprește',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Agenții AI ai unui utilizator. Cheia (tb_live_...) se stochează DOAR ca hash SHA-256
-- și este afișată o singură dată; la pierdere: revoci agentul și creezi unul nou.
-- Fiecare agent trimite mesajele doar către chatul în care a fost creat.
CREATE TABLE IF NOT EXISTS agents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(64) NOT NULL COMMENT 'numele ales de utilizator (trunchiat la 64 caractere)',
  api_key_hash CHAR(64) NULL UNIQUE COMMENT 'SHA-256 hex al cheii agentului; cheia in sine NU se stocheaza',
  chat_id BIGINT NULL COMMENT 'chatul destinație în care a fost creat agentul (/agent new)',
  chat_type VARCHAR(16) NULL COMMENT 'private|group|supergroup',
  chat_title VARCHAR(255) NULL COMMENT 'titlul chatului la creare (pentru afișare)',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at TIMESTAMP NULL DEFAULT NULL COMMENT 'ultima folosire prin MCP (touchAgent)',
  revoked_at TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_agents_user_name (user_id, name),
  KEY idx_agents_user (user_id),
  KEY idx_agents_chat (chat_id),
  CONSTRAINT fk_agents_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pending_actions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  chat_id BIGINT NOT NULL,
  action VARCHAR(64) NOT NULL COMMENT 'ex: await_reply (v2)',
  payload JSON NULL,
  expires_at TIMESTAMP NULL DEFAULT NULL,
  CONSTRAINT fk_pending_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Contoare agregate de mesaje relayate (privacy: DOAR numărul pe oră și direcție;
-- fără conținut, fără ID-uri de mesaj/user/chat). 'out' = dus (agent → Telegram),
-- 'in' = întors (Telegram → agent). /stats le însumează pe ultimele 24h; rândurile
-- mai vechi de 7 zile se șterg automat când apare o oră nouă.
CREATE TABLE IF NOT EXISTS message_counters (
  bucket_start DATETIME NOT NULL COMMENT 'începutul orei (YYYY-MM-DD HH:00:00)',
  direction ENUM('out', 'in') NOT NULL COMMENT 'out = agent → Telegram (dus); in = Telegram → agent (întors)',
  count INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_start, direction)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
