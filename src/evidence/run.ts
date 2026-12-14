import { spawnSync } from 'node:child_process';
import { prCodeEnv } from './sandbox.js';
// The evidence runner: what the GitHub Action runs in the customer's CI for every PR.
// Usage: tsx src/evidence/run.ts --base <dir> --head <dir> --pr <meta.json> --out <dir> [--model m.json] [--history h.json]
import { mkdirSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { diffDirs } from '../core/diff.js';
import type { PullRequest } from '../core/types.js';
import { History } from '../risk/features.js';
import { DEFAULT_RULES, isBotAuthor, type RulesConfig } from '../risk/rules.js';
import { decideLane } from '../risk/score.js';
import type { ModelFile } from '../risk/model.js';
import { proposeSplit } from '../split/split.js';
import { replayApi, type ApiEvidence } from './api.js';
import { buildVersion } from './build.js';
import { blastRadius } from './blast.js';
import { runTests } from './tests.js';
import { diffPages, type UiEvidence } from './ui.js';
import { sealBundle } from './bundle.js';

export interface PrMeta { number: number; title: string; author: string; authorType?: 'agent' | 'person'; body?: string; repo?: string }

const routeRe = (key: string) => { const [m, p] = key.split(' '); return new RegExp(`^${m} ${p.replace(/:[^/]+/g, '[^/]+')}$`); };

function runSetup(root: string, cmd?: string): { ok: boolean; seconds: number } | undefined {
  if (!cmd) return undefined;
  const t = Date.now();
  const r = spawnSync('sh', ['-c', String(cmd)], { cwd: root, env: prCodeEnv(), timeout: 300_000, encoding: 'utf8' });
  return { ok: r.status === 0, seconds: Math.round((Date.now() - t) / 1000) };
}

export async function runEvidence(opts: { base: string; head: string; meta: PrMeta; out: string; model: ModelFile; history?: History; keyFile?: string; skipUi?: boolean }) {
  const { base, head, meta, out } = opts;
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  // Settings come from the base branch, never from the PR, so a PR cannot loosen its own review.
  const cfgPath = join(base, '.reviewlane.yml');
  const cfg = existsSync(cfgPath) ? parseYaml(readFileSync(cfgPath, 'utf8')) : {};
  const rules: RulesConfig = { ...DEFAULT_RULES, ...(cfg.rules ?? {}) };
  // A repo can add protected paths but not remove the built-in ones or the settings file itself.
  rules.protectedPaths = [...new Set([...DEFAULT_RULES.protectedPaths, ...(cfg.rules?.protectedPaths ?? []), '.reviewlane.yml'])];
  const t0 = Date.now();

  const { files } = diffDirs(resolve(base), resolve(head));
  const work = join(out, '.work');
  // Optional setup step from the base branch's settings (e.g. a build that some tests need), run on both versions.
  const setup = { base: runSetup(base, cfg.setup), head: runSetup(head, cfg.setup) };
  const [bb, hb] = await Promise.all([buildVersion(base, cfg, join(work, 'base')), buildVersion(head, cfg, join(work, 'head'))]);
  const tests = { base: runTests(bb.tests), head: runTests(hb.tests) };
  // A test that already failed on the old code is not this PR's doing: show it, but don't count it against the PR.
  const failedBefore = new Set(tests.base.names.filter(n => !n.ok).map(n => n.name));
  const alreadyFailing = tests.head.names.filter(n => !n.ok && failedBefore.has(n.name)).map(n => n.name);
  const newlyFailing = Math.max(0, tests.head.failed - alreadyFailing.length);
  let api: ApiEvidence | undefined, ui: UiEvidence | undefined;
  if (bb.apiEntry && hb.apiEntry && cfg.api?.traffic) api = await replayApi(bb.apiEntry, hb.apiEntry, join(head, cfg.api.traffic), { testToken: cfg.api.testToken, ignoreFields: cfg.api.ignoreFields });
  if (!opts.skipUi && bb.webDir && hb.webDir) ui = await diffPages(bb.webDir, hb.webDir, cfg.web?.pages ?? [''], out);
  const blast = blastRadius(resolve(head), files);
  const split = proposeSplit(resolve(head), files, rules.splitAboveLines, rules.greenMaxLines);
  rmSync(work, { recursive: true, force: true });

  const pr: PullRequest = { repo: meta.repo ?? 'sample', number: meta.number, title: meta.title, author: meta.author, isBot: isBotAuthor(meta.author),
    mergedAt: new Date().toISOString(), sha: '', files };
  const uiChanged = ui ? ui.pages.reduce((s, p) => s + p.regions.length, 0) : 0;
  const risk = decideLane(pr, opts.history ?? new History(), opts.model, rules, {
    testsFailed: newlyFailing, testsPassed: tests.head.passed, apiChanged: api?.changed ?? 0, apiTotal: api?.total ?? 0,
    uiChanged, uiTotal: ui?.total ?? 0, noisyFields: api?.noise.length ?? 0, testsAlreadyFailing: alreadyFailing.length });
  if (split.needed && risk.lane !== 'red') { risk.lane = 'red'; risk.reasons.unshift({ kind: 'split', effect: 'block', text: `Split proposed: ${split.reason}` }); }
  else if (split.needed) risk.reasons.push({ kind: 'split', effect: 'info', text: `Split proposed: ${split.reason}` });

  if (alreadyFailing.length) risk.reasons.push({ kind: 'evidence', effect: 'info', text: `${alreadyFailing.length} test${alreadyFailing.length > 1 ? 's' : ''} also failed before this PR, so ${alreadyFailing.length > 1 ? 'they do' : 'it does'} not count against it` });
  if (setup.head && !setup.head.ok) risk.reasons.push({ kind: 'evidence', effect: 'info', text: 'The setup step failed on the new code' });

  // What the evidence did NOT cover. Shown on the card so a green lane is never silent about gaps.
  const notChecked: string[] = [];
  for (const e of blast.entryPoints) {
    if (e.kind === 'api' && api && !api.endpointsSeen.some(s => routeRe(e.name).test(s))) notChecked.push(`${e.name} has no recorded traffic, so its responses were not compared`);
    if (e.kind === 'page' && ui && !ui.pages.some(p => p.page === e.name)) notChecked.push(`Page ${e.name} is reachable but not in the screenshot list`);
  }
  if (alreadyFailing.length) notChecked.push(`${alreadyFailing.length} test${alreadyFailing.length > 1 ? 's' : ''} already failed before this PR, so what ${alreadyFailing.length > 1 ? 'they check' : 'it checks'} was not verified`);
  const changedSrc = files.filter(f => /\.(ts|tsx)$/.test(f.path) && !/test/.test(f.path));
  const testedNames = new Set([...tests.head.names.map(n => n.name)]);
  if (changedSrc.length && !files.some(f => /test/.test(f.path))) notChecked.push('No tests were added or changed with this code');
  if (ui) for (const p of ui.pages) if (p.regions.length) notChecked.push(`Screenshots cover the ${p.page} page at one screen size (1000 by 640) with one sample cart`);
  if (api?.noise.length) notChecked.push(`Fields that change on every call were ignored: ${api.noise.join(', ')}`);

  // Does the PR's own claim match the evidence? (The LLM writes intent in the full product; this demo uses the PR text.)
  const intent = (meta.body ?? meta.title).split(/(?<=\.)\s/)[0];
  const claimsNoChange = /no behavio(u)?r change|pure refactor/i.test(meta.body ?? '');
  const anyChange = (api?.changed ?? 0) + uiChanged > 0;
  const claim = claimsNoChange ? (anyChange ? 'mismatch' : 'confirmed') : 'n/a';
  if (claim === 'mismatch') { risk.reasons.unshift({ kind: 'evidence', effect: 'raise', text: 'The PR says it changes no behavior, but the replay found changes' }); if (risk.lane === 'green') risk.lane = 'yellow'; }
  if (claim === 'confirmed') risk.reasons.push({ kind: 'evidence', effect: 'lower', text: 'The PR says it changes no behavior, and the replay agrees' });

  const evidence = {
    schema: 'reviewlane/evidence@1', pr: meta, createdAt: new Date().toISOString(), runSeconds: Math.round((Date.now() - t0) / 100) / 10,
    files, lines: files.reduce((s, f) => s + f.added + f.deleted, 0), intent, claim,
    risk: { lane: risk.lane, probability: risk.probability, reasons: risk.reasons, model: { trainedOn: opts.model.trainedOn, examples: opts.model.examples } },
    tests: { ...tests, alreadyFailing, newlyFailing }, setup, api, ui, blast, split, notChecked, testedNames: [...testedNames],
  };
  const manifest = sealBundle(out, evidence, opts.keyFile ?? join(out, '..', '.reviewlane-key.pem'));
  return { evidence, manifest };
}

if (process.argv[1]?.endsWith('evidence/run.ts')) {
  const arg = (k: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
  const model: ModelFile = JSON.parse(readFileSync(arg('model')!, 'utf8'));
  const history = arg('history') ? History.fromJSON(JSON.parse(readFileSync(arg('history')!, 'utf8'))) : undefined;
  const r = await runEvidence({ base: arg('base')!, head: arg('head')!, meta: JSON.parse(readFileSync(arg('pr')!, 'utf8')), out: arg('out')!, model, history });
  console.log(JSON.stringify({ lane: r.evidence.risk.lane, digest: r.manifest.digest }));
}
