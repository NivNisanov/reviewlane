import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { generateKeyPairSync, createPublicKey, verify, createHmac } from 'node:crypto';
import { parseUnifiedDiff } from '../src/core/diff.js';
import { matchesAny, classifyFile, isBotAuthor } from '../src/risk/rules.js';
import { normalize, diff, noisyPaths } from '../src/evidence/jsondiff.js';
import { scrub } from '../src/evidence/scrub.js';
import { wilson } from '../src/replay/run.js';
import { sealBundle, verifyBundle } from '../src/evidence/bundle.js';
import { verifySignature, appJwt } from '../src/github/app.js';
import { checkOutput } from '../src/github/summary.js';

test('diff parser counts only changed lines, not context', () => {
  const files = parseUnifiedDiff(`diff --git a/x.ts b/x.ts
--- a/x.ts
+++ b/x.ts
@@ -1,4 +1,4 @@
 const a = 1;
-const b = 2;
+const b = 3;
 const c = 4;
 const d = 5;
`);
  assert.equal(files.length, 1);
  assert.equal(files[0].added, 1); assert.equal(files[0].deleted, 1);
  assert.deepEqual(files[0].newRanges, [[2, 2]]);
});

test('protected path globs', () => {
  const g = ['**/auth*.*', '.github/workflows/**', '**/migrations/**'];
  assert.equal(matchesAny('api/src/auth.ts', g), '**/auth*.*');
  assert.equal(matchesAny('.github/workflows/ci.yml', g), '.github/workflows/**');
  assert.equal(matchesAny('db/migrations/001.sql', g), '**/migrations/**');
  assert.equal(matchesAny('api/src/author-card.tsx', ['**/auth.*']), null);
  assert.equal(classifyFile('api/test/pricing.test.ts'), 'test');
  assert.equal(classifyFile('README.md'), 'docs');
  assert.ok(isBotAuthor('dependabot[bot]'));
});

test('JSON diff ignores times, ids and listed fields, and finds noise', () => {
  const a = normalize({ at: '2026-01-01T10:00:00Z', id: '123e4567-e89b-12d3-a456-426614174000', up: 1, price: '$1.0' }, new Set(['up']));
  const b = normalize({ at: '2026-03-01T11:00:00Z', id: 'aaaaaaaa-e89b-12d3-a456-426614174000', up: 99, price: '$1.00', currency: 'USD' }, new Set(['up']));
  const ch = diff(a, b);
  assert.deepEqual(ch.map(c => c.path + ':' + c.kind).sort(), ['currency:added', 'price:changed']);
  assert.deepEqual(noisyPaths({ n: Math.random() }, { n: Math.random() + 1 }), ['n']);
});

test('scrub removes personal data before replay', () => {
  const { req, redactions } = scrub({ method: 'GET', path: '/api/x?email=ana@example.com&q=1', headers: { authorization: 'Bearer live_secret', 'user-agent': 'Mozilla', 'x-user-email': 'ana@example.com' }, body: { note: 'call ana@example.com', card: '4242 4242 4242 4242' } }, 'Bearer tok_test');
  const all = JSON.stringify(req);
  assert.ok(!all.includes('ana@example.com')); assert.ok(!all.includes('live_secret')); assert.ok(!all.includes('4242 4242'));
  assert.equal(req.headers.authorization, 'Bearer tok_test');
  assert.equal(req.headers['user-agent'], undefined);
  assert.ok(redactions.length >= 3);
});

test('wilson interval', () => {
  const [lo, hi] = wilson(1, 727);
  assert.ok(lo < 0.0014 && hi > 0.0014 && hi < 0.01);
});

