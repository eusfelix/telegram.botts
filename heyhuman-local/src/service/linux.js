/** systemd: unit de utilizator (implicit, + linger pentru pornire la boot) sau de sistem (root). */

import path from 'node:path';
import os from 'node:os';
import { SERVICE_NAME } from './paths.js';

const q = (s) => `"${String(s).replace(/(["\\$%])/g, '\\$1')}"`;

export function unitPath({ system, home = os.homedir() }) {
  return system
    ? `/etc/systemd/system/${SERVICE_NAME}.service`
    : path.posix.join(home, '.config/systemd/user', `${SERVICE_NAME}.service`);
}

export function renderUnit({ launch, dataDir, system }) {
  return `[Unit]
Description=HeyHuman Local (self-hosted Telegram MCP bridge)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${dataDir}
ExecStart=${[launch.cmd, ...launch.args].map(q).join(' ')}
Restart=always
RestartSec=5

[Install]
WantedBy=${system ? 'multi-user.target' : 'default.target'}
`;
}

/** Comenzile de rulat (în ordine). `ignoreFail` = best effort. */
export function installCommands({ system, user }) {
  const sc = system ? ['systemctl'] : ['systemctl', '--user'];
  return [
    { argv: [...sc, 'daemon-reload'] },
    { argv: [...sc, 'enable', SERVICE_NAME + '.service'] },
    { argv: [...sc, 'restart', SERVICE_NAME + '.service'] },
    // fără linger, serviciul de utilizator pornește doar după login, nu la boot
    ...(system ? [] : [{ argv: ['loginctl', 'enable-linger', user], ignoreFail: true, note: 'linger (start la boot fără login)' }]),
  ];
}

export function uninstallCommands({ system }) {
  const sc = system ? ['systemctl'] : ['systemctl', '--user'];
  return [
    { argv: [...sc, 'disable', '--now', SERVICE_NAME + '.service'], ignoreFail: true },
    { argv: [...sc, 'daemon-reload'], ignoreFail: true },
  ];
}

export function statusCommand({ system }) {
  return { argv: [...(system ? ['systemctl'] : ['systemctl', '--user']), 'is-active', SERVICE_NAME + '.service'] };
}
