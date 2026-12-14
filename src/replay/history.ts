// Build a PR dataset from a git clone of a repo that squash-merges or merge-commits PRs.
import { execFileSync } from 'node:child_process';
import type { PullRequest } from '../core/types.js';
import { classifyFile, isBotAuthor } from '../risk/rules.js';

export interface HistoryPR extends PullRequest {
  /** Looser label kept for comparison: a fix-titled PR within 7 days that only edits files this PR edited. */
  fixedByLoose?: number;
  body: string;
  revertedBy?: number; // PR number of the revert
  revertDays?: number;
  fixedBy?: number; // PR number of a later fix touching the same files
  fixDays?: number;
  isRevert: boolean;
}

const SEP = '\u001e', FS = '\u001f';

export function loadHistory(repoDir: string, repoName: string, since: string): HistoryPR[] {
  const out = execFileSync('git', [
    '-C', repoDir, 'log', '--first-parent', '-m', '--no-renames', `--since=${since}`, '--numstat',
    `--format=${SEP}%H${FS}%aI${FS}%an <%ae>${FS}%s${FS}%b${FS}`,
  ], { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
  const prs: HistoryPR[] = [];
  for (const chunk of out.split(SEP)) {
    if (!chunk.trim()) continue;
    const parts = chunk.split(FS);
    const [sha, date, author, subject, body] = parts;
    const stat = parts.slice(5).join(FS);
    let num: number | null = null, title = subject;
    const squash = subject.match(/^(.*)\s\(#(\d+)\)\s*$/);
    const merge = subject.match(/^Merge pull request #(\d+) from /);
    if (squash) { num = +squash[2]; title = squash[1]; }
    else if (merge) { num = +merge[1]; title = (body.split('\n')[0] || subject).trim(); }
    if (num === null) continue;
    const files = stat.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      const [a, d, ...p] = l.split('\t');
      return { path: p.join('\t'), added: a === '-' ? 0 : +a, deleted: d === '-' ? 0 : +d };
    }).filter(f => f.path);
    if (!files.length) continue;
    prs.push({
      repo: repoName, number: num, title, author, isBot: isBotAuthor(author), mergedAt: date, sha, body, files,
      isRevert: /^Revert\b|^revert[:(]/i.test(title),
    });
  }
  prs.sort((a, b) => a.mergedAt.localeCompare(b.mergedAt));
  dedupe(prs);
  labelOutcomes(prs, repoDir);
  return prs;
}

function dedupe(prs: HistoryPR[]) {
  const seen = new Set<number>();
  for (let i = prs.length - 1; i >= 0; i--) { if (seen.has(prs[i].number)) prs.splice(i, 1); else seen.add(prs[i].number); }
}

const DAY = 86400000;
const NOISE = (p: string) => ['deps', 'docs', 'generated', 'asset'].includes(classifyFile(p)) || /changelog|\.changeset\//i.test(p);

/**
 * Bad outcome labels.
 *  - revertedBy: a later "Revert" PR whose title or body points at this PR (by number, title or commit).
 *  - fixedBy: a later PR within 14 days whose title says fix/hotfix/regression and that edits one of the
 *    same source files. This is a noisy stand-in for "caused an incident"; reported separately.
 */
function labelOutcomes(prs: HistoryPR[], repoDir: string) {
  const byNum = new Map(prs.map(p => [p.number, p]));
  const byTitle = new Map(prs.map(p => [p.title.trim().toLowerCase(), p]));
  const bySha = new Map(prs.map(p => [p.sha.slice(0, 7), p]));
  for (const r of prs) {
    if (!r.isRevert) continue;
    let target: HistoryPR | undefined;
    const text = r.title + '\n' + r.body;
    const quoted = r.title.match(/^Revert\s+"(.+)"\s*$/i)?.[1] ?? r.title.match(/^revert[:(]?\s*"?(.+?)"?$/i)?.[1];
    if (quoted) {
      const q = quoted.replace(/\s\(#\d+\)\s*$/, '').trim().toLowerCase();
      target = byTitle.get(q);
      const n = quoted.match(/\(#(\d+)\)/)?.[1];
      if (!target && n) target = byNum.get(+n);
    }
    if (!target) { const m = text.match(/This reverts commit ([0-9a-f]{7,40})/); if (m) target = bySha.get(m[1].slice(0, 7)); }
    if (!target) { const m = text.match(/(?:revert[s]?|reverting)\s+(?:PR\s*)?#(\d+)/i); if (m) target = byNum.get(+m[1]); }
    if (target && target !== r && target.mergedAt <= r.mergedAt && !target.revertedBy) {
      target.revertedBy = r.number;
      target.revertDays = (Date.parse(r.mergedAt) - Date.parse(target.mergedAt)) / DAY;
    }
  }
  labelFixes(repoDir, prs);

}

const FIX_TITLE = /^(fix|hotfix)\b|\bhot\s?fix\b|\bregression\b|\bfix(es)? (the )?(broken|crash|bug)/i;
export const FIX_WINDOW_DAYS = 14;

/** Old-side line ranges that commit `sha` changed or deleted in `file` (from a zero-context diff). */
function changedOldLines(repoDir: string, sha: string, file: string): [number, number][] {
  let text = '';
  try { text = execFileSync('git', ['-C', repoDir, 'diff', '-U0', '--no-color', `${sha}^`, sha, '--', file], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return []; }   // shallow clone edge: no parent
  const out: [number, number][] = [];
  for (const m of text.matchAll(/^@@ -(\d+)(?:,(\d+))? \+/gm)) {
    const start = +m[1], len = m[2] === undefined ? 1 : +m[2];
    if (len > 0) out.push([start, start + len - 1]);
  }
  return out;
}

/** Commits that last touched the given old-side lines, by `git blame` on the fix's parent. */
function blameShas(repoDir: string, sha: string, file: string, ranges: [number, number][]): Set<string> {
  const shas = new Set<string>();
  if (!ranges.length) return shas;
  const args = ['-C', repoDir, 'blame', '--first-parent', '--porcelain', ...ranges.slice(0, 40).flatMap(([a, b]) => ['-L', `${a},${b}`]), `${sha}^`, '--', file];
  try {
    const text = execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
    for (const m of text.matchAll(/^([0-9a-f]{40}) \d+ \d+/gm)) shas.add(m[1]);
  } catch { /* file did not exist before the fix: nothing to blame */ }
  return shas;
}

/**
 * Follow-up fixes, linked the way bug studies do it (the SZZ method): a fix-titled PR within
 * FIX_WINDOW_DAYS counts against an earlier PR only if it names that PR, or if the lines the fix
 * changes were last written by that PR. Two unrelated fixes to the same big file no longer count.
 */
export function labelFixes(repoDir: string, prs: HistoryPR[]) {
  const bySha = new Map(prs.map(p => [p.sha, p]));
  const byNum = new Map(prs.map(p => [p.number, p]));
  for (let j = 0; j < prs.length; j++) {
    const q = prs[j];
    if (q.isRevert || q.isBot || !FIX_TITLE.test(q.title)) continue;
    const tq = Date.parse(q.mergedAt);
    const inWindow = (p: HistoryPR) => p !== q && Date.parse(p.mergedAt) < tq && tq - Date.parse(p.mergedAt) <= FIX_WINDOW_DAYS * DAY;
    const theirs = q.files.map(f => f.path).filter(f => !NOISE(f) && classifyFile(f) === 'source');
    // looser label, for the before/after comparison
    for (let i = j - 1; i >= 0 && tq - Date.parse(prs[i].mergedAt) <= 7 * DAY; i--) {
      const p = prs[i]; if (p.isRevert || p.fixedByLoose) continue;
      const mine = new Set(p.files.map(f => f.path).filter(f => !NOISE(f) && classifyFile(f) === 'source'));
      if (mine.size && theirs.length && theirs.every(f => mine.has(f))) { p.fixedByLoose = q.number; break; }
    }
    const culprits = new Set<HistoryPR>();
    for (const m of (q.title + '\n' + q.body).matchAll(/(?:introduced|caused|broken|regressed|regression)\s+(?:in|by)\s+(?:PR\s*)?#(\d+)|(?:follow[- ]?up|fixup)\s+(?:to|for|of)\s+#(\d+)/gi)) {
      const p = byNum.get(+(m[1] ?? m[2])); if (p && inWindow(p)) culprits.add(p);
    }
    for (const f of theirs) for (const s of blameShas(repoDir, q.sha, f, changedOldLines(repoDir, q.sha, f))) {
      const p = bySha.get(s); if (p && inWindow(p) && !p.isRevert) culprits.add(p);
    }
    for (const p of culprits) if (!p.fixedBy) { p.fixedBy = q.number; p.fixDays = (tq - Date.parse(p.mergedAt)) / DAY; }
  }
}
