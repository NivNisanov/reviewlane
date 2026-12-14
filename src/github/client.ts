// Minimal GitHub REST client: only the calls ReviewLane needs. Never merges.
export class GitHub {
  constructor(private token: string, private api = process.env.GITHUB_API_URL ?? 'https://api.github.com') {}
  async req(method: string, path: string, body?: unknown, accept = 'application/vnd.github+json') {
    const r = await fetch(this.api + path, { method, headers: { authorization: `Bearer ${this.token}`, accept, 'x-github-api-version': '2022-11-28', 'user-agent': 'reviewlane', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${await r.text()}`);
    const ct = r.headers.get('content-type') ?? '';
    return ct.includes('json') ? r.json() : Buffer.from(await r.arrayBuffer());
  }
  checkRun(repo: string, b: { name: string; head_sha: string; status: string; conclusion?: string; output: { title: string; summary: string; text?: string }; details_url?: string }) { return this.req('POST', `/repos/${repo}/check-runs`, b); }
  labels(repo: string, n: number, add: string[], drop: string[]) {
    return Promise.all([...drop.map(l => this.req('DELETE', `/repos/${repo}/issues/${n}/labels/${encodeURIComponent(l)}`).catch(() => null)), this.req('POST', `/repos/${repo}/issues/${n}/labels`, { labels: add })]);
  }
  pull(repo: string, n: number) { return this.req('GET', `/repos/${repo}/pulls/${n}`) as Promise<any>; }
  comments(repo: string, n: number) { return this.req('GET', `/repos/${repo}/issues/${n}/comments?per_page=100`) as Promise<{ id: number; body: string }[]>; }
  comment(repo: string, n: number, body: string) { return this.req('POST', `/repos/${repo}/issues/${n}/comments`, { body }); }
  editComment(repo: string, id: number, body: string) { return this.req('PATCH', `/repos/${repo}/issues/comments/${id}`, { body }); }
  review(repo: string, n: number, sha: string, event: 'APPROVE' | 'COMMENT', body: string) { return this.req('POST', `/repos/${repo}/pulls/${n}/reviews`, { commit_id: sha, event, body }); }
  tarball(repo: string, sha: string) { return this.req('GET', `/repos/${repo}/tarball/${sha}`) as Promise<Buffer>; }
}
