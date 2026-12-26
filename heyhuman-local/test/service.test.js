import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan } from '../src/service/plan.js';
import { resolveLaunch } from '../src/service/paths.js';
import { renderLauncherVbs } from '../src/service/windows.js';

const base = { dataDir: '/home/u/.heyhuman-local', home: '/home/u', isSea: false, execPath: '/usr/bin/node', entry: '/x/heyhuman-local.mjs', uid: 1000, user: 'u', userId: 'PC\\u' };

test('launch: .mjs bundle se copiază în dataDir/bin și rulează cu node', () => {
  const l = resolveLaunch({ ...base, platform: 'linux' });
  assert.equal(l.cmd, '/usr/bin/node');
  assert.deepEqual(l.args, ['/home/u/.heyhuman-local/bin/heyhuman-local.mjs']);
  assert.equal(l.copyFrom, '/x/heyhuman-local.mjs');
});

test('launch: SEA → binarul însuși, fără args', () => {
  const l = resolveLaunch({ ...base, platform: 'win32', dataDir: 'C:\\Users\\u\\.heyhuman-local', isSea: true, execPath: 'C:\\dl\\heyhuman-local.exe' });
  assert.equal(l.cmd, 'C:\\Users\\u\\.heyhuman-local\\bin\\heyhuman-local.exe');
  assert.deepEqual(l.args, []);
});

test('launch: din surse nu copiază', () => {
  const l = resolveLaunch({ ...base, platform: 'linux', entry: '/repo/src/index.js' });
  assert.equal(l.copyTo, null);
  assert.deepEqual(l.args, ['/repo/src/index.js']);
});

test('linux user: unit + linger, fără secrete în unit', () => {
  const p = buildPlan({ ...base, platform: 'linux' });
  const unit = p.files[0];
  assert.equal(unit.path, '/home/u/.config/systemd/user/heyhuman-local.service');
  assert.match(unit.content, /Restart=always/);
  assert.match(unit.content, /WantedBy=default.target/);
  assert.match(unit.content, /ExecStart="\/usr\/bin\/node" "\/home\/u\/.heyhuman-local\/bin\/heyhuman-local.mjs"/);
  assert.doesNotMatch(unit.content, /BOT_TOKEN|MCP_API_KEY/);
  assert.ok(p.install.some((c) => c.argv.join(' ') === 'loginctl enable-linger u'));
  assert.ok(p.install.some((c) => c.argv.join(' ') === 'systemctl --user enable heyhuman-local.service'));
});

test('linux root: unit de sistem la boot', () => {
  const p = buildPlan({ ...base, platform: 'linux', uid: 0 });
  assert.equal(p.files[0].path, '/etc/systemd/system/heyhuman-local.service');
  assert.match(p.files[0].content, /multi-user.target/);
  assert.ok(!p.install.some((c) => c.argv[0] === 'loginctl'));
});

test('macOS: LaunchAgent cu RunAtLoad + KeepAlive, escape XML', () => {
  const p = buildPlan({ ...base, platform: 'darwin', home: '/Users/u', dataDir: '/Users/u/.heyhuman-local', uid: 501, execPath: '/opt/a&b/node' });
  const f = p.files[0];
  assert.equal(f.path, '/Users/u/Library/LaunchAgents/dev.heyhuman.local.plist');
  assert.match(f.content, /<key>RunAtLoad<\/key><true\/>/);
  assert.match(f.content, /<key>KeepAlive<\/key><true\/>/);
  assert.match(f.content, /\/opt\/a&amp;b\/node/);
  assert.deepEqual(p.install[1].argv, ['launchctl', 'bootstrap', 'gui/501', f.path]);
  assert.deepEqual(p.uninstall[0].argv.slice(0, 3), ['launchctl', 'bootout', 'gui/501']);
});

test('windows: task la logon, restart la eșec, launcher ascuns cu log', () => {
  const dataDir = 'C:\\Users\\u\\.heyhuman-local';
  const p = buildPlan({ ...base, platform: 'win32', dataDir, isSea: true, execPath: 'C:\\dl\\h.exe' });
  const [vbs, xml] = p.files;
  assert.equal(xml.encoding, 'utf16le');
  assert.match(xml.content, /<LogonTrigger>/);
  assert.match(xml.content, /<RestartOnFailure>/);
  assert.match(xml.content, /<ExecutionTimeLimit>PT0S<\/ExecutionTimeLimit>/);
  assert.match(xml.content, /<UserId>PC\\u<\/UserId>/);
  assert.match(vbs.content, /Run "cmd.exe \/c ""\"\"C:\\Users\\u\\.heyhuman-local\\bin\\heyhuman-local.exe\"\" >> \"\"C:\\Users\\u\\.heyhuman-local\\logs\\heyhuman-local.log\"\" 2>&1""", 0, False/);
  assert.equal(p.install[0].argv[0], 'schtasks');
  assert.deepEqual(p.uninstall[0].argv, ['schtasks', '/Delete', '/TN', 'HeyHumanLocal', '/F']);
  assert.deepEqual(p.killPid(42).argv, ['taskkill', '/PID', '42', '/T', '/F']);
});

test('vbs: ghilimele duble în căi sunt escape-uite', () => {
  const v = renderLauncherVbs({ launch: { cmd: 'C:\\a b\\n.exe', args: ['C:\\x y\\i.mjs'] }, logFile: 'C:\\l\\o.log' });
  assert.match(v, /Run "cmd.exe \/c ""\"\"C:\\a b\\n.exe\"\" \"\"C:\\x y\\i.mjs\"\" >> /);
});

test('platformă nesuportată → eroare', () => {
  assert.throws(() => buildPlan({ ...base, platform: 'freebsd' }), /nesuportat/);
});
