// Turns an evidence bundle into the check run text a reviewer sees on GitHub.
const LANE: Record<string, [string, string]> = {
  green: ['Passes the ReviewLane check: ready to merge', 'success'],
  yellow: ['Yellow lane: quick human check', 'neutral'],
  red: ['Red lane: expert review', 'neutral'],
};
const md = (s: unknown) => String(s ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[|`]/g, c => '\\' + c).replace(/\r?\n/g, ' ');
const v = (x: unknown) => x === undefined ? '(none)' : typeof x === 'string' ? x : JSON.stringify(x);

// One row per distinct change: the same request is often replayed several times
// (by the page and by the tests), and each replay would otherwise repeat its rows.
export function apiRows(changed: any[]) {
  const seen = new Set<string>(); const rows: { req: string; field: string; before: string; after: string }[] = [];
  for (const r of changed) for (const c of r.changes.slice(0, 3)) {
    const row = { req: r.request.method + ' ' + r.request.path, field: c.path, before: v(c.before), after: v(c.after) };
    const k = JSON.stringify(row); if (!seen.has(k)) { seen.add(k); rows.push(row); }
  }
  return rows;
}

export const COMMENT_MARK = '<!-- reviewlane:summary -->';

// The short note on the PR's own page, so a reviewer sees the verdict without opening the
// Checks tab. One comment per PR, edited in place on every new commit.
// Screenshots: each page as it was and as it is now, side by side. Changed pages show open with
// a highlight of what moved; pages that look the same fold away. shots is where this run's PNGs
// were published: a folder on the repo (the Action) or a link for each file (the hosted app).
// Without it the comment has no pictures.
export type Shots = string | ((file: string) => string | undefined);
function screens(ev: any, shots?: Shots) {
  if (!shots || !ev.ui?.pages?.length) return [];
  const url = typeof shots === 'string' ? (f: string) => `${shots}/${encodeURIComponent(f)}?raw=true` : shots;
  const img = (f: string, alt: string) => { const u = url(f); return u ? `<img src="${u}" alt="${alt}" width="420">` : `(${alt} screenshot missing)`; };
  const pair = (p: any) => [`<table><tr><th>Before</th><th>After</th></tr>`, `<tr><td>${img(p.base, 'before')}</td><td>${img(p.head, 'after')}</td></tr></table>`];
  const name = (p: any) => md(p.page || 'home page');
  const changed = ev.ui.pages.filter((p: any) => p.changedPixels > 0), same = ev.ui.pages.filter((p: any) => !(p.changedPixels > 0));
  const L: string[] = ['', '**Screenshots**'];
  for (const p of changed) L.push('', `Page ${name(p)}: ${p.regions.length} ${p.regions.length === 1 ? 'area' : 'areas'} changed`, '', ...pair(p), '',
    `<details><summary>Changed areas highlighted</summary>\n\n${img(p.diff, 'changed areas in red')}\n\n</details>`);
  if (same.length) L.push('', `<details><summary>${same.length === 1 ? '1 page looks' : same.length + ' pages look'} the same (${same.map(name).join(', ')})</summary>`, '', ...same.flatMap((p: any) => [`Page ${name(p)}`, '', ...pair(p), '']), '</details>');
  return L;
}

function testLine(t: any) {
  const total = t.head.passed + t.head.failed, old = t.alreadyFailing?.length ?? 0;
  return `${t.head.passed} of ${total} passing` + (old ? `; ${old} also failed before this PR, so ${old > 1 ? 'they do' : 'it does'} not count against it` : '');
}

export function prComment(ev: any, checkUrl?: string, shotsUrl?: Shots) {
  const [title] = LANE[ev.risk.lane];
  const L: string[] = [COMMENT_MARK, `### ReviewLane: ${ev.risk.lane}. ${title}`, '', md(ev.intent), ''];
  if (ev.claim === 'mismatch') L.push('**The PR says no behavior change, but the replay found changes.**', '');
  const pages = ev.ui ? ev.ui.pages.reduce((s: number, p: any) => s + p.regions.length, 0) : 0;
  L.push(`- **Behavior:** ${ev.api ? ev.api.changed + ' of ' + ev.api.total + ' API responses changed' : 'API not replayed'}, ${ev.ui ? pages + (pages === 1 ? ' page area changed' : ' page areas changed') : 'pages not checked'}`,
    `- **Tests:** ${testLine(ev.tests)}`,
    `- **Why this lane:** ${ev.risk.reasons.slice(0, 2).map((r: any) => md(r.text)).join('; ')}`);
  const proven: string[] = ev.tests.provenChanges ?? [];
  if (proven.length) L.push(`- **Behavior proven by tests:** ${proven.length} of the PR's tests fail on the old code and pass on the new code, for example "${md(proven[0])}"`);
  if (ev.notChecked.length) L.push(`- **Not checked:** ${md(ev.notChecked[0])}${ev.notChecked.length > 1 ? ` (and ${ev.notChecked.length - 1} more)` : ''}`);
  const rows = apiRows((ev.api?.results ?? []).filter((r: any) => r.changes.length));
  const ui = (ev.ui?.pages ?? []).flatMap((p: any) => p.regions.map((r: any) => ({ page: p.page, before: r.beforeText || '(nothing)', after: r.afterText || '(removed)' })));
  if (rows.length || ui.length) {
    L.push('', '**Top changes**', '| Where | Before | After |', '|---|---|---|');
    for (const r of rows.slice(0, 3)) L.push(`| ${md(r.req)} ${md(r.field)} | ${md(r.before)} | ${md(r.after)} |`);
    for (const u of ui.slice(0, 2)) L.push(`| page ${md(u.page)} | ${md(u.before)} | ${md(u.after)} |`);
  }
  L.push(...screens(ev, shotsUrl));
  L.push('', checkUrl ? `[Full report in the ReviewLane check](${checkUrl}), with the whole behavior diff and blast radius.` : 'The full report is in the ReviewLane check on this PR.');
  if (ev.risk.lane === 'green') L.push('', 'ReviewLane never merges. A person merges with the merge button.');
  return L.join('\n');
}

export function checkOutput(ev: any, digest: string) {
  const [title, conclusion] = LANE[ev.risk.lane];
  const L: string[] = [];
  L.push(`**${title}.** ${md(ev.intent)}`, '');
  if (ev.risk.lane === 'green') L.push('ReviewLane never merges. A person merges with the merge button on this PR.', '');
  if (ev.claim === 'confirmed') L.push('The PR says it changes no behavior, and the replay agrees.', '');
  if (ev.claim === 'mismatch') L.push('**The PR says no behavior change, but the replay found changes.**', '');
  L.push(`| API responses changed | Page areas changed | Tests passing |`, `|---|---|---|`,
    `| ${ev.api ? ev.api.changed + ' of ' + ev.api.total : 'n/a'} | ${ev.ui ? ev.ui.pages.reduce((s: number, p: any) => s + p.regions.length, 0) : 'n/a'} | ${ev.tests.head.passed} of ${ev.tests.head.passed + ev.tests.head.failed} |`, '');
  L.push('**Why this lane**', ...ev.risk.reasons.map((r: any) => `- ${md(r.text)}`), '');
  if (ev.notChecked.length) L.push('**Not checked**', ...ev.notChecked.map((n: string) => `- ${md(n)}`), '');
  if (ev.split.needed) L.push('**Proposed stack**', ...ev.split.parts.map((p: any) => `${p.order}. ${md(p.title)} (${p.lines} lines): ${p.files.map((f: string) => '`' + f + '`').join(', ')}`), '');
  const summary = L.join('\n').slice(0, 60000);
  const T: string[] = [];
  const changed = (ev.api?.results ?? []).filter((r: any) => r.changes.length);
  if (changed.length) {
    T.push('### Behavior diff: API', '| Request | Field | Before | After |', '|---|---|---|---|');
    for (const row of apiRows(changed).slice(0, 45)) T.push(`| ${md(row.req)} | ${md(row.field)} | ${md(row.before)} | ${md(row.after)} |`);
    T.push('');
  }
  for (const p of ev.ui?.pages ?? []) if (p.regions.length) T.push(`### Behavior diff: page ${md(p.page)}`, ...p.regions.map((r: any, i: number) => `${i + 1}. ${md(r.beforeText || '(nothing)')} → ${md(r.afterText || '(removed)')}`), '');
  T.push('### Blast radius', ...ev.blast.entryPoints.map((e: any) => `- ${e.kind === 'api' ? 'Endpoint' : 'Page'} ${md(e.name)} (via ${md(e.via)})`), '');
  T.push(`Evidence bundle sealed with Ed25519, digest \`${digest}\`.` + (ev.ui?.pages?.length ? ' Screenshots are in the ReviewLane comment on this PR.' : ''));
  return { conclusion, output: { title, summary, text: T.join('\n').slice(0, 60000) } };
}
