<p align="center"><img src="heyhuman-local/assets/banner.svg" alt="HeyHuman — your AI agent, one tap away on Telegram" width="100%"></p>

<p align="center">
  <a href="https://github.com/eusfelix/heyhuman/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/eusfelix/heyhuman?color=2a9a77&label=release"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-b8692e"></a>
  <img alt="Windows · macOS · Linux · Docker" src="https://img.shields.io/badge/runs_on-Windows_·_macOS_·_Linux_·_Docker-2a9a77">
  <a href="https://modelcontextprotocol.io"><img alt="MCP" src="https://img.shields.io/badge/protocol-MCP-8c4a1f"></a>
</p>

<h3 align="center">Your AI agent talks to you on Telegram. You answer from your phone.</h3>

HeyHuman is a **Telegram ↔ AI-agent bridge over [MCP](https://modelcontextprotocol.io)**. Your agent (Claude, Cursor, Codex, anything that speaks MCP)
sends you messages, photos and files, asks questions with buttons, and waits for your reply — so long-running agents can reach you instead of
sitting at a prompt. Messages are **never stored**: they live in RAM for a few minutes and vanish on restart.

<table>
<tr>
<td width="50%" valign="top">

### 🐐 HeyHuman Local — run it yourself
Single binary for **Windows, macOS and Linux** (or Docker). No database, no account.
Local GUI, autostart after reboot, binds to `127.0.0.1` by default, VPN-ready.

**[→ Install in a minute](heyhuman-local/README.md)** · [Română](heyhuman-local/README.ro.md)

</td>
<td width="50%" valign="top">

### ☁️ Hosted — just use it
Don't want to run anything? The free hosted version has the same tools, zero setup.

**[→ heyhuman.felixpopovici.ro](https://heyhuman.felixpopovici.ro)**

The multi-user server behind it lives in [`bot/`](bot/).

</td>
</tr>
</table>

<p align="center"><img src="heyhuman-local/assets/screenshots/gui-light.png" alt="HeyHuman Local GUI" width="720"></p>

## 30-second start

```bash
# 1. get a bot token from @BotFather on Telegram (/newbot)
# 2. download the binary for your OS from the latest release, then:
./heyhuman-local                       # opens the GUI at http://127.0.0.1:3939 → paste the token
./heyhuman-local install --token 123456:ABC…   # optional: start automatically after every restart
```

Then point your MCP client at `http://127.0.0.1:3000/mcp` with the access key the GUI shows (one-click copy for Claude Code, Cursor/VS Code, Claude Desktop).
Full guide, per-OS commands, VPN access and troubleshooting: **[heyhuman-local/README.md](heyhuman-local/README.md)**.

## Meet the goat

<p align="center"><img src="heyhuman-local/assets/goats-row.svg" alt="The HeyHuman goat: hello, asking, sleeping, party, oops" width="760"></p>

She waves when the bot is starting, asks for your token, sleeps when it is stopped, throws a party when your agent can reach you,
and gets dizzy when something breaks.

## Two variants, one protocol

| | [`heyhuman-local/`](heyhuman-local/) | [`bot/`](bot/) |
|---|---|---|
| **What** | Single-user self-hosted bridge | Multi-user version, running in production |
| **Ownership** | One bot, one owner (you); strangers are rejected | Many agents, many chats, per-agent API keys |
| **Storage** | None — RAM only (10-minute TTL), wiped on restart | MySQL |
| **Deploy** | Standalone binary (Windows/macOS/Linux, optional autostart), Docker, or Node ≥ 22 | The server behind [heyhuman.felixpopovici.ro](https://heyhuman.felixpopovici.ro) |
| **Best for** | Running your own private bridge | Seeing how the hosted version is built |

## MCP tools (both variants)

| Tool | What it does |
|---|---|
| `send_message` | Send text to your chat |
| `send_photo` | Send an image (https URL or base64) |
| `send_document` | Send a file (https URL or base64) |
| `get_messages` | Read recent messages (non-blocking) |
| `wait_for_reply` | Block until you write something |
| `ask_question` | Ask a question with inline buttons, and wait |
| `wait_for_answer` | Keep waiting for an answer to a timed-out question |
| `get_me` | Bot account info (verify the connection) |

**Typical loop:** `send_message` → `wait_for_reply` → respond → repeat. **For decisions:** `ask_question` → `wait_for_answer`.

## Privacy

- **No database, no content logging** — messages live in process memory only (short TTL) and are wiped on restart.
- **Bearer auth** on the MCP endpoint (constant-time compare); `heyhuman-local/` serves a single owner and listens on localhost unless you change it.
- **Outbound only** — the server connects out to `api.telegram.org` (long polling); no inbound ports, no webhook required.
- **Secrets stay local** — in `.env` / a `0600` file, never in the repo or logs. No telemetry.

## About this repository

This repo is a **public snapshot** of two folders from the heyhuman.felixpopovici.ro project, published automatically on every update.
Development happens in a private monorepo; this mirror receives fresh single-commit snapshots of `bot/` and `heyhuman-local/`, plus the files added here
(README, LICENSE, .gitignore, the release workflow). Releases (binaries + Docker image) are built here by GitHub Actions on a `v*` tag.

## License

MIT © 2026 HeyHuman contributors — see [LICENSE](LICENSE).
