// Bundle într-un singur fișier: dist/heyhuman-local.mjs (rulează cu Node >= 22, fără node_modules).
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { createHash } from 'node:crypto';

mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/index.js'],
  outfile: 'dist/heyhuman-local.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  minify: false,
  legalComments: 'none',
  // Pachetele CJS din dependențe folosesc require() — îl furnizăm în bundle-ul ESM.
  banner: {
    js: "process.noDeprecation = true; import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'info',
});
// esbuild păstrează shebang-ul din src/index.js ca prima linie; banner-ul vine după.
const out = 'dist/heyhuman-local.mjs';
chmodSync(out, 0o755);
const sha = createHash('sha256').update(readFileSync(out)).digest('hex');
writeFileSync(out + '.sha256', `${sha}  heyhuman-local.mjs\n`);
console.log(`sha256 ${sha}`);
