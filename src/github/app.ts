// GitHub App webhook server. Verifies each delivery's signature, trades the App's key for a
// short-lived installation token, downloads base and head as tarballs, runs the evidence
// runner and posts the result. Same output as the Action, for teams that prefer an App.
import { createServer, type Server } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runEvidence } from '../evidence/run.js';
import { GitHub } from './client.js';
import { postResult } from './post.js';

export { verifySignature, appJwt } from './auth.js';
import { verifySignature, appJwt } from './auth.js';

export interface AppConfig { appId: string; privateKey: string; webhookSecret: string; api?: string; model: object; workDir?: string; keyFile: string; approveGreen?: boolean }

async function installationToken(c: AppConfig, installationId: number) {
  const app = new GitHub(appJwt(c.appId, c.privateKey), c.api);
  const r: any = await app.req('POST', `/app/installations/${installationId}/access_tokens`);
  return r.token as string;
}

async function unpack(gh: GitHub, repo: string, sha: string, dest: string) {
  mkdirSync(dest, { recursive: true });
  const tgz = join(dest, '..', sha + '.tgz'); writeFileSync(tgz, await gh.tarball(repo, sha));
  execFileSync('tar', ['-xzf', tgz, '-C', dest, '--strip-components=1', '--no-same-owner']); rmSync(tgz);
  return dest;
}

export async function handlePullRequest(c: AppConfig, ev: any) {
  if (!['opened', 'synchronize', 'reopened'].includes(ev.action)) return { skipped: ev.action };
  const pr = ev.pull_request, repo = ev.repository.full_name;
  const gh = new GitHub(await installationToken(c, ev.installation.id), c.api);
  const work = mkdtempSync(join(c.workDir ?? tmpdir(), 'reviewlane-app-'));
  try {
    const base = await unpack(gh, repo, pr.base.sha, join(work, 'base'));
    const head = await unpack(gh, repo, pr.head.sha, join(work, 'head'));
    const out = join(work, 'out');
    const { evidence, manifest } = await runEvidence({ base, head, out, keyFile: c.keyFile, model: c.model as any,
      meta: { number: pr.number, title: pr.title, author: pr.user.login, authorType: pr.user.type === 'Bot' ? 'agent' : 'person', body: pr.body ?? '', repo } });
    const posted = await postResult(gh, { repo, number: pr.number, sha: pr.head.sha, evidence, digest: manifest.digest, approveGreen: c.approveGreen ?? false });
    return { lane: evidence.risk.lane, posted };
  } finally { rmSync(work, { recursive: true, force: true }); }
}

export function startApp(c: AppConfig, port = 0): Promise<Server> {
  const srv = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', d => chunks.push(d)).on('end', () => {
      const body = Buffer.concat(chunks);
      if (req.method !== 'POST' || !verifySignature(c.webhookSecret, body, req.headers['x-hub-signature-256'] as string)) { res.writeHead(401).end('bad signature'); return; }
      res.writeHead(202).end('accepted');   // answer fast, work after; GitHub times out at 10 s
      if (req.headers['x-github-event'] === 'pull_request')
        handlePullRequest(c, JSON.parse(body.toString())).then(r => srv.emit('done', r), e => srv.emit('done', { error: String(e) }));
    });
  });
  return new Promise(ok => srv.listen(port, () => ok(srv)));
}

if (process.argv[1]?.endsWith('app.ts')) {
  const e = process.env;
  startApp({ appId: e.APP_ID!, privateKey: readFileSync(e.APP_PRIVATE_KEY_FILE!, 'utf8'), webhookSecret: e.WEBHOOK_SECRET!, api: e.GITHUB_API_URL,
    model: JSON.parse(readFileSync(e.MODEL_FILE ?? 'models/default.model.json', 'utf8')), keyFile: e.SIGNING_KEY_FILE ?? '.reviewlane-key.pem', approveGreen: e.APPROVE_GREEN === 'true' }, Number(e.PORT ?? 3000))
    .then(s => console.log('ReviewLane app listening on', (s.address() as any).port));
}
