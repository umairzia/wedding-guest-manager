// Runs every test file one after another and prints a summary.
// Usage: node tests/run-all.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const files = [
  'unit/app-logic.test.mjs',
  'unit/backend.test.mjs',
  'e2e/import-parity.test.mjs',
  'e2e/features.test.mjs',
  'e2e/devices.test.mjs',
  'e2e/setup-link.test.mjs',
  'e2e/layout.test.mjs',
  'e2e/perf.test.mjs'
];

const summary = [];
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(here, f)], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', timeout: 15 * 60 * 1000 });
  process.stdout.write(r.stdout || '');
  const m = /(\d+) passed, (\d+) failed/.exec(r.stdout || '');
  summary.push([f, m ? +m[1] : 0, m ? +m[2] : 1, r.status]);
}
console.log('\nSummary');
let failed = 0;
for (const [f, p, x, code] of summary) {
  console.log(`  ${x || code ? 'FAIL' : 'ok  '} ${f}: ${p} passed, ${x} failed`);
  failed += x + (code && !x ? 1 : 0);
}
process.exitCode = failed ? 1 : 0;
