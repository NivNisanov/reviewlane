// Blast radius: which functions changed, who calls them, and which API endpoints and pages they reach.
import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ChangedFile } from '../core/types.js';

export interface Sym { id: string; file: string; name: string; line: number }
export interface BlastEvidence {
  changed: (Sym & { isNew: boolean })[];
  edges: { from: string; to: string }[]; // caller -> callee
  callers: Sym[];
  entryPoints: { kind: 'api' | 'page'; name: string; via: string }[];
}

function listSources(root: string, dir = root, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.') || e === 'dist') continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) listSources(root, p, out);
    else if (/\.(ts|tsx)$/.test(e) && !e.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

type Decl = { name: string; node: ts.Node; nameNode: ts.Node };

function declsOf(sf: ts.SourceFile): Decl[] {
  const out: Decl[] = [];
  const visit = (n: ts.Node, depth: number) => {
    if (ts.isFunctionDeclaration(n) && n.name) out.push({ name: n.name.text, node: n, nameNode: n.name });
    else if (ts.isVariableStatement(n) && depth === 0) {
      for (const d of n.declarationList.declarations) if (ts.isIdentifier(d.name)) out.push({ name: d.name.text, node: n, nameNode: d.name });
    } else if (ts.isMethodDeclaration(n) && ts.isIdentifier(n.name)) out.push({ name: n.name.text, node: n, nameNode: n.name });
    else if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) out.push({ name: n.name.text, node: n, nameNode: n.name });
    if (ts.isClassDeclaration(n)) n.members.forEach(m => visit(m, depth + 1));
  };
  sf.statements.forEach(s => visit(s, 0));
  return out;
}

function enclosing(sf: ts.SourceFile, pos: number): Decl | undefined {
  let best: Decl | undefined;
  for (const d of declsOf(sf)) if (d.node.getStart(sf) <= pos && pos <= d.node.getEnd()) if (!best || d.node.getWidth() < best.node.getWidth()) best = d;
  return best;
}

export function blastRadius(root: string, changed: ChangedFile[], maxDepth = 4): BlastEvidence {
  const files = listSources(root);
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => files,
    getScriptVersion: () => '1',
    getScriptSnapshot: f => { try { return ts.ScriptSnapshot.fromString(readFileSync(f, 'utf8')); } catch { return undefined; } },
    getCurrentDirectory: () => root,
    getCompilationSettings: () => ({ jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, allowJs: true }),
    getDefaultLibFileName: o => ts.getDefaultLibFilePath(o),
    fileExists: ts.sys.fileExists, readFile: ts.sys.readFile, readDirectory: ts.sys.readDirectory,
  };
  const ls = ts.createLanguageService(host);
  const program = ls.getProgram()!;
  const rel = (f: string) => relative(root, f);
  const sym = (sf: ts.SourceFile, d: Decl): Sym => ({ id: `${rel(sf.fileName)}#${d.name}`, file: rel(sf.fileName), name: d.name, line: sf.getLineAndCharacterOfPosition(d.nameNode.getStart(sf)).line + 1 });

  // Entry points: object literals named `routes` / `pages` map a key to a handler or component.
  const entries = new Map<string, { kind: 'api' | 'page'; name: string }[]>();
  for (const f of files) {
    const sf = program.getSourceFile(f)!;
    sf.forEachChild(function walk(n): void {
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && /^(routes|pages)$/.test(n.name.text) && n.initializer && ts.isObjectLiteralExpression(n.initializer)) {
        const kind = n.name.text === 'routes' ? 'api' : 'page';
        for (const p of n.initializer.properties) if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.initializer) && ts.isStringLiteral(p.name)) {
          const list = entries.get(p.initializer.text) ?? []; list.push({ kind, name: p.name.text }); entries.set(p.initializer.text, list);
        }
      }
      n.forEachChild(walk);
    });
  }

  const out: BlastEvidence = { changed: [], edges: [], callers: [], entryPoints: [] };
  const queue: { sf: ts.SourceFile; d: Decl; depth: number; root: string }[] = [];
  for (const c of changed) {
    const f = join(root, c.path);
    const sf = program.getSourceFile(f);
    if (!sf || /\.(test|spec)\.tsx?$/.test(f) || /\/test\//.test(c.path)) continue;
    const ranges = c.newRanges ?? [];
    for (const d of declsOf(sf)) {
      const a = sf.getLineAndCharacterOfPosition(d.node.getStart(sf)).line + 1, b = sf.getLineAndCharacterOfPosition(d.node.getEnd()).line + 1;
      if (c.status === 'added' || ranges.some(([x, y]) => x <= b && y >= a)) {
        const s = sym(sf, d); out.changed.push({ ...s, isNew: c.status === 'added' });
        queue.push({ sf, d, depth: 0, root: s.id });
      }
    }
  }
  const seen = new Set(queue.map(q => sym(q.sf, q.d).id));
  const entrySeen = new Set<string>();
  const addEntry = (name: string, via: string) => {
    for (const e of entries.get(name) ?? []) { const k = e.kind + e.name; if (!entrySeen.has(k)) { entrySeen.add(k); out.entryPoints.push({ ...e, via }); } }
  };
  for (const q of queue) addEntry(q.d.name, q.d.name);
  while (queue.length) {
    const { sf, d, depth, root: origin } = queue.shift()!;
    if (depth >= maxDepth) continue;
    const refs = ls.findReferences(sf.fileName, d.nameNode.getStart(sf)) ?? [];
    for (const r of refs) for (const ref of r.references) {
      const rsf = program.getSourceFile(ref.fileName);
      if (!rsf || ref.isDefinition || /node_modules|\/test\/|\.test\./.test(ref.fileName)) continue;
      const enc = enclosing(rsf, ref.textSpan.start);
      if (!enc) continue;
      const from = sym(rsf, enc), to = sym(sf, d);
      if (from.id === to.id) continue;
      if (!out.edges.some(e => e.from === from.id && e.to === to.id)) out.edges.push({ from: from.id, to: to.id });
      addEntry(enc.name, origin.split('#')[1]);
      if (!seen.has(from.id)) { seen.add(from.id); out.callers.push(from); queue.push({ sf: rsf, d: enc, depth: depth + 1, root: origin }); }
    }
  }
  return out;
}
