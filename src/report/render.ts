// Renders the reviewer screen as a static site from evidence bundles and replay results.
// Usage: tsx src/report/render.ts --evidence out/evidence --replay out/replay/results.json --out out/site
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyBundle } from '../evidence/bundle.js';

const here = dirname(fileURLToPath(import.meta.url));

export function renderSite(evidenceRoot: string, replayFile: string | null, out: string) {
  rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'img'), { recursive: true });
  const prs = [];
  for (const d of readdirSync(evidenceRoot).filter(d => d.startsWith('pr-')).sort()) {
    const dir = join(evidenceRoot, d);
    const ev = JSON.parse(readFileSync(join(dir, 'evidence.json'), 'utf8'));
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    const check = verifyBundle(dir);
    for (const p of ev.ui?.pages ?? []) for (const k of ['base', 'head', 'diff']) {
      const name = `${d}-${p[k]}`; cpSync(join(dir, p[k]), join(out, 'img', name)); p[k] = 'img/' + name;
    }
    prs.push({ id: d, ev, seal: { digest: manifest.digest, signedAt: manifest.signedAt, verified: check.ok, problems: check.problems, files: Object.keys(manifest.files).length } });
  }
  const replay = replayFile && existsSync(replayFile) ? JSON.parse(readFileSync(replayFile, 'utf8')).map((r: any) => ({ ...r, model: undefined })) : [];
  const data = JSON.stringify({ prs, replay, builtAt: new Date().toISOString() }).replace(/</g, '\\u003c');
  const tpl = readFileSync(join(here, 'template.html'), 'utf8');
  writeFileSync(join(out, 'index.html'), tpl.replace('/*__DATA__*/null', data));
  return { prs: prs.length, replay: replay.length };
}

if (process.argv[1]?.endsWith('render.ts')) {
  const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  console.log(renderSite(arg('evidence', 'out/evidence'), arg('replay', 'out/replay/results.json'), arg('out', 'out/site')));
}
