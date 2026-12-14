const TOKENS = new Map([['tok_demo_1001', 'u_1001'], ['tok_demo_1002', 'u_1002']]);

export function userFromAuthHeader(header: string | undefined): string | null {
  if (!header) return null;
  const token = header.replace('Bearer ', '');
  return TOKENS.get(token) ?? null;
}
