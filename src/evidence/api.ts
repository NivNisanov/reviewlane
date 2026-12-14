import { prCodeEnv } from './sandbox.js';
// Replay scrubbed recorded requests against the old and new API and diff the responses.
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { diff, noisyPaths, normalize, type Change } from './jsondiff.js';
import { scrub, type RecordedRequest } from './scrub.js';

export async function freePort(): Promise<number> {
  return new Promise(res => { const s = createServer(); s.listen(0, () => { const p = (s.address() as any).port; s.close(() => res(p)); }); });
}

export async function startApi(entry: string): Promise<{ port: number; proc: ChildProcess }> {
  const port = await freePort();
  const proc = spawn(process.execPath, [entry], { env: { ...prCodeEnv(), PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error('api did not start')), 10000);
    proc.stdout!.on('data', d => { if (String(d).includes('listening')) { clearTimeout(t); res(); } });
    proc.on('exit', c => { clearTimeout(t); rej(new Error('api exited ' + c)); });
  });
  return { port, proc };
}

async function send(port: number, r: RecordedRequest) {
  const res = await fetch(`http://127.0.0.1:${port}${r.path}`, { method: r.method, headers: r.headers, body: r.body ? JSON.stringify(r.body) : undefined });
  const text = await res.text();
  let body: unknown = text; try { body = JSON.parse(text); } catch {}
  return { status: res.status, body };
}

export interface ApiResult {
  request: { method: string; path: string };
  status: [number, number];
  changes: Change[];
  before: unknown; after: unknown;
}
export interface ApiEvidence {
  total: number; changed: number; results: ApiResult[]; redactions: Record<string, number>;
  noise: string[]; endpointsSeen: string[];
}

export async function replayApi(baseEntry: string, headEntry: string, trafficFile: string, opts: { testToken?: string; ignoreFields?: string[] }): Promise<ApiEvidence> {
  const recorded: RecordedRequest[] = readFileSync(trafficFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const redactions: Record<string, number> = {};
  const reqs = recorded.map(r => { const s = scrub(r, opts.testToken); s.redactions.forEach(x => (redactions[x] = (redactions[x] ?? 0) + 1)); return s.req; });
  const [base, head] = await Promise.all([startApi(baseEntry), startApi(headEntry)]);
  try {
    const ignore = new Set(opts.ignoreFields ?? []);
    const results: ApiResult[] = [];
    const noise = new Set<string>();
    for (const r of reqs) {
      const b1 = await send(base.port, r);
      const b2 = await send(base.port, r); // second run of the old code finds fields that change on their own
      const h = await send(head.port, r);
      for (const p of noisyPaths(normalize(b1.body, ignore), normalize(b2.body, ignore))) noise.add(p);
      const ign = new Set([...ignore, ...noise]);
      const nb = normalize(b1.body, ign), nh = normalize(h.body, ign);
      const changes = b1.status !== h.status ? [{ path: '(status)', kind: 'changed' as const, before: b1.status, after: h.status }, ...diff(nb, nh)] : diff(nb, nh);
      results.push({ request: { method: r.method, path: r.path }, status: [b1.status, h.status], changes, before: nb, after: nh });
    }
    return { total: results.length, changed: results.filter(r => r.changes.length).length, results, redactions, noise: [...noise],
      endpointsSeen: [...new Set(reqs.map(r => r.method + ' ' + r.path.split('?')[0]))] };
  } finally { base.proc.kill(); head.proc.kill(); }
}
