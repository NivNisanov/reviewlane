import { prCodeEnv } from './sandbox.js';
import { spawnSync } from 'node:child_process';

export interface TestEvidence { passed: number; failed: number; names: { name: string; ok: boolean }[] }

export function runTests(files: string[]): TestEvidence {
  if (!files.length) return { passed: 0, failed: 0, names: [] };
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { encoding: 'utf8', env: prCodeEnv(), timeout: 120_000 });
  const names: { name: string; ok: boolean }[] = [];
  for (const line of (r.stdout ?? '').split('\n')) {
    const m = line.match(/^\s{4}(not ok|ok) \d+ - (.+)$/) ?? line.match(/^(not ok|ok) \d+ - (.+)$/);
    if (m && !m[2].endsWith('.mjs')) names.push({ name: m[2], ok: m[1] === 'ok' });
  }
  const pass = Number((r.stdout.match(/# pass (\d+)/) ?? [])[1] ?? 0), fail = Number((r.stdout.match(/# fail (\d+)/) ?? [])[1] ?? 0);
  return { passed: pass, failed: fail, names };
}
