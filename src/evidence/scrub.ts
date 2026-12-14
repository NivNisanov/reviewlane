// Scrub recorded production requests before they are replayed or stored as evidence.
export interface RecordedRequest { method: string; path: string; headers: Record<string, string>; body?: unknown }

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const CARD = /\b(?:\d[ -]?){13,19}\b/g;
const SENSITIVE_QUERY = /^(email|phone|token|password|ssn|name)$/i;
const DROP_HEADERS = /^(cookie|x-forwarded-for|x-real-ip|user-agent)$/i;

function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(16).slice(0, 6); }

export function scrubText(s: string): string {
  return s.replace(EMAIL, m => `user-${hash(m)}@example.test`).replace(CARD, '<card>');
}

export function scrub(r: RecordedRequest, testToken?: string): { req: RecordedRequest; redactions: string[] } {
  const redactions: string[] = [];
  const url = new URL(r.path, 'http://x');
  for (const [k, v] of [...url.searchParams]) {
    if (SENSITIVE_QUERY.test(k) || EMAIL.test(v)) { url.searchParams.set(k, '<redacted>'); redactions.push(`query ${k}`); }
    EMAIL.lastIndex = 0;
  }
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.headers ?? {})) {
    if (DROP_HEADERS.test(k)) { redactions.push(`header ${k}`); continue; }
    if (/^authorization$/i.test(k)) { headers[k] = testToken ?? '<redacted>'; redactions.push('live auth token swapped for a test token'); continue; }
    const s = scrubText(v);
    if (s !== v) redactions.push(`header ${k}`);
    headers[k] = s;
  }
  const body = r.body === undefined ? undefined : JSON.parse(scrubText(JSON.stringify(r.body)));
  const path = url.pathname + (url.search ? decodeURIComponent(url.search) : '');
  return { req: { method: r.method, path, headers, body }, redactions };
}
