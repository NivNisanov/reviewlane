export interface Discount { code: string; percentOff?: number; freeShipping?: boolean; minSubtotalCents?: number }

export const DISCOUNTS: Discount[] = [
  { code: 'SUMMIT10', percentOff: 10, minSubtotalCents: 2000 },
  { code: 'FREESHIP', freeShipping: true },
];

const applied = new Map<string, string>();

export function findDiscount(code: string): Discount | undefined {
  return DISCOUNTS.find(d => d.code === code.trim().toUpperCase());
}

export function applyCode(userId: string, code: string): Discount | null {
  const d = findDiscount(code);
  if (!d) return null;
  applied.set(userId, d.code);
  return d;
}

export function discountFor(userId: string): Discount | undefined {
  const code = applied.get(userId);
  return code ? findDiscount(code) : undefined;
}

export function discountCents(subtotalCents: number, d: Discount | undefined): number {
  if (!d?.percentOff) return 0;
  if (d.minSubtotalCents && subtotalCents < d.minSubtotalCents) return 0;
  return Math.round(subtotalCents * d.percentOff / 100);
}
