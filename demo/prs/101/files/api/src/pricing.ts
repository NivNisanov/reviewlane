import { products, type CartLine, type Product } from './data.js';

export function formatPrice(cents: number): string {
  return '$' + (cents / 100).toFixed(1);
}

export function findProduct(id: number): Product | undefined {
  return products.find(x => x.id === id);
}

export function lineTotal(line: CartLine): number {
  const p = findProduct(line.productId);
  return p ? p.priceCents * line.qty : 0;
}

export function cartTotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + lineTotal(l), 0);
}

export function shippingCents(totalCents: number): number {
  return totalCents >= 5000 || totalCents === 0 ? 0 : 499;
}
