import { createServer } from 'node:http';
import { getCart, getOrder, getProduct, health, listProducts, postDiscount, type Req, type Res } from './handlers.js';

/** The routes table. ReviewLane reads it to name the endpoints a change can reach. */
export const routes: Record<string, (req: Req) => Res> = {
  'GET /api/health': health,
  'GET /api/products': listProducts,
  'GET /api/products/:id': getProduct,
  'GET /api/cart/:userId': getCart,
  'GET /api/orders/:id': getOrder,
  'POST /api/cart/:userId/discount': postDiscount,
};

export function match(method: string, path: string): { handler: (req: Req) => Res; params: Record<string, string> } | null {
  for (const [key, handler] of Object.entries(routes)) {
    const [m, pattern] = key.split(' ');
    if (m !== method) continue;
    const pp = pattern.split('/'), ap = path.split('/');
    if (pp.length !== ap.length) continue;
    const params: Record<string, string> = {};
    if (pp.every((seg, i) => seg.startsWith(':') ? (params[seg.slice(1)] = decodeURIComponent(ap[i]), true) : seg === ap[i])) return { handler, params };
  }
  return null;
}

const port = Number(process.env.PORT ?? 3000);
createServer((req, res) => {
  let raw = '';
  req.on('data', c => (raw += c));
  req.on('end', () => {
    const url = new URL(req.url ?? '/', 'http://x');
    const hit = match(req.method ?? 'GET', url.pathname);
    const out = hit ? hit.handler({ method: req.method ?? 'GET', path: url.pathname, params: hit.params, headers: req.headers as any, body: raw ? JSON.parse(raw) : undefined })
      : { status: 404, body: { error: 'no_route' } };
    res.writeHead(out.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(out.body));
  });
}).listen(port, () => console.log(`api listening on ${port}`));
