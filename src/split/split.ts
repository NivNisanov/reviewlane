// Split check (approach 8): propose a stack of smaller PRs when a PR is big or mixes concerns.
import ts from 'typescript';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
import type { ChangedFile } from '../core/types.js';
import { classifyFile } from '../risk/rules.js';

export interface StackPart { order: number; title: string; files: string[]; lines: number; dependsOn: number[] }
export interface SplitProposal { needed: boolean; reason: string; parts: StackPart[] }

function importsOf(root: string, file: string): string[] {
  const p = join(root, file);
  if (!existsSync(p) || !/\.(ts|tsx)$/.test(p)) return [];
  const info = ts.preProcessFile(readFileSync(p, 'utf8'), true, true);
  return info.importedFiles.map(i => i.fileName).filter(s => s.startsWith('.')).map(s => {
    const base = normalize(join(dirname(file), s)).replace(/\.js$/, '');
    for (const ext of ['.ts', '.tsx', '/index.ts']) if (existsSync(join(root, base + ext))) return base + ext;
    return base;
  });
}

const words = (f: string) => f.split('/').pop()!.replace(/\.(test|spec)?\.?[tj]sx?$/, '').replace(/\.(test|spec)$/, '');

/**
 * maxLines: above this a split is always proposed.
 * mixedMinLines: below this, a PR that touches two unrelated places is still small enough to review in one go,
 * so no split is proposed for mixed concerns alone.
 * minConcernLines: a part with fewer lines of code than this is a small side change, not a separate concern.
 */
export function proposeSplit(root: string, files: ChangedFile[], maxLines = 400, mixedMinLines = 200, minConcernLines = 20): SplitProposal {
  const src = files.filter(f => f.status !== 'deleted');
  // Tests and snapshots don't count toward size: a PR is never split for being well tested.
  const total = files.filter(f => classifyFile(f.path) !== 'test').reduce((s, f) => s + f.added + f.deleted, 0);
  const paths = new Set(src.map(f => f.path));
  const imp = new Map(src.map(f => [f.path, importsOf(root, f.path).filter(p => paths.has(p))]));
  const code = src.filter(f => classifyFile(f.path) === 'source');
  // A hub imports two or more other changed files: it wires pieces together and goes last.
  const hubs = new Set(code.filter(f => (imp.get(f.path) ?? []).filter(p => classifyFile(p) === 'source').length >= 2).map(f => f.path));
  for (let grew = true; grew;) { // anything that imports a hub is wiring too
    grew = false;
    for (const f of code) if (!hubs.has(f.path) && (imp.get(f.path) ?? []).some(p => hubs.has(p))) { hubs.add(f.path); grew = true; }
  }
  const parent = new Map<string, string>();
  const find = (x: string): string => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x)!)), parent.get(x)!));
  const union = (a: string, b: string) => parent.set(find(a), find(b));
  for (const f of code) if (!hubs.has(f.path)) parent.set(f.path, f.path);
  for (const f of code) if (!hubs.has(f.path)) for (const t of imp.get(f.path) ?? []) if (parent.has(t)) union(f.path, t);
  const groups = new Map<string, string[]>();
  for (const f of parent.keys()) { const r = find(f); groups.set(r, [...(groups.get(r) ?? []), f]); }
  // Tests and other files join the group whose code they import or are named after.
  const extra: string[] = [];
  for (const f of src) {
    if (parent.has(f.path) || hubs.has(f.path)) continue;
    const target = (imp.get(f.path) ?? []).find(p => parent.has(p)) ?? [...parent.keys()].find(p => words(p) === words(f.path));
    if (target) groups.get(find(target))!.push(f.path); else extra.push(f.path);
  }
  const lineOf = (p: string) => { const f = files.find(x => x.path === p)!; return f.added + f.deleted; };
  let parts: StackPart[] = [...groups.values()].map(g => ({ order: 0, title: '', files: g.sort(), lines: g.reduce((s, p) => s + lineOf(p), 0), dependsOn: [] }));
  // Order: a group that imports another group goes after it.
  const groupOf = (p: string) => parts.findIndex(x => x.files.includes(p));
  const deps = parts.map((g, i) => new Set(g.files.flatMap(f => imp.get(f) ?? []).map(groupOf).filter(j => j >= 0 && j !== i)));
  const order: number[] = []; const done = new Set<number>();
  while (order.length < parts.length) {
    const next = parts.findIndex((_, i) => !done.has(i) && [...deps[i]].every(j => done.has(j)));
    const pick = next >= 0 ? next : parts.findIndex((_, i) => !done.has(i));
    order.push(pick); done.add(pick);
  }
  parts = order.map((i, k) => ({ ...parts[i], order: k + 1, dependsOn: [...deps[i]].map(j => order.indexOf(j) + 1) }));
  const wire = [...hubs, ...extra];
  if (wire.length) parts.push({ order: parts.length + 1, title: '', files: wire.sort(), lines: wire.reduce((s, p) => s + lineOf(p), 0), dependsOn: parts.map(p => p.order) });
  for (const p of parts) {
    const main = p.files.filter(f => classifyFile(f) === 'source').map(words);
    p.title = wire.length && p.order === parts.length ? `Wire up ${[...new Set(main)].join(', ')}` : `Change ${[...new Set(main)].join(', ')}`;
  }
  // Parts with the same name (the same fix made in two routers, say) are one concern, not two.
  // A part with only a few lines of code (a one-line export, a small prop) rides along with the
  // main change and is not a concern of its own.
  const codeLinesOf = (p: StackPart) => p.files.filter(f => classifyFile(f) !== 'test').reduce((s, f) => s + lineOf(f), 0);
  const concerns = new Set(parts.filter(p => !(wire.length && p.order === parts.length) && codeLinesOf(p) >= minConcernLines).map(p => p.title)).size;
  const needed = total > maxLines || (concerns >= 2 && total > mixedMinLines);
  const reason = total > maxLines ? `${total} changed lines of code is over the ${maxLines}-line limit` : concerns >= 2 ? `mixes ${concerns} separate concerns that do not import each other` : concerns >= 2 ? `${total} lines across ${concerns} concerns is small enough to review in one go` : `${total} lines, ${concerns} concern${concerns === 1 ? '' : 's'}: no split needed`;
  return { needed, reason, parts: needed ? parts : [] };
}