test('sealed bundle detects tampering and a foreign key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rl-')), dir2 = mkdtempSync(join(tmpdir(), 'rl-'));
  writeFileSync(join(dir, 'shot.png'), 'pixels');
  const m = sealBundle(dir, { lane: 'green' }, join(dir2, 'k.pem'));
  assert.deepEqual(verifyBundle(dir, m.publicKey), { ok: true, problems: [] });
  appendFileSync(join(dir, 'evidence.json'), ' ');
  assert.ok(verifyBundle(dir).problems.includes('changed evidence.json'));
  const other = sealBundle(dir, { lane: 'green' }, join(dir2, 'other.pem'));
  assert.ok(other.publicKey !== m.publicKey);
  assert.ok(verifyBundle(dir, m.publicKey).problems.some(p => /different key/.test(p)));
  writeFileSync(join(dir, 'extra.txt'), 'x');
  assert.ok(verifyBundle(dir).problems.includes('extra extra.txt'));
});

test('webhook signature check', () => {
  const body = Buffer.from('{"a":1}');
  const sig = 'sha256=' + createHmac('sha256', 's3cret').update(body).digest('hex');
  assert.ok(verifySignature('s3cret', body, sig));
  assert.ok(!verifySignature('wrong', body, sig));
  assert.ok(!verifySignature('s3cret', Buffer.from('{"a":2}'), sig));
  assert.ok(!verifySignature('s3cret', body, undefined));
});

test('app JWT is RS256 and verifies with the public key', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  const [h, p, s] = appJwt('12345', pem, 1_000_000).split('.');
  assert.equal(JSON.parse(Buffer.from(h, 'base64url').toString()).alg, 'RS256');
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  assert.equal(claims.iss, '12345'); assert.ok(claims.exp - claims.iat <= 600);
  assert.ok(verify('RSA-SHA256', Buffer.from(h + '.' + p), createPublicKey(privateKey), Buffer.from(s, 'base64url')));
});

test('check run text escapes PR-controlled text', () => {
  const ev = JSON.parse(readFileSync('out/evidence/pr-102/evidence.json', 'utf8'));
  ev.intent = 'Nice | <img src=x onerror=alert(1)> `code`';
  const { conclusion, output } = checkOutput(ev, 'abc');
  assert.equal(conclusion, 'neutral');
  assert.ok(!output.summary.includes('<img')); assert.ok(output.summary.includes('\\|'));
});

test('PR code runs without the runner tokens', async () => {
  const { prCodeEnv } = await import('../src/evidence/sandbox.js');
  process.env.INPUT_GITHUB_TOKEN = 'ghs_secret'; process.env.GITHUB_TOKEN = 'ghs_secret2'; process.env.WEBHOOK_SECRET = 'x';
  const env = prCodeEnv();
  assert.ok(!JSON.stringify(env).includes('ghs_secret')); assert.equal(env.WEBHOOK_SECRET, undefined); assert.ok(env.PATH);
});

test('split: a small PR that makes the same fix in two places is not split', async () => {
  const { proposeSplit } = await import('../src/split/split.js');
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'rl-split-'));
  for (const d of ['a', 'b', 'c']) { mkdirSync(join(dir, d)); }
  writeFileSync(join(dir, 'a/router.ts'), 'export const a = 1\n');
  writeFileSync(join(dir, 'b/router.ts'), 'export const b = 1\n');
  writeFileSync(join(dir, 'c/cart.ts'), 'export const c = 1\n');
  const f = (path: string, n: number) => ({ path, added: n, deleted: 0, status: 'modified' as const });
  assert.equal(proposeSplit(dir, [f('a/router.ts', 20), f('b/router.ts', 20)]).needed, false, 'same fix in two routers is one concern');
  assert.equal(proposeSplit(dir, [f('a/router.ts', 20), f('c/cart.ts', 20)]).needed, false, 'two concerns but small');
  assert.equal(proposeSplit(dir, [f('a/router.ts', 150), f('c/cart.ts', 150)]).needed, true, 'two concerns and over 200 lines');
  assert.equal(proposeSplit(dir, [f('a/router.ts', 450)]).needed, true, 'over the line limit');
  assert.equal(proposeSplit(dir, [f('a/router.ts', 330), f('c/cart.ts', 3)]).needed, false, 'a 3-line side change is not a second concern');
  assert.equal(proposeSplit(dir, [f('a/router.ts', 300), f('c/cart.ts', 25)]).needed, true, 'a 25-line second change still counts');
});

