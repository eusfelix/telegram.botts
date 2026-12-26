<p align="center"><img src="assets/banner.svg" alt="HeyHuman Local — your AI agent, one tap away on Telegram" width="100%"></p>

<p align="center">
  <b>English</b> · <a href="README.ro.md">Română</a> ·
  <a href="https://heyhuman.felixpopovici.ro">Hosted version</a> ·
  <a href="LICENSE">MIT</a>
</p>

**HeyHuman Local** is a tiny self-hosted bridge between your AI agent and **your own Telegram bot**, over [MCP](https://modelcontextprotocol.io).
Your agent can message you, send photos and files, and ask questions with buttons — you answer from your phone, the answer goes straight back.
One bot, one owner, **no database**, everything runs on your machine and binds to **localhost** by default.

<p align="center"><img src="assets/screenshots/gui-light.png" alt="The HeyHuman Local GUI" width="720"></p>

## Install

You need one thing: a **bot token** from [@BotFather](https://t.me/BotFather) (`/newbot`, copy the token).
Then pick your system. Downloads are on the [latest release](https://github.com/eusfelix/heyhuman/releases/latest) — no Node.js required.

<details open><summary><b>Windows</b> (PowerShell)</summary>

```powershell
Invoke-WebRequest https://github.com/eusfelix/heyhuman/releases/latest/download/heyhuman-local-windows-x64.exe -OutFile heyhuman-local.exe
.\heyhuman-local.exe
```
SmartScreen may warn about an unsigned app: *More info → Run anyway*.
</details>

<details><summary><b>macOS</b> (Terminal — Apple Silicon; use <code>macos-x64</code> on Intel)</summary>

```bash
curl -L -o heyhuman-local https://github.com/eusfelix/heyhuman/releases/latest/download/heyhuman-local-macos-arm64
chmod +x heyhuman-local && xattr -d com.apple.quarantine heyhuman-local 2>/dev/null
./heyhuman-local
```
</details>

<details><summary><b>Linux</b> (x64; use <code>linux-arm64</code> on ARM, e.g. Raspberry Pi)</summary>

```bash
curl -L -o heyhuman-local https://github.com/eusfelix/heyhuman/releases/latest/download/heyhuman-local-linux-x64
chmod +x heyhuman-local
./heyhuman-local
```
</details>

<details><summary><b>Docker</b></summary>

```bash
curl -O https://raw.githubusercontent.com/eusfelix/heyhuman/main/heyhuman-local/docker-compose.yml
docker compose up -d
docker compose logs heyhuman-local | head     # shows the generated access key on first start
```
Open <http://127.0.0.1:3939>, sign in with that key, paste the token. Image: `ghcr.io/eusfelix/heyhuman-local`.
</details>

<details><summary><b>Any OS with Node ≥ 22</b></summary>

```bash
curl -LO https://github.com/eusfelix/heyhuman/releases/latest/download/heyhuman-local.mjs
node heyhuman-local.mjs
```
</details>

Every asset has a `.sha256`; `SHA256SUMS.txt` is attached to the release.

### First run

Run the binary with no arguments: it opens the **GUI at <http://127.0.0.1:3939>**. Paste your bot token, press *Save & start*,
then send `/start` to your bot in Telegram (that makes you the owner). Done — the goat will celebrate.

Prefer the terminal? `BOT_TOKEN=123456:ABC… ./heyhuman-local` works too (Windows: `$env:BOT_TOKEN="…"; .\heyhuman-local.exe`).
On first start an **access key** is generated and saved to `~/.heyhuman-local/mcp-api-key` (mode 0600).

### Start automatically after a restart

```bash
./heyhuman-local install --token 123456:ABC…      # or press "Enable autostart" in the GUI
./heyhuman-local status
```

| OS | What it sets up | Starts |
|---|---|---|
| Linux | systemd **user** unit + `loginctl enable-linger` (as root: a system unit) | at boot |
| macOS | LaunchAgent `dev.heyhuman.local` (`RunAtLoad` + `KeepAlive`) | at login |
| Windows | Scheduled Task `HeyHumanLocal` — hidden, no admin needed, restarts on failure | at logon |

It copies the binary to `~/.heyhuman-local/bin/`, keeps your token in `~/.heyhuman-local/.env` (0600) and logs to `~/.heyhuman-local/logs/`.
`--owner <telegram id>` locks the bot to you, `--port`, `--dry-run` shows exactly what would be written.

**Uninstall:** `./heyhuman-local uninstall` (stops and removes autostart, keeps your config) · `uninstall --purge` (also deletes `~/.heyhuman-local`, token and key).

## The GUI

<p align="center">
  <img src="assets/screenshots/gui-dark.png" alt="Dark mode" width="400">
  &nbsp;
  <img src="assets/screenshots/gui-mobile.png" alt="Mobile layout" width="170">
</p>

Setup token · live status · test message · autostart · network bind · ready-to-copy MCP configs · EN/RO · light/dark · responsive.
The goat reacts to what is going on:

<p align="center"><img src="assets/goats-row.svg" alt="hello, asking, sleeping, party, error" width="720"></p>

The GUI listens on **127.0.0.1 only** unless you decide otherwise (see [network access](#use-it-from-other-computers-vpn)); it rejects foreign `Host` headers
(DNS rebinding), needs a per-process CSRF token, has a strict CSP and **never shows or returns your bot token**.
`GUI=off` disables it; `GUI_PORT` changes the port.

## Connect your AI client

MCP URL: `http://127.0.0.1:3000/mcp` · header: `Authorization: Bearer <access key>` (the GUI shows both, with *Copy*).

```bash
# Claude Code
claude mcp add --transport http heyhuman http://127.0.0.1:3000/mcp --header "Authorization: Bearer YOUR_ACCESS_KEY"
```

```jsonc
// Cursor / VS Code / most MCP clients
{ "mcpServers": { "heyhuman": { "url": "http://127.0.0.1:3000/mcp", "headers": { "Authorization": "Bearer YOUR_ACCESS_KEY" } } } }
```

```jsonc
// Claude Desktop (via mcp-remote)
{ "mcpServers": { "heyhuman": { "command": "npx", "args": ["-y", "mcp-remote", "http://127.0.0.1:3000/mcp", "--header", "Authorization: Bearer YOUR_ACCESS_KEY"] } } }
```

Then ask your agent: *“send me a Telegram message saying hi”*. Tools: `send_message`, `send_photo`, `send_document`, `get_messages`,
`wait_for_reply`, `ask_question` (inline buttons), `wait_for_answer`, `get_me`. Typical loop: `send_message` → `wait_for_reply`; for decisions: `ask_question`.

**stdio instead of HTTP:** set `MCP_TRANSPORT=stdio`; your client spawns the binary (`"command": "/path/to/heyhuman-local"`, `"env": {"BOT_TOKEN": "…", "MCP_TRANSPORT": "stdio"}`). No port, no key. Don't run it next to an HTTP instance with the same token.

## Use it from other computers (VPN)

By default nothing is reachable from outside this machine. To reach it from another computer, change where the MCP server listens —
**GUI → Network access**, or `HOST` in `~/.heyhuman-local/.env`:

| `HOST` | Who can connect |
|---|---|
| `127.0.0.1` (default) | this computer only |
| `10.8.0.1` (your VPN IP) | only peers on that VPN |
| `0.0.0.0` | every network this machine is on — use a firewall/VPN |

The access key stays mandatory. Then point the client at `http://<that address>:3000/mcp`. The admin GUI stays local unless you tick
*“Also expose this admin page”* (`GUI_HOST`); when exposed it asks for the access key (rate-limited, `HttpOnly` + `SameSite=Strict` cookie) and only answers to IP-literal hosts
(add DNS names via `GUI_ALLOWED_HOSTS`). It is plain HTTP, so keep it inside a VPN (WireGuard, Tailscale, SoftEther…) or put TLS in front. **Don't publish it on the open internet.**

## Configuration

Environment variables or `.env` (`./.env`, then `~/.heyhuman-local/.env`). Only `BOT_TOKEN` is needed — and it can be set in the GUI.

| Variable | Default | Purpose |
|---|---|---|
| `BOT_TOKEN` | — | Token from @BotFather |
| `MCP_API_KEY` | auto-generated | Bearer key for the MCP endpoint |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | MCP bind address and port |
| `GUI` / `GUI_HOST` / `GUI_PORT` | `on` / `127.0.0.1` / `3939` | local web GUI (off by default in stdio mode) |
| `OWNER_TELEGRAM_ID` | — | Lock the bot to your numeric Telegram id (otherwise the first `/start` wins) |
| `CHAT_ID` | — | Fixed destination chat (e.g. a group) |
| `MCP_TRANSPORT` | `http` | `http` or `stdio` |
| `HEYHUMAN_HOME` | `~/.heyhuman-local` | data dir: key, `.env`, logs, installed binary |
| `DEFAULT_LANGUAGE`, `LOG_LEVEL` | `en`, `info` | bot language (`en`/`ro`), log level |

## Troubleshooting

| Symptom | Fix |
|---|---|
| GUI says *port busy* / GUI doesn't open | another instance runs: `./heyhuman-local status`; or set `GUI_PORT` / `PORT` |
| Bot stays silent | send `/start` to **your** bot first (owner is claimed in memory; set `OWNER_TELEGRAM_ID` to make it permanent) |
| *Token rejected (401)* | token revoked or typo — `/token` in @BotFather, paste again in the GUI |
| `401 unauthorized` from the client | wrong key: GUI → *Access key → Show*, or `cat ~/.heyhuman-local/mcp-api-key` |
| Two copies fight (`409 Conflict`) | the same token is polled twice: stop the other instance (autostart service + manual run) |
| macOS *“cannot be opened”* | `xattr -d com.apple.quarantine heyhuman-local` |
| Linux service doesn't survive logout | `loginctl enable-linger $USER` (done by `install`; needs polkit permission) |
| Logs | `~/.heyhuman-local/logs/heyhuman-local.log` (Linux: also `journalctl --user -u heyhuman-local`) |

## Privacy & security

- **No database, no message logging.** Incoming messages live in RAM for ≤10 min and vanish on restart. On disk: your config, the access key and operational logs.
- **Localhost by default**, Bearer auth (constant-time compare) on `/mcp`, single owner, strangers are rejected.
- **No telemetry.** Outbound traffic goes only to `api.telegram.org` (long polling) — no inbound port or webhook needed.
- The bot token is stored with `0600` permissions and is never returned by the GUI or the API.

## Build from source

```bash
npm ci && npm test          # 93 tests
npm run build               # dist/heyhuman-local.mjs (single-file bundle, Node ≥ 22)
npm run build:sea           # standalone binary for the current OS (Node SEA)
```
Releases are built by `.github/workflows/release.yml` on a `v*` tag: tests on Windows/macOS/Linux, binaries for 5 targets, checksums, GitHub release, multi-arch Docker image.

**Platform status:** the service installers and the binaries are built per-OS in CI; day-to-day testing has been done on Linux. If something misbehaves on Windows or macOS, please open an issue with the log file.

## License

[MIT](LICENSE) — free for personal and commercial use.
