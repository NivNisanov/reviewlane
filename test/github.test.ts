// End to end: the Action and the App against the local GitHub stand-in, using the sample
// shop repo and two of the demo PRs. Nothing here talks to the real GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, createHmac } from 'node:crypto';
import { startMockGitHub } from './mock-github.js';
import { runAction } from '../src/github/action.js';
import { startApp } from '../src/github/app.js';

const root = new URL('..', import.meta.url).pathname;
const git = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...a], { encoding: 'utf8' }).trim();

function makeRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'rl-repo-'));
  cpSync(join(root, 'sample-repo'), dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'base');
  const base = git(dir, 'rev-parse', 'HEAD');
  const heads: Record<string, string> = {};
  for (const id of ['101', '102']) {
    git(dir, 'checkout', '-q', '-b', 'pr-' + id, base);
    cpSync(join(root, 'demo/prs', id, 'files'), dir, { recursive: true });
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'pr ' + id); heads[id] = git(dir, 'rev-parse', 'HEAD');
  }
  return { dir, base, heads };
}
const prEvent = (id: string, base: string, head: string) => {
  const m = JSON.parse(readFileSync(join(root, 'demo/prs', id, 'meta.json'), 'utf8'));
  return { action: 'opened', installation: { id: 77 }, repository: { full_name: 'acme/shop' },
    pull_request: { number: Number(id), title: m.title, body: m.body, user: { login: m.author.split(' ')[0], type: 'User' }, base: { sha: base }, head: { sha: head } } };
};

