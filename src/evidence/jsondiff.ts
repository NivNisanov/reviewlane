// Normalize and diff JSON responses so the behavior diff shows only real changes.

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalize(v: unknown, ignore: Set<string>, path = ''): unknown {
  if (typeof v === 'string') {
    if (ISO.test(v)) return '<time>';
    if (UUID.test(v)) return '<id>';
    return v;
  }
  if (Array.isArray(v)) return v.map((x, i) => normalize(x, ignore, `${path}[${i}]`));
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const p = path ? `${path}.${k}` : k;
      if (ignore.has(k) || ignore.has(p) || ignore.has(p.replace(/\[\d+\]/g, '[]'))) continue;
      o[k] = normalize((v as any)[k], ignore, p);
    }
    return o;
  }
  return v;
}

export interface Change { path: string; kind: 'added' | 'removed' | 'changed'; before?: unknown; after?: unknown }

export function diff(a: unknown, b: unknown, path = ''): Change[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  const isObj = (x: unknown) => x && typeof x === 'object' && !Array.isArray(x);
  if (Array.isArray(a) && Array.isArray(b)) {
    const out: Change[] = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const p = `${path}[${i}]`;
      if (i >= a.length) out.push({ path: p, kind: 'added', after: b[i] });
      else if (i >= b.length) out.push({ path: p, kind: 'removed', before: a[i] });
      else out.push(...diff(a[i], b[i], p));
    }
    return out;
  }
  if (isObj(a) && isObj(b)) {
    const out: Change[] = [];
    const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
    for (const k of [...keys].sort()) {
      const p = path ? `${path}.${k}` : k;
      const ha = k in (a as object), hb = k in (b as object);
      if (!ha) out.push({ path: p, kind: 'added', after: (b as any)[k] });
      else if (!hb) out.push({ path: p, kind: 'removed', before: (a as any)[k] });
      else out.push(...diff((a as any)[k], (b as any)[k], p));
    }
    return out;
  }
  return [{ path: path || '(root)', kind: 'changed', before: a, after: b }];
}

/** Paths that differ between two runs of the SAME code are noise (clocks, counters). */
export function noisyPaths(run1: unknown, run2: unknown): string[] {
  return diff(run1, run2).map(c => c.path.replace(/\[\d+\]/g, '[]'));
}
