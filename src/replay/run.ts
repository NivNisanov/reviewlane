// History replay: "what share of last year's PRs would have landed green, and were they reverted less?"
// Usage: tsx src/replay/run.ts --repos dir1,dir2 --since 2024-10-01 --out out/replay
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { FEATURE_NAMES, History, features, summarize } from '../risk/features.js';
import { score, train, type ModelFile } from '../risk/model.js';
import { DEFAULT_RULES, type RulesConfig } from '../risk/rules.js';
import { loadHistory, type HistoryPR } from './history.js';

const DAY = 86400000;
const isBad = (p: HistoryPR) => !!(p.revertedBy || p.fixedBy);

export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const ph = k / n, d = 1 + z * z / n;
  const c = (ph + z * z / (2 * n)) / d, h = (z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

function auc(scores: number[], labels: number[]): number {
  const idx = scores.map((s, i) => [s, labels[i]] as const).sort((a, b) => a[0] - b[0]);
  let rank = 0, sumPos = 0, pos = 0;
  for (let i = 0; i < idx.length; i++) { rank = i + 1; if (idx[i][1]) { sumPos += rank; pos++; } }
  const neg = idx.length - pos;
  return pos && neg ? (sumPos - pos * (pos + 1) / 2) / (pos * neg) : NaN;
}

interface Row { pr: HistoryPR; x: number[]; lines: number; protectedHit: string | null; }

/** Walk the history in time order. Bad outcomes enter the history only on the day they happened. */
function buildRows(prs: HistoryPR[], rules: RulesConfig) {
  const hist = new History();
  type Ev = { t: number; kind: 0 | 1; pr: HistoryPR }; // 0 = bad becomes known, 1 = merge
  const evs: Ev[] = [];
  for (const p of prs) {
    const t = Date.parse(p.mergedAt);
    evs.push({ t, kind: 1, pr: p });
    if (isBad(p)) evs.push({ t: t + Math.max(0.001, Math.min(p.revertDays ?? 99, p.fixDays ?? 99)) * DAY, kind: 0, pr: p });
  }
  evs.sort((a, b) => a.t - b.t || a.kind - b.kind);
  const rows: Row[] = [];
  for (const e of evs) {
    if (e.kind === 0) { hist.recordBad(e.pr); continue; }
    const f = features(e.pr, hist, rules), s = summarize(e.pr, rules);
    rows.push({ pr: e.pr, x: FEATURE_NAMES.map(n => f[n]), lines: s.codeLines, protectedHit: s.protectedHit });
    hist.recordMerged(e.pr);
  }
  return { rows, hist };
}

export function replayRepo(dir: string, name: string, since: string, rules = DEFAULT_RULES) {
  const prs = loadHistory(dir, name, since).filter(p => !p.isRevert);
  const { rows, hist } = buildRows(prs, rules);
  const lastT = Date.parse(prs[prs.length - 1].mergedAt);
  const warm = Math.floor(rows.length * 0.15), cut = Math.floor(rows.length * 0.7);
  const trainRows = rows.slice(warm, cut);
  // Leave out the last 14 days: their reverts and fixes may not have happened yet.
  const testRows = rows.slice(cut).filter(r => Date.parse(r.pr.mergedAt) < lastT - 14 * DAY);
  const y = trainRows.map(r => +isBad(r.pr));
  const m = train(trainRows.map(r => r.x), y);
  const eligible = (r: Row) => !r.protectedHit && r.lines <= rules.greenMaxLines;

  // Green threshold: the largest low-risk slice of eligible training PRs whose bad rate is at most
  // half the training bad rate, and whose 95% upper bound is still no worse than the overall rate.
  // The bound keeps a repo with very few bad PRs from going mostly green on luck.
  // Chosen on training data only; the test window never sees it.
  const trainBad = y.reduce((a, b) => a + b, 0) / y.length;
  const scored = trainRows.map((r, i) => ({ p: score(m, r.x), bad: y[i], el: eligible(r) })).filter(s => s.el).sort((a, b) => a.p - b.p);
  let greenThreshold = 0, bad = 0;
  for (let i = 0; i < scored.length; i++) {
    bad += scored[i].bad;
    if (i >= 20 && bad / (i + 1) <= trainBad * 0.5 && wilson(bad, i + 1)[1] <= trainBad) greenThreshold = scored[i].p;
  }
  const all = trainRows.map(r => score(m, r.x)).sort((a, b) => a - b);
  const redThreshold = all[Math.floor(all.length * 0.9)];
  const model: ModelFile = { version: 1, trainedOn: name, trainedAt: new Date().toISOString(), examples: trainRows.length,
    badRate: trainBad, ...m, greenThreshold, redThreshold,
    quantiles: Array.from({ length: 101 }, (_, i) => all[Math.min(all.length - 1, Math.floor(i / 100 * (all.length - 1)))]) };

  const lanes = { green: [] as Row[], yellow: [] as Row[], red: [] as Row[] };
  const ps: number[] = [], ls: number[] = [];
  for (const r of testRows) {
    const p = score(model, r.x); ps.push(p); ls.push(+isBad(r.pr));
    let lane: 'green' | 'yellow' | 'red' = p <= greenThreshold ? 'green' : p >= redThreshold ? 'red' : 'yellow';
    if (r.protectedHit || r.lines > rules.splitAboveLines) lane = 'red';
    else if (lane === 'green' && r.lines > rules.greenMaxLines) lane = 'yellow';
    lanes[lane].push(r);
  }
  const rate = (rs: Row[], f: (p: HistoryPR) => boolean) => ({ k: rs.filter(r => f(r.pr)).length, n: rs.length });
  const nonGreen = [...lanes.yellow, ...lanes.red];
  const out = {
    repo: name,
    window: { from: testRows[0]?.pr.mergedAt, to: testRows[testRows.length - 1]?.pr.mergedAt, trainFrom: trainRows[0].pr.mergedAt },
    prsLoaded: prs.length, trainPRs: trainRows.length, testPRs: testRows.length,
    share: { green: lanes.green.length / testRows.length, yellow: lanes.yellow.length / testRows.length, red: lanes.red.length / testRows.length },
    splitProposed: testRows.filter(r => r.lines > rules.splitAboveLines).length / testRows.length,
    protected: testRows.filter(r => r.protectedHit).length / testRows.length,
    reverted: { green: rate(lanes.green, p => !!p.revertedBy), others: rate(nonGreen, p => !!p.revertedBy), all: rate(testRows, p => !!p.revertedBy) },
    quickFix: { green: rate(lanes.green, p => !!p.fixedBy), others: rate(nonGreen, p => !!p.fixedBy), all: rate(testRows, p => !!p.fixedBy) },
    quickFixLoose: { green: rate(lanes.green, p => !!p.fixedByLoose), others: rate(nonGreen, p => !!p.fixedByLoose), all: rate(testRows, p => !!p.fixedByLoose) },
    bad: { green: rate(lanes.green, isBad), others: rate(nonGreen, isBad), all: rate(testRows, isBad) },
    auc: auc(ps, ls),
    greenBots: lanes.green.filter(r => r.pr.isBot).length,
    examples: {
      green: lanes.green.filter((_, i) => i % Math.max(1, Math.floor(lanes.green.length / 8)) === 0).slice(0, 8).map(r => ({ n: r.pr.number, title: r.pr.title, lines: r.lines, bad: isBad(r.pr) })),
      greenButBad: lanes.green.filter(r => isBad(r.pr)).slice(0, 8).map(r => ({ n: r.pr.number, title: r.pr.title, lines: r.lines, reverted: !!r.pr.revertedBy, fixedBy: r.pr.fixedBy })),
    },
    model,
  };
  return { result: out, hist };
}

if (process.argv[1]?.endsWith('replay/run.ts')) {
  const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const dirs = arg('repos', '').split(',').filter(Boolean);
  const since = arg('since', '2024-10-01'), outDir = arg('out', 'out/replay');
  mkdirSync(outDir, { recursive: true });
  const results = [];
  for (const d of dirs) {
    const name = basename(d).replace('_', '/');
    const { result, hist } = replayRepo(d, name, since);
    writeFileSync(join(outDir, basename(d) + '.model.json'), JSON.stringify(result.model, null, 1));
    writeFileSync(join(outDir, basename(d) + '.history.json'), JSON.stringify(hist));
    results.push(result);
    const pct = (x: number) => (x * 100).toFixed(1) + '%';
    const r = (o: { k: number; n: number }) => `${o.k}/${o.n} (${pct(o.k / Math.max(1, o.n))})`;
    console.log(`${name}: test ${result.testPRs} PRs | green ${pct(result.share.green)} yellow ${pct(result.share.yellow)} red ${pct(result.share.red)} | reverted green ${r(result.reverted.green)} vs others ${r(result.reverted.others)} | quick fix green ${r(result.quickFix.green)} vs others ${r(result.quickFix.others)} | AUC ${result.auc.toFixed(2)}`);
  }
  writeFileSync(join(outDir, 'results.json'), JSON.stringify(results, null, 1));
}