test('card: tests that already failed before the PR are named, and test-proven changes are shown', async () => {
  const { prComment } = await import('../src/github/summary.js');
  const ev = { risk: { lane: 'yellow', reasons: [{ text: 'r1' }] }, intent: 'Fix it.', claim: 'n/a', notChecked: [], split: { needed: false },
    tests: { head: { passed: 57, failed: 3 }, alreadyFailing: ['x', 'y', 'z'], provenChanges: ['rejects __proto__'] } };
  const c = prComment(ev);
  assert.match(c, /57 of 60 passing; 3 also failed before this PR/);
  assert.match(c, /Behavior proven by tests:\*\* 1 of the PR's tests fail on the old code/);
});

test('lane: a code change whose tests could not run is never green', async () => {
  const { decideLane } = await import('../src/risk/score.js');
  const { History, FEATURE_NAMES } = await import('../src/risk/features.js');
  const { DEFAULT_RULES } = await import('../src/risk/rules.js');
  const n = FEATURE_NAMES.length;
  const model: any = { version: 1, trainedOn: 't', trainedAt: '', examples: 1, badRate: 0.1, mean: Array(n).fill(0), std: Array(n).fill(1), weights: Array(n).fill(0), bias: -5, greenThreshold: 0.5, redThreshold: 0.9 };
  const pr = { repo: 'r', number: 1, title: 't', author: 'a', isBot: false, mergedAt: new Date().toISOString(), sha: '', files: [{ path: 'src/router.ts', added: 5, deleted: 0 }, { path: 'src/router.test.ts', added: 5, deleted: 0 }] };
  const ev = { testsFailed: 0, testsPassed: 10, apiChanged: 0, apiTotal: 0, uiChanged: 0, uiTotal: 0, noisyFields: 0 };
  assert.equal(decideLane(pr, new History(), model, DEFAULT_RULES, ev).lane, 'green', 'tests ran and passed');
  const broken = decideLane(pr, new History(), model, DEFAULT_RULES, { ...ev, testsAlreadyFailing: 3 });
  assert.equal(broken.lane, 'yellow');
  assert.match(broken.reasons[0].text, /^Not green because 3 tests could not run properly/);
  assert.equal(decideLane(pr, new History(), model, DEFAULT_RULES, { ...ev, testsPassed: 0 }).lane, 'yellow', 'no tests ran');
  const docs = { ...pr, files: [{ path: 'README.md', added: 5, deleted: 0 }] };
  assert.equal(decideLane(docs, new History(), model, DEFAULT_RULES, { ...ev, testsPassed: 0 }).lane, 'green', 'docs need no tests');
});

test('size: test and snapshot lines do not count toward the line limits', async () => {
  const { summarize } = await import('../src/risk/features.js');
  const { DEFAULT_RULES } = await import('../src/risk/rules.js');
  const pr: any = { files: [{ path: 'src/a.ts', added: 300, deleted: 45 }, { path: 'src/a.test.ts', added: 400, deleted: 0 }, { path: 'tests/__snapshots__/a.snap', added: 86, deleted: 0 }] };
  const s = summarize(pr, DEFAULT_RULES);
  assert.equal(s.lines, 831); assert.equal(s.codeLines, 345); assert.equal(s.testLines, 486);
});

test('history: authors are kept as a hash of their email, never the name or address', async () => {
  const { authorKey, History } = await import('../src/risk/features.js');
  assert.equal(authorKey('Ana Lee <Ana@Example.com>'), authorKey('A. Lee <ana@example.com>'));
  const h = new History();
  h.recordMerged({ repo: 'r', number: 1, title: 't', author: 'Ana Lee <ana@example.com>', isBot: false, mergedAt: '2026-01-01', sha: 'x', files: [{ path: 'a.ts', added: 1, deleted: 0 }] } as any);
  const saved = JSON.stringify(h.toJSON());
  assert.ok(!saved.includes('ana@example.com') && !saved.includes('Ana Lee'));
  assert.equal(History.fromJSON(JSON.parse(saved)).authorCount.get(authorKey('ana@example.com')), 1);
});
