// Read-only sandbox run of ReviewLane on a public repo's latest merged PRs.
// Nothing is posted anywhere: results go to a local folder.
// For each PR: the lane (rules + the repo's own history model), the PR's tests on the new code,
// the same tests on the old code (a test that fails on old code and passes on new code is a
// proven behavior change), blast radius and split proposal.
// Usage: tsx scripts/sandbox-run.ts <repoDir> <name> <modelFile> <count> <outDir>
import { execFileSync, spawnSync } from 'node:child_process';
import { readlinkSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { History } from '../src/risk/features.js';
import { DEFAULT_RULES } from '../src/risk/rules.js';
import { decideLane } from '../src/risk/score.js';
import { loadHistory, type HistoryPR } from '../src/replay/history.js';
import { blastRadius } from '../src/evidence/blast.js';
import { proposeSplit } from '../src/split/split.js';
import { parseUnifiedDiff } from '../src/core/diff.js';

const [repo, name, modelFile, countArg, outDir] = process.argv.slice(2);
// Hono: RL_PKG_GROUPS=adapters RL_VITEST_PROJECT=main. Repos whose root config runs every package: leave both empty.
const PKG_GROUPS = process.env.RL_PKG_GROUPS ?? '', PROJECT = process.env.RL_VITEST_PROJECT ?? '';
const model = JSON.parse(readFileSync(modelFile, 'utf8'));
const git = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 30 }).trim();
const DAY = 86400e3;
const isBad = (p: HistoryPR) => !!(p.revertedBy || p.fixedBy);

const prs = loadHistory(repo, name, '2025-06-01').filter(p => !p.isRevert).sort((a, b) => Date.parse(a.mergedAt) - Date.parse(b.mergedAt));
const targets = prs.slice(-Number(countArg));
mkdirSync(outDir, { recursive: true });
const work = '/tmp/rl-sandbox'; rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });

// History as it stood when the PR was opened: merges before it, and bad outcomes known by then.
function historyBefore(t: number) {
  const h = new History();
  for (const p of prs) {
    const m = Date.parse(p.mergedAt); if (m >= t) break;
    h.recordMerged(p);
    if (isBad(p) && m + Math.min(p.revertDays ?? 99, p.fixDays ?? 99) * DAY < t) h.recordBad(p);
  }
  return h;
}

