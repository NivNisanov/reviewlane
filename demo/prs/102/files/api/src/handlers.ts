import { carts, orders, products } from './data.js';
import { cartTotal, formatPrice, lineTotal, shippingCents } from './pricing.js';
import { userFromAuthHeader } from './auth.js';

export interface Req { method: string; path: string; params: Record<string, string>; headers: Record<string, string | undefined>; body?: any }
export interface Res { status: number; body: unknown }

const meta = () => ({ requestId: crypto.randomUUID(), generatedAt: new Date().toISOString() });

export function listProducts(): Res {
  return { status: 200, body: { ...meta(), products: products.map(p => ({ id: p.id, name: p.name, price: formatPrice(p.priceCents), currency: 'USD', inStock: p.stock > 0 })) } };
}

export function getProduct(req: Req): Res {
  const p = products.find(x => x.id === Number(req.params.id));
  if (!p) return { status: 404, body: { error: 'not_found' } };
  return { status: 200, body: { ...meta(), id: p.id, name: p.name, price: formatPrice(p.priceCents), currency: 'USD', stock: p.stock } };
}

export function getCart(req: Req): Res {
  const lines = carts.get(req.params.userId);
  if (!lines) return { status: 404, body: { error: 'no_cart' } };
  const total = cartTotal(lines);
  return { status: 200, body: {
    ...meta(),
    lines: lines.map(l => ({ productId: l.productId, qty: l.qty, total: formatPrice(lineTotal(l)) })),
    subtotal: formatPrice(total), shipping: formatPrice(shippingCents(total)), total: formatPrice(total + shippingCents(total)),
  } };
}

export function getOrder(req: Req): Res {
  const user = userFromAuthHeader(req.headers.authorization);
  if (!user) return { status: 401, body: { error: 'unauthorized' } };
  const o = orders.get(req.params.id);
  if (!o || o.userId !== user) return { status: 404, body: { error: 'not_found' } };
  return { status: 200, body: { ...meta(), id: o.id, status: o.status, total: formatPrice(o.totalCents) } };
}

export function health(): Res {
  return { status: 200, body: { ok: true, uptimeMs: Math.round(performance.now()) } };
}
