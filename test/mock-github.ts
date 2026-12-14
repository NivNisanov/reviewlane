// A local stand-in for the GitHub REST API: enough to run the Action and the App end to end
// without touching a real repo. It checks tokens and the App's JWT, serves tarballs from a
// local git repo, and records every write.
import { createServer, type Server } from 'node:http';
import { execFileSync } from 'node:child_process';
import { createPublicKey, verify, type KeyObject } from 'node:crypto';

export interface Call { method: string; path: string; body: any }
export function startMockGitHub(o: { repoDir: string; token: string; appPublicKey?: KeyObject; installationToken?: string; comments?: { id: number; body: string }[]; pulls?: Record<number, any> }) {
  const calls: Call[] = [];
  const comments: { id: number; body: string }[] = o.comments ?? [];
  const srv: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', d => chunks.push(d)).on('end', () => {
      const path = req.url!; const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
      const auth = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      const json = (code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
      const m = path.match(/^\/app\/installations\/(\d+)\/access_tokens$/);
      if (m) {
        const [h, p, s] = auth.split('.');
        const okSig = !!o.appPublicKey && !!s && verify('RSA-SHA256', Buffer.from(h + '.' + p), o.appPublicKey, Buffer.from(s, 'base64url'));
        const exp = okSig ? JSON.parse(Buffer.from(p, 'base64url').toString()).exp : 0;
        if (!okSig || exp < Date.now() / 1000) return json(401, { message: 'bad JWT' });
        calls.push({ method: req.method!, path, body });
        return json(201, { token: o.installationToken });
      }
      if (auth !== o.token && auth !== o.installationToken) return json(401, { message: 'Bad credentials' });
      const t = path.match(/^\/repos\/[^/]+\/[^/]+\/tarball\/([0-9a-f]{7,40})$/);
      if (t) { res.writeHead(200, { 'content-type': 'application/x-gzip' }); return res.end(execFileSync('git', ['-C', o.repoDir, 'archive', '--format=tar.gz', `--prefix=repo-${t[1].slice(0, 7)}/`, t[1]])); }
      calls.push({ method: req.method!, path, body });
      if (req.method === 'GET' && /\/pulls\/\d+$/.test(path)) { const p = o.pulls?.[Number(path.split('/').pop())]; return p ? json(200, p) : json(404, { message: 'Not Found' }); }
      if (req.method === 'GET' && /\/issues\/\d+\/comments/.test(path)) return json(200, comments);
      if (req.method === 'POST' && /\/issues\/\d+\/comments$/.test(path)) { const c = { id: 900 + comments.length, body: body.body }; comments.push(c); return json(201, c); }
      if (req.method === 'PATCH') { const id = Number(path.split('/').pop()); const c = comments.find(x => x.id === id); if (c) c.body = body.body; return json(200, c ?? {}); }
      if (path.endsWith('/check-runs')) return json(201, { id: calls.length, html_url: 'https://github.example/runs/' + calls.length });
      if (req.method === 'DELETE') return json(404, { message: 'Label does not exist' });
      return json(201, { id: calls.length });
    });
  });
  return new Promise<{ url: string; calls: Call[]; close: () => void }>(ok => srv.listen(0, () => ok({ url: `http://127.0.0.1:${(srv.address() as any).port}`, calls, close: () => srv.close() })));
}
