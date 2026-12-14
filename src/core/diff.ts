import { execFileSync } from 'node:child_process';
import type { ChangedFile } from './types.js';

/** Parse a unified diff (git format) into changed files with line ranges. */
export function parseUnifiedDiff(text: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  let cur: ChangedFile | null = null;
  const lines = text.split('\n');
  let oldLn = 0, newLn = 0;
  const push = (arr: Array<[number, number]>, n: number) => {
    const last = arr[arr.length - 1];
    if (last && n <= last[1] + 1) last[1] = Math.max(last[1], n); else arr.push([n, n]);
  };
  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      cur = { path: '', added: 0, deleted: 0, newRanges: [], oldRanges: [], status: 'modified' };
      files.push(cur);
      const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      if (m) cur.path = m[2];
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('new file mode')) cur.status = 'added';
    else if (line.startsWith('deleted file mode')) cur.status = 'deleted';
    else if (line.startsWith('rename to ')) { cur.status = 'renamed'; cur.path = line.slice(10); }
    else if (line.startsWith('+++ ')) {
      const p = line.slice(4);
      if (p !== '/dev/null') cur.path = p.replace(/^b\//, '');
    } else if (line.startsWith('--- ')) {
      const p = line.slice(4);
      if (cur.status === 'deleted' && p !== '/dev/null') cur.path = p.replace(/^a\//, '');
    } else if (line.startsWith('@@')) {
      const m = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (m) { oldLn = +m[1]; newLn = +m[3]; }
    } else if (line.startsWith('+')) { cur.added++; push(cur.newRanges!, newLn); newLn++; }
    else if (line.startsWith('-')) { cur.deleted++; push(cur.oldRanges!, oldLn); push(cur.newRanges!, Math.max(1, newLn)); oldLn++; }
    else if (line.startsWith(' ')) { oldLn++; newLn++; }
  }
  return files.filter(f => f.path);
}

/** Diff two directory trees with git (works outside a repo). Paths are relative to the roots. */
export function diffDirs(baseDir: string, headDir: string): { text: string; files: ChangedFile[] } {
  let text = '';
  try {
    text = execFileSync('git', ['diff', '--no-index', '--no-color', '-U3', '--', baseDir, headDir], {
      encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    });
  } catch (e: any) {
    // git diff --no-index exits 1 when there are differences
    text = e.stdout?.toString() ?? '';
  }
  const norm = (p: string) => p.replace(/^\/+/, '');
  const a = norm(baseDir) + '/', b = norm(headDir) + '/';
  // Rewrite absolute-ish paths so they are repo-relative.
  text = text.split(a).join('').split(b).join('');
  // Version-control internals, installed packages and our own output are never part of the change.
  const skip = /(^|\/)(\.git|node_modules|dist|\.reviewlane-out)(\/|$)|(^|\/)\.reviewlane-key\.pem$/;
  const files = parseUnifiedDiff(text).filter(f => !skip.test(f.path));
  return { text, files };
}
