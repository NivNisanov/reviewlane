// GitHub Action entry point. Runs inside the repo's own workflow on pull_request events (or with a pr-number):
// checks out the base commit next to the PR, runs the evidence runner, posts the result.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { parse as parseYaml } from 'yaml';
import { runEvidence } from '../evidence/run.js';
import { GitHub } from './client.js';
import { postResult } from './post.js';

const here = new URL('../..', import.meta.url).pathname;
// An action input left blank reaches us as an empty string, so blank counts as unset.
const input = (k: string, d = '') => process.env['INPUT_' + k.toUpperCase().replace(/-/g, '_')] || d;

export async function runAction(env = process.env) {
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH!, 'utf8'));
  const ws = resolve(env.GITHUB_WORKSPACE ?? '.');
  const repo = env.GITHUB_REPOSITORY ?? event.repository.full_name;
  const gh = new GitHub(input('github-token', env.GITHUB_TOKEN ?? ''), env.GITHUB_API_URL);
  // On pull_request events the PR comes with the event. Any other trigger (a push to main,
  // a manual run) names the PR to re-check with the pr-number input, and we look it up.
  const prNumber = input('pr-number');
  const pr = event.pull_request ?? (prNumber ? await gh.pull(repo, Number(prNumber)) : null);
  if (!pr) { console.log('Not a pull_request event and no pr-number given, nothing to do.'); return null; }
  // Clean checkouts of both commits, so build output and installed packages in the
  // workspace never count as part of the change.
  const tmp = mkdtempSync(join(tmpdir(), 'reviewlane-'));
  const base = join(tmp, 'base'), head = join(tmp, 'head');
  for (const [dir, sha] of [[base, pr.base.sha], [head, pr.head.sha]]) execFileSync('git', ['-C', ws, 'worktree', 'add', '--detach', dir, sha], { stdio: 'ignore' });
  const cfg = existsSync(join(base, '.reviewlane.yml')) ? parseYaml(readFileSync(join(base, '.reviewlane.yml'), 'utf8')) : {};   // base branch settings only
  const modelPath = input('model', cfg.model ? join(base, cfg.model) : join(here, 'models/default.model.json'));
  const out = resolve(ws, input('out', '.reviewlane-out')); mkdirSync(out, { recursive: true });
  const keyFile = input('signing-key-file', join(out, '..', '.reviewlane-key.pem'));
  try {
    // The token stays in this process; PR code (build, tests, API) runs with a bare environment.
    const { evidence, manifest } = await runEvidence({ base, head, out, keyFile, model: JSON.parse(readFileSync(modelPath, 'utf8')),
      meta: { number: pr.number, title: pr.title, author: pr.user.login, authorType: pr.user.type === 'Bot' ? 'agent' : 'person', body: pr.body ?? '', repo } });
    const detailsUrl = env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repo}/actions/runs/${env.GITHUB_RUN_ID}` : undefined;
    // With screens-branch set, the workflow's publish step commits this run's PNGs there, under
    // pr-<number>/<sha>/, and the comment shows them from that path.
    const screensBranch = input('screens-branch');
    const shotsUrl = screensBranch ? `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repo}/blob/${screensBranch}/pr-${pr.number}/${pr.head.sha}` : undefined;
    writeFileSync(join(out, 'publish.env'), `PR=${pr.number}\nSHA=${pr.head.sha}\n`);
    const posted = await postResult(gh, { repo, number: pr.number, sha: pr.head.sha, evidence, digest: manifest.digest, approveGreen: cfg.lanes?.approveGreen === true, detailsUrl, shotsUrl });
    console.log(`ReviewLane: ${evidence.risk.lane} lane. Posted ${posted.join(', ')}.`);
    return { evidence, posted };
  } finally {
    for (const dir of [base, head]) execFileSync('git', ['-C', ws, 'worktree', 'remove', '--force', dir], { stdio: 'ignore' });
  }
}

if (process.argv[1]?.endsWith('action.ts') || process.argv[1]?.endsWith('action.mjs')) runAction().catch(e => { console.error(e); process.exit(1); });
