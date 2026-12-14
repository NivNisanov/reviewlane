import { carts, products } from '../../api/src/data.js';
import { cartTotal, formatPrice, lineTotal, shippingCents } from '../../api/src/pricing.js';

export function CartPage() {
  const lines = carts.get('u_1001') ?? [];
  const total = cartTotal(lines);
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
        <div><span>Shipping</span><span>{shippingCents(total) === 0 ? 'Free' : formatPrice(shippingCents(total))}</span></div>
        <div className="grand"><span>Total</span><span>{formatPrice(total + shippingCents(total))}</span></div>
      </div>
      <button className="checkout">Check out</button>
    </section>
  );
}
