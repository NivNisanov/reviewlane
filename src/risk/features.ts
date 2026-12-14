import { createHash } from 'node:crypto';
import type { PullRequest } from '../core/types.js';
import { classifyFile, matchesAny, type RulesConfig } from './rules.js';

/**
 * Rolling history of outcomes, updated in merge order so that every feature
 * only uses information that existed when the PR was opened (no look-ahead).
 */
/**
 * History keys an author by a short hash of their email (or name when there is no email), so saved
 * history files hold no names or addresses. Two commits by the same address get the same key.
 */
export function authorKey(author: string): string {
  const id = (author.match(/<([^>]+)>/)?.[1] ?? author).trim().toLowerCase();
  return 'a_' + createHash('sha256').update(id).digest('hex').slice(0, 16);
}

export class History {
  authorCount = new Map<string, number>();
  authorBad = new Map<string, number>();
  fileCount = new Map<string, number>();
  fileBad = new Map<string, number>();
  dirCount = new Map<string, number>();
  dirBad = new Map<string, number>();
  total = 0;
  bad = 0;

  baseRate(): number { return (this.bad + 1) / (this.total + 20); }

  rate(count: Map<string, number>, badm: Map<string, number>, key: string): number {
    const n = count.get(key) ?? 0, b = badm.get(key) ?? 0;
    const prior = this.baseRate(), k = 5; // shrink small samples toward the base rate
    return (b + prior * k) / (n + k);
  }

  /** Call when a PR merges. */
  recordMerged(pr: PullRequest) { this.add(pr, this.authorCount, this.dirCount, this.fileCount); this.total++; }
  /** Call when a bad outcome (revert or quick fix) becomes known, not before. */
  recordBad(pr: PullRequest) { this.add(pr, this.authorBad, this.dirBad, this.fileBad); this.bad++; }

  private add(pr: PullRequest, a: Map<string, number>, d: Map<string, number>, f: Map<string, number>) {
    const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    inc(a, authorKey(pr.author));
    for (const x of new Set(pr.files.map(f => dirOf(f.path)))) inc(d, x);
    for (const x of new Set(pr.files.map(f => f.path))) inc(f, x);
  }

  toJSON() {
    const o = (m: Map<string, number>) => Object.fromEntries(m);
    return { total: this.total, bad: this.bad, authorCount: o(this.authorCount), authorBad: o(this.authorBad),
      dirCount: o(this.dirCount), dirBad: o(this.dirBad), fileCount: o(this.fileCount), fileBad: o(this.fileBad) };
  }
  static fromJSON(j: any): History {
    const h = new History(); const m = (x: any) => new Map<string, number>(Object.entries(x ?? {}) as any);
    h.total = j.total; h.bad = j.bad; h.authorCount = m(j.authorCount); h.authorBad = m(j.authorBad);
    h.dirCount = m(j.dirCount); h.dirBad = m(j.dirBad); h.fileCount = m(j.fileCount); h.fileBad = m(j.fileBad);
    return h;
  }
}

export function dirOf(path: string): string {
  const parts = path.split('/');
  return parts.slice(0, Math.min(2, parts.length - 1)).join('/') || '.';
}

export const FEATURE_NAMES = [
  'logLines', 'logFiles', 'logDirs', 'testsTouched', 'srcWithoutTests', 'docsOrTestsOnly', 'depsOnly',
  'newFileShare', 'dirBadRate', 'fileBadRate', 'authorLogPrior', 'authorBadRate', 'isBot', 'configOrCi',
] as const;
export type FeatureName = typeof FEATURE_NAMES[number];

export interface PrSummary {
  lines: number; // changed lines that count (no lockfiles, generated, assets)
  /** Of those, lines outside tests and snapshots. The size limits use this, so writing tests never pushes a PR toward red. */
  codeLines: number;
  testLines: number;
  files: number;
  protectedHit: string | null;
  classes: Record<string, number>;
}

export function summarize(pr: PullRequest, rules: RulesConfig): PrSummary {
  let lines = 0, testLines = 0; const classes: Record<string, number> = {};
  let protectedHit: string | null = null;
  for (const f of pr.files) {
    const c = classifyFile(f.path);
    classes[c] = (classes[c] ?? 0) + f.added + f.deleted + 0.0001;
    if (c !== 'deps' && c !== 'generated' && c !== 'asset' || (c === 'deps' && f.path.endsWith('package.json'))) { lines += f.added + f.deleted; if (c === 'test') testLines += f.added + f.deleted; }
    if (!protectedHit) { const g = matchesAny(f.path, rules.protectedPaths); if (g) protectedHit = `${f.path} (rule ${g})`; }
  }
  return { lines, codeLines: lines - testLines, testLines, files: pr.files.length, protectedHit, classes };
}

export function features(pr: PullRequest, hist: History, rules: RulesConfig): Record<FeatureName, number> {
  const s = summarize(pr, rules);
  const cls = (c: string) => (s.classes[c] ?? 0) > 0;
  const kinds = Object.keys(s.classes);
  const src = cls('source');
  return {
    logLines: Math.log1p(s.lines),
    logFiles: Math.log1p(s.files),
    logDirs: Math.log1p(new Set(pr.files.map(f => dirOf(f.path))).size),
    testsTouched: cls('test') ? 1 : 0,
    srcWithoutTests: src && !cls('test') ? 1 : 0,
    docsOrTestsOnly: kinds.every(k => k === 'docs' || k === 'test') ? 1 : 0,
    depsOnly: kinds.every(k => k === 'deps') ? 1 : 0,
    newFileShare: pr.files.length ? pr.files.filter(f => f.status === 'added').length / pr.files.length : 0,
    dirBadRate: Math.max(0, ...pr.files.map(f => hist.rate(hist.dirCount, hist.dirBad, dirOf(f.path)))),
    fileBadRate: Math.max(0, ...pr.files.map(f => hist.rate(hist.fileCount, hist.fileBad, f.path))),
    authorLogPrior: Math.log1p(hist.authorCount.get(authorKey(pr.author)) ?? 0),
    authorBadRate: hist.rate(hist.authorCount, hist.authorBad, authorKey(pr.author)),
    isBot: pr.isBot ? 1 : 0,
    configOrCi: cls('config') || cls('ci') ? 1 : 0,
  };
}