test('Action re-check: a push run with pr-number looks the PR up, edits its one summary comment', async () => {
  const r = makeRepo();
  git(r.dir, 'checkout', '-q', r.heads['101']);
  const pr = prEvent('101', r.base, r.heads['101']).pull_request;
  const gh = await startMockGitHub({ repoDir: r.dir, token: 'ghs_workflow', pulls: { 101: pr }, comments: [{ id: 5, body: '<!-- reviewlane:summary -->\nold' }] });
  const eventFile = join(r.dir, '..', 'event-push-' + Date.now() + '.json');
  writeFileSync(eventFile, JSON.stringify({ ref: 'refs/heads/main', repository: { full_name: 'acme/shop' } }));
  Object.assign(process.env, { GITHUB_EVENT_PATH: eventFile, GITHUB_WORKSPACE: r.dir, GITHUB_REPOSITORY: 'acme/shop', GITHUB_API_URL: gh.url, INPUT_GITHUB_TOKEN: 'ghs_workflow', INPUT_MODEL: '', INPUT_PR_NUMBER: '101', INPUT_SIGNING_KEY_FILE: join(r.dir, '..', 'rl-key-p-' + Date.now() + '.pem') });
  try {
    const res = await runAction();
    assert.equal(res!.evidence.risk.lane, 'green');
    assert.equal(gh.calls.find(c => c.path === '/repos/acme/shop/check-runs')!.body.head_sha, r.heads['101']);
    assert.ok(gh.calls.some(c => c.method === 'PATCH' && c.path === '/repos/acme/shop/issues/comments/5'), 'edits the existing comment');
    assert.ok(!gh.calls.some(c => c.method === 'POST' && c.path.endsWith('/comments')), 'adds no second comment');
    assert.ok(!gh.calls.some(c => /merge/.test(c.path)));
  } finally { delete process.env.INPUT_PR_NUMBER; gh.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('Action: yellow PR gets a neutral check run and a yellow label, no approval', async () => {
  const r = makeRepo();
  git(r.dir, 'checkout', '-q', r.heads['102']);
  const gh = await startMockGitHub({ repoDir: r.dir, token: 'ghs_workflow' });
  const eventFile = join(r.dir, '..', 'event-' + Date.now() + '.json');
  writeFileSync(eventFile, JSON.stringify(prEvent('102', r.base, r.heads['102'])));
  Object.assign(process.env, { GITHUB_EVENT_PATH: eventFile, GITHUB_WORKSPACE: r.dir, GITHUB_REPOSITORY: 'acme/shop', GITHUB_API_URL: gh.url, INPUT_GITHUB_TOKEN: 'ghs_workflow', INPUT_MODEL: '' /* blank, as GitHub passes an unset input */, INPUT_SCREENS_BRANCH: 'reviewlane-screens', GITHUB_SERVER_URL: 'https://github.example', INPUT_SIGNING_KEY_FILE: join(r.dir, '..', 'rl-key-' + Date.now() + '.pem') });
  try {
    const res = await runAction();
    assert.equal(res!.evidence.risk.lane, 'yellow', JSON.stringify([res!.evidence.risk.reasons, res!.evidence.files.map((f: any) => f.path)]));
    const check = gh.calls.find(c => c.path === '/repos/acme/shop/check-runs')!;
    assert.equal(check.body.conclusion, 'neutral'); assert.equal(check.body.head_sha, r.heads['102']);
    assert.match(check.body.output.text, /\$130\.0 \| \$129\.99/);
    assert.deepEqual(gh.calls.find(c => c.path.endsWith('/labels') && c.method === 'POST')!.body, { labels: ['reviewlane:yellow'] });
    const note = gh.calls.find(c => c.method === 'POST' && c.path === '/repos/acme/shop/issues/102/comments')!.body.body;
    assert.match(note, /^<!-- reviewlane:summary -->/); assert.match(note, /ReviewLane: yellow/); assert.match(note, /\$130\.0 \| \$129\.99/);
    assert.match(note, /\(https:\/\/github\.example\/runs\/\d+\)/, 'links to the check run');
    const shot = `https://github.example/acme/shop/blob/reviewlane-screens/pr-102/${r.heads['102']}/`;
    assert.ok(note.includes(shot + 'products.base.png?raw=true') && note.includes(shot + 'products.head.png?raw=true'), 'before and after screenshots');
    assert.ok(note.includes(shot + 'products.diff.png?raw=true'), 'highlighted changes');
    assert.match(readFileSync(join(r.dir, '.reviewlane-out', 'publish.env'), 'utf8'), new RegExp(`PR=102\nSHA=${r.heads['102']}`));
    const rows = check.body.output.text.split('\n').filter((l: string) => l.startsWith('| GET'));
    assert.equal(new Set(rows).size, rows.length, 'no repeated rows in the API diff');
    assert.ok(!gh.calls.some(c => c.path.includes('/reviews')));
    assert.ok(!gh.calls.some(c => /merge/.test(c.path)));
    assert.equal(git(r.dir, 'worktree', 'list').split('\n').length, 1, 'base worktree cleaned up');
  } finally { delete process.env.INPUT_SCREENS_BRANCH; gh.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('App: signed webhook for a green PR posts a passing check run (and an approval only when opted in); bad signatures are refused', async () => {
  const r = makeRepo();
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const gh = await startMockGitHub({ repoDir: r.dir, token: 'unused', appPublicKey: publicKey, installationToken: 'ghs_install' });
  const app = await startApp({ appId: '999', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }).toString(), webhookSecret: 'whsec', api: gh.url,
    model: JSON.parse(readFileSync(join(root, 'models/default.model.json'), 'utf8')), keyFile: join(r.dir, '..', 'app-key-' + Date.now() + '.pem'), approveGreen: true });
  const url = `http://127.0.0.1:${(app.address() as any).port}/`;
  try {
    const body = JSON.stringify(prEvent('101', r.base, r.heads['101']));
    const bad = await fetch(url, { method: 'POST', body, headers: { 'x-github-event': 'pull_request', 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) } });
    assert.equal(bad.status, 401);
    const done = new Promise<any>(ok => app.once('done', ok));
    const sig = 'sha256=' + createHmac('sha256', 'whsec').update(body).digest('hex');
    const res = await fetch(url, { method: 'POST', body, headers: { 'x-github-event': 'pull_request', 'x-hub-signature-256': sig } });
    assert.equal(res.status, 202);
    const out = await done;
    assert.equal(out.error, undefined, out.error);
    assert.equal(out.lane, 'green');
    assert.ok(gh.calls.some(c => c.path === '/app/installations/77/access_tokens'));
    assert.equal(gh.calls.find(c => c.path.endsWith('/check-runs'))!.body.conclusion, 'success');
    const review = gh.calls.find(c => c.path.endsWith('/pulls/101/reviews'))!;
    assert.equal(review.body.event, 'APPROVE'); assert.equal(review.body.commit_id, r.heads['101']);
    assert.ok(!gh.calls.some(c => /merge/.test(c.path)), 'never merges');
  } finally { app.close(); gh.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('App by default: green PR gets a passing check and a merge note, with no approval and no merge', async () => {
  const r = makeRepo();
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const gh = await startMockGitHub({ repoDir: r.dir, token: 'unused', appPublicKey: publicKey, installationToken: 'ghs_install' });
  const app = await startApp({ appId: '999', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }).toString(), webhookSecret: 'whsec', api: gh.url,
    model: JSON.parse(readFileSync(join(root, 'models/default.model.json'), 'utf8')), keyFile: join(r.dir, '..', 'app-key-d-' + Date.now() + '.pem') });
  const url = `http://127.0.0.1:${(app.address() as any).port}/`;
  try {
    const body = JSON.stringify(prEvent('101', r.base, r.heads['101']));
    const done = new Promise<any>(ok => app.once('done', ok));
    const sig = 'sha256=' + createHmac('sha256', 'whsec').update(body).digest('hex');
    await fetch(url, { method: 'POST', body, headers: { 'x-github-event': 'pull_request', 'x-hub-signature-256': sig } });
    const out = await done;
    assert.equal(out.error, undefined, out.error);
    assert.equal(out.lane, 'green');
    const check = gh.calls.find(c => c.path.endsWith('/check-runs'))!.body;
    assert.equal(check.conclusion, 'success');
    assert.match(check.output.title, /Passes the ReviewLane check/);
    assert.match(check.output.summary, /never merges/);
    assert.ok(!gh.calls.some(c => c.path.endsWith('/reviews')), 'no approval unless opted in');
    assert.ok(!gh.calls.some(c => /merge/.test(c.path)), 'never merges');
  } finally { app.close(); gh.close(); rmSync(r.dir, { recursive: true, force: true }); }
});
