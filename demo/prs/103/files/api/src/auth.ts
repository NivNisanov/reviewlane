import { timingSafeEqual } from 'node:crypto';

const TOKENS: Array<[string, string]> = [['tok_demo_1001', 'u_1001'], ['tok_demo_1002', 'u_1002']];

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function userFromAuthHeader(header: string | undefined): string | null {
  if (!header) return null;
  const m = header.match(/^Bearer ([A-Za-z0-9_\-.]+)$/);
  if (!m) return null;
  for (const [token, user] of TOKENS) if (sameToken(token, m[1])) return user;
  return null;
}