// Give a worktree its own node_modules folders that reuse the installed packages, but keep links
// to the repo's own workspace packages pointing inside the worktree, so the old code tests old code.
function linkModules(src: string, dst: string) {
  const dirs = execFileSync('find', [src, '-maxdepth', '4', '-name', 'node_modules', '-not', '-path', '*/node_modules/*'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  const mirror = (from: string, to: string) => {
    mkdirSync(to, { recursive: true });
    for (const e of readdirSync(from, { withFileTypes: true })) {
      const f = join(from, e.name), t = join(to, e.name);
      if (existsSync(t)) continue;
      if (e.isSymbolicLink()) { const target = readlinkSync(f); if (!target.startsWith('/') && !target.includes('.pnpm')) { symlinkSync(target, t); continue; } }
      if (e.isDirectory() && e.name.startsWith('@')) { mirror(f, t); continue; }
      symlinkSync(f, t);
    }
  };
  for (const d of dirs) { const rel = d.slice(src.length + 1); if (existsSync(join(dst, dirname(rel)))) mirror(d, join(dst, rel)); }
}

// Adapter packages import 'hono' from its built dist. Point those imports at this worktree's own
// source instead, so the old code is tested as old and the new code as new.
function adapterConfig(root: string, pkg: string) {
  const exp = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).exports ?? {};
  const alias = Object.entries(exp).map(([k, v]: [string, any]) => {
    const d = typeof v === 'string' ? v : v.default ?? v.import;
    return { find: new RegExp('^' + ('hono' + k.slice(1)).replace(/[/.]/g, m => '\\' + m) + '$').source, replacement: join(root, String(d).replace(/^\.\/dist\//, 'src/').replace(/\.js$/, '.ts')) };
  }).filter(a => existsSync(a.replacement));
  alias.push({ find: '^hono\\/(.*)$', replacement: join(root, 'src') + '/$1' }); // wildcard exports like hono/utils/*
  const cfg = join(root, pkg, 'rl-sandbox.vitest.config.mjs');
  writeFileSync(cfg, `import { defineConfig } from 'vitest/config'\nexport default defineConfig({ resolve: { alias: ${JSON.stringify(alias)}.map(a => ({ find: new RegExp(a.find), replacement: a.replacement })) }, test: { globals: true } })\n`);
  return cfg;
}

function vitest(root: string, files: string[]) {
  const res = { passed: 0, failed: 0, failedNames: [] as string[], loadErrors: [] as string[], ran: false };
  // Group by the package that owns the test, so each runs with its own config.
  const groups = new Map<string, string[]>();
  for (const f of files) { const m = PKG_GROUPS ? f.match(new RegExp(`^((?:${PKG_GROUPS})\\/[^/]+)\\/`)) : null; const k = m ? m[1] : '.'; groups.set(k, [...(groups.get(k) ?? []), m ? f.slice(k.length + 1) : f]); }
  for (const [pkg, fs] of groups) {
    const cwd = join(root, pkg), out = join(work, `vt-${Date.now()}.json`);
    const args = ['vitest', 'run', '--coverage.enabled=false', '--reporter=json', `--outputFile=${out}`, ...(pkg === '.' ? (PROJECT ? ['--project', PROJECT] : []) : ['--config', adapterConfig(root, pkg)]), ...fs];
    spawnSync('npx', args, { cwd, encoding: 'utf8', timeout: 240_000, env: { PATH: process.env.PATH!, HOME: process.env.HOME!, CI: 'true' } });
    if (!existsSync(out)) { res.loadErrors.push(`${pkg}: vitest did not run`); continue; }
    const j = JSON.parse(readFileSync(out, 'utf8')); res.ran = true;
    res.passed += j.numPassedTests; res.failed += j.numFailedTests;
    for (const t of j.testResults) {
      if (t.status === 'failed' && !t.assertionResults.length) res.loadErrors.push(t.name.replace(root + '/', ''));
      for (const a of t.assertionResults) if (a.status === 'failed') res.failedNames.push(a.fullName);
    }
  }
  return res;
}

const results: any[] = [];
for (const pr of targets) {
  const sha = pr.sha, t0 = Date.now();
  const base = join(work, `${pr.number}-base`), head = join(work, `${pr.number}-head`);
  git('worktree', 'add', '-q', '--detach', base, `${sha}^1`); git('worktree', 'add', '-q', '--detach', head, sha);
  try {
    linkModules(repo, base); linkModules(repo, head);
    const files = parseUnifiedDiff(git('diff', '-U0', '--no-renames', `${sha}^1`, sha));
    const isTest = (p: string) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(p);
    const tests = new Set(files.map(f => f.path).filter(p => isTest(p) && existsSync(join(head, p))));
    for (const f of files) if (!isTest(f.path)) { const t = f.path.replace(/\.([cm]?[jt]sx?)$/, '.test.$1'); if (t !== f.path && existsSync(join(head, t))) tests.add(t); }
    const testList = [...tests];
    const onNew = vitest(head, testList);
    // The PR's own tests against the old code: copy the new test files over the old ones.
    for (const tf of testList) { mkdirSync(dirname(join(base, tf)), { recursive: true }); copyFileSync(join(head, tf), join(base, tf)); }
    const onOld = vitest(base, testList);
    const newBehavior = onOld.failedNames.filter(n => !onNew.failedNames.includes(n));
    const blast = blastRadius(head, files.filter(f => /\.[cm]?[jt]sx?$/.test(f.path)));
    const split = proposeSplit(head, files, DEFAULT_RULES.splitAboveLines, DEFAULT_RULES.greenMaxLines);
    const hist = historyBefore(Date.parse(pr.mergedAt));
    const risk = decideLane({ ...pr, files }, hist, model, DEFAULT_RULES);
    // Lane exactly as the product decides it today (same order as src/evidence/run.ts).
    const already = onNew.failedNames.filter(n => onOld.failedNames.includes(n));
    const behaviorChanged = newBehavior.length > 0 || onOld.loadErrors.length > 0;
    const baseLane = risk.lane;
    const today = (() => {
      let lane = baseLane; const why: string[] = [];
      if (onNew.failed - already.length > 0) { lane = 'red'; why.push(`${onNew.failed - already.length} test(s) newly fail`); }
      if (behaviorChanged && lane === 'green') { lane = 'yellow'; why.push('the PR\'s tests show behavior changed from the old code'); }
      const codeChanged = files.some(f => !isTest(f.path) && /\.[cm]?[jt]sx?$/.test(f.path));
      if (codeChanged && lane === 'green' && (onNew.passed + onNew.failed === 0 || already.length > 0)) { lane = 'yellow'; why.push(onNew.passed + onNew.failed === 0 ? 'not green because no tests ran for this code' : `not green because ${already.length} test(s) could not run properly (they failed before this PR too)`); }
      if (split.needed && lane !== 'red') { lane = 'red'; why.push(`split proposed: ${split.reason}`); }
      return { lane, why };
    })();
    // Lane with the two fixes this run points to: failures that also fail on the old code are not
    // the PR's (here they need a build first), and a split is proposed only above the line limit.
    const fixed = (() => {
      let lane = baseLane; const why: string[] = [];
      if (onNew.failed - already.length > 0) { lane = 'red'; why.push(`${onNew.failed - already.length} test(s) newly fail`); }
      if (behaviorChanged && lane === 'green') { lane = 'yellow'; why.push('the PR\'s tests show behavior changed from the old code'); }
      return { lane, why };
    })();
    const notChecked: string[] = [];
    if (!testList.length) notChecked.push('No tests touch the changed code, so behavior was not checked');
    if (files.some(f => !isTest(f.path) && /\.[cm]?[jt]sx?$/.test(f.path)) && !files.some(f => isTest(f.path))) notChecked.push('No tests were added or changed with this code');
    notChecked.push('No recorded API traffic or pages for this repo, so no request replay or screenshots');
    const r = { number: pr.number, title: pr.title, author: pr.author.replace(/ <.*/, ''), mergedAt: pr.mergedAt, lines: files.reduce((s, f) => s + f.added + f.deleted, 0), files: files.length,
      lane: today.lane, laneWhy: today.why, laneAfterFixes: fixed.lane, laneAfterFixesWhy: fixed.why, historyLane: baseLane, probability: +risk.probability.toFixed(3), reasons: risk.reasons.map((x: any) => x.text),
      tests: { files: testList, onNew: { passed: onNew.passed, failed: onNew.failed, alreadyFailingOnOld: already, loadErrors: onNew.loadErrors }, onOld: { passed: onOld.passed, failed: onOld.failed, loadErrors: onOld.loadErrors }, newBehavior },
      blast: { changedFunctions: blast.changed.length, callers: blast.callers.length, entryPoints: blast.entryPoints.length, sampleCallers: blast.callers.slice(0, 5).map(c => `${c.name} (${c.file})`) },
      split: split.needed ? { reason: split.reason, parts: split.parts.map(p => ({ title: p.title, files: p.files, lines: p.lines })) } : null, notChecked, laterOutcome: pr.revertedBy ? `reverted by #${pr.revertedBy}` : pr.fixedBy ? `fixed by #${pr.fixedBy}` : null, seconds: Math.round((Date.now() - t0) / 1000) };
    results.push(r);
    console.log(`#${r.number} ${r.lane}->${r.laneAfterFixes} hist ${baseLane} tests new ${onNew.passed}/${onNew.failed} old ${onOld.passed}/${onOld.failed} newBehavior ${newBehavior.length} ${r.seconds}s`);
  } finally {
    git('worktree', 'remove', '--force', base); git('worktree', 'remove', '--force', head);
  }
}
writeFileSync(join(outDir, `${name.replace('/', '_')}.sandbox.json`), JSON.stringify(results, null, 2));
