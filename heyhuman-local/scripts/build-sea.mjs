// Binar single-file (Node SEA) pentru OS-ul/arhitectura curentă: dist/heyhuman-local-<os>-<arch>[.exe]
// Nu are nevoie de Node instalat pe mașina utilizatorului. Rulează pe fiecare OS în CI (matrix).
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, writeFileSync, mkdirSync, chmodSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const plat = process.platform; // linux | darwin | win32
const os = { linux: 'linux', darwin: 'macos', win32: 'windows' }[plat];
const out = `dist/heyhuman-local-${os}-${process.arch}${plat === 'win32' ? '.exe' : ''}`;

mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/index.js'],
  outfile: 'dist/sea-main.cjs',
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', legalComments: 'none', logLevel: 'warning',
  // SEA exige CJS; fără shebang (nu e fișier executabil de sine stătător).
  banner: { js: 'process.noDeprecation = true;' },
});
writeFileSync('dist/sea-config.json', JSON.stringify({
  main: 'dist/sea-main.cjs', output: 'dist/sea-prep.blob', disableExperimentalSEAWarning: true,
}));
execFileSync(process.execPath, ['--experimental-sea-config', 'dist/sea-config.json'], { stdio: 'inherit' });

copyFileSync(process.execPath, out);
chmodSync(out, 0o755);
if (plat === 'darwin') execFileSync('codesign', ['--remove-signature', out], { stdio: 'inherit' });

const postject = require.resolve('postject/dist/cli.js');
const args = [postject, out, 'NODE_SEA_BLOB', 'dist/sea-prep.blob', '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'];
if (plat === 'darwin') args.push('--macho-segment-name', 'NODE_SEA');
execFileSync(process.execPath, args, { stdio: 'inherit' });

if (plat === 'darwin') execFileSync('codesign', ['--sign', '-', out], { stdio: 'inherit' }); // ad-hoc (Apple Silicon cere semnătură)

const sha = createHash('sha256').update(readFileSync(out)).digest('hex');
writeFileSync(out + '.sha256', `${sha}  ${out.split('/').pop()}\n`);
console.log(`${out}\nsha256 ${sha}`);
