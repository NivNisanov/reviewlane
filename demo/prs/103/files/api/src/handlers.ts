import { carts, orders, products } from './data.js';
import { cartTotal, formatPrice, lineTotal, shippingCents } from './pricing.js';
import { userFromAuthHeader } from './auth.js';
import { applyCode, discountCents, discountFor } from './discounts.js';

export interface Req { method: string; path: string; params: Record<string, string>; headers: Record<string, string | undefined>; body?: any }
export interface Res { status: number; body: unknown }

const meta = () => ({ requestId: crypto.randomUUID(), generatedAt: new Date().toISOString() });

export function listProducts(): Res {
  return { status: 200, body: { ...meta(), products: products.map(p => ({ id: p.id, name: p.name, price: formatPrice(p.priceCents), inStock: p.stock > 0 })) } };
}

export function getProduct(req: Req): Res {
  const p = products.find(x => x.id === Number(req.params.id));
  if (!p) return { status: 404, body: { error: 'not_found' } };
  return { status: 200, body: { ...meta(), id: p.id, name: p.name, price: formatPrice(p.priceCents), stock: p.stock } };
}

export function getCart(req: Req): Res {
  const lines = carts.get(req.params.userId);
  if (!lines) return { status: 404, body: { error: 'no_cart' } };
  const subtotal = cartTotal(lines);
  const discount = discountFor(req.params.userId);
  const off = discountCents(subtotal, discount);
  const shipping = discount?.freeShipping ? 0 : shippingCents(subtotal - off);
  return { status: 200, body: {
    ...meta(),
    lines: lines.map(l => ({ productId: l.productId, qty: l.qty, total: formatPrice(lineTotal(l)) })),
    subtotal: formatPrice(subtotal), discount: off ? formatPrice(off) : undefined, discountCode: discount?.code,
    shipping: formatPrice(shipping), total: formatPrice(subtotal - off + shipping),
  } };
}

export function postDiscount(req: Req): Res {
  if (!carts.has(req.params.userId)) return { status: 404, body: { error: 'no_cart' } };
  const d = applyCode(req.params.userId, String(req.body?.code ?? ''));
  if (!d) return { status: 400, body: { error: 'unknown_code' } };
  return getCart(req);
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
