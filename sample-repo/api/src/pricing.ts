import { products, type CartLine } from './data.js';

export function formatPrice(cents: number): string {
  return '$' + (cents / 100).toFixed(1);
}

export function lineTotal(line: CartLine): number {
  const p = products.find(x => x.id === line.productId);
  if (!p) return 0;
  return p.priceCents * line.qty;
}

export function cartTotal(lines: CartLine[]): number {
  let total = 0;
  for (const l of lines) total += lineTotal(l);
  return total;
}

export function shippingCents(totalCents: number): number {
  return totalCents >= 5000 || totalCents === 0 ? 0 : 499;
}
