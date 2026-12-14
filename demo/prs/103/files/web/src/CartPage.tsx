import { carts, products } from '../../api/src/data.js';
import { cartTotal, formatPrice, lineTotal, shippingCents } from '../../api/src/pricing.js';
import { useState } from 'react';
import { discountCents, findDiscount } from '../../api/src/discounts.js';

export function CartPage() {
  const lines = carts.get('u_1001') ?? [];
  const total = cartTotal(lines);
  const [code, setCode] = useState('');
  const d = findDiscount(code);
  const off = discountCents(total, d);
  return (
    <section>
      <h1>Your cart</h1>
      <table className="cart">
        <tbody>
          {lines.map(l => (
            <tr key={l.productId}><td>{products.find(p => p.id === l.productId)?.name}</td><td>× {l.qty}</td><td className="num">{formatPrice(lineTotal(l))}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="totals">
        <div><span>Subtotal</span><span>{formatPrice(total)}</span></div>
        {off > 0 && <div className="disc"><span>Discount ({d!.code})</span><span>−{formatPrice(off)}</span></div>}
        <div><span>Shipping</span><span>{shippingCents(total) === 0 ? 'Free' : formatPrice(shippingCents(total))}</span></div>
        <div className="grand"><span>Total</span><span>{formatPrice(total - off + (d?.freeShipping ? 0 : shippingCents(total - off)))}</span></div>
      </div>
      <div className="code"><input placeholder="Discount code" value={code} onChange={e => setCode(e.target.value)} /></div>
      <button className="checkout">Check out</button>
    </section>
  );
}
