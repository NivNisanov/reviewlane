// Builds the three demo PRs against the sample repo and runs the evidence runner on each.
import { cpSync, mkdirSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runEvidence } from './evidence/run.js';

const root = new URL('..', import.meta.url).pathname;
const model = JSON.parse(readFileSync(join(root, process.argv[2] ?? 'out/replay/calcom_cal.com.model.json'), 'utf8'));
const tmp = join(root, 'out/demo-work');
rmSync(tmp, { recursive: true, force: true });
const base = join(tmp, 'base');
cpSync(join(root, 'sample-repo'), base, { recursive: true });
for (const id of readdirSync(join(root, 'demo/prs')).sort()) {
  const head = join(tmp, 'pr-' + id);
  cpSync(base, head, { recursive: true });
  cpSync(join(root, 'demo/prs', id, 'files'), head, { recursive: true });
  const meta = JSON.parse(readFileSync(join(root, 'demo/prs', id, 'meta.json'), 'utf8'));
  const out = join(root, 'out/evidence', 'pr-' + id);
  mkdirSync(out, { recursive: true });
  const { evidence, manifest } = await runEvidence({ base, head, meta, out, model, keyFile: join(root, 'out/.reviewlane-key.pem') });
  console.log(`#${id} ${evidence.risk.lane.toUpperCase()} p=${evidence.risk.probability.toFixed(3)} api ${evidence.api?.changed}/${evidence.api?.total} ui ${evidence.ui?.pages.map(p => p.regions.length).join(',')} tests ${evidence.tests.head.passed}/${evidence.tests.head.failed} split ${evidence.split.needed} entries ${evidence.blast.entryPoints.map(e => e.name).join(', ')} (${evidence.runSeconds}s) ${manifest.digest.slice(0, 12)}`);
  for (const r of evidence.risk.reasons) console.log('   ', r.effect, r.text);
  for (const n of evidence.notChecked) console.log('    not checked:', n);
}
