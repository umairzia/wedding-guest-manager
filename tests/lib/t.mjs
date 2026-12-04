// A very small test runner: test(name, fn), then run() prints results.
import assert from 'node:assert/strict';

const tests = [];
export const test = (name, fn) => tests.push({ name, fn });
export { assert };

export async function run(title) {
  let pass = 0;
  const failed = [];
  console.log('\n# ' + title);
  for (const t of tests) {
    const t0 = Date.now();
    try {
      await t.fn();
      pass++;
      console.log(`  ok   ${t.name} (${Date.now() - t0} ms)`);
    } catch (e) {
      failed.push(t.name);
      console.log(`  FAIL ${t.name}\n       ${String(e && e.stack || e).split('\n').slice(0, 6).join('\n       ')}`);
    }
  }
  console.log(`  ${pass} passed, ${failed.length} failed`);
  tests.length = 0;
  if (failed.length) process.exitCode = 1;
  return { pass, failed };
}
