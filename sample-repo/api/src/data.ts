export interface Product { id: number; name: string; priceCents: number; stock: number }
export interface CartLine { productId: number; qty: number }

export const products: Product[] = [
  { id: 1, name: 'Trail running shoes', priceCents: 12999, stock: 14 },
  { id: 2, name: 'Merino wool socks', priceCents: 1850, stock: 120 },
  { id: 3, name: 'Waterproof jacket', priceCents: 21900, stock: 6 },
  { id: 4, name: 'Insulated bottle', priceCents: 3325, stock: 48 },
  { id: 5, name: 'Headlamp', priceCents: 4490, stock: 0 },
];

export const carts = new Map<string, CartLine[]>([
  ['u_1001', [{ productId: 1, qty: 1 }, { productId: 2, qty: 3 }]],
  ['u_1002', [{ productId: 3, qty: 1 }]],
  ['u_1003', []],
  ['u_1004', [{ productId: 4, qty: 2 }, { productId: 2, qty: 1 }, { productId: 5, qty: 1 }]],
]);

export const orders = new Map<string, { id: string; userId: string; totalCents: number; status: string }>([
  ['o_501', { id: 'o_501', userId: 'u_1001', totalCents: 18549, status: 'shipped' }],
  ['o_502', { id: 'o_502', userId: 'u_1002', totalCents: 21900, status: 'processing' }],
]);
