import { products } from '../../api/src/data.js';
import { formatPrice } from '../../api/src/pricing.js';

export function ProductsPage() {
  return (
    <section>
      <h1>Gear for the trail</h1>
      <ul className="grid">
        {products.map(p => (
          <li key={p.id} className="card">
            <div className="name">{p.name}</div>
            <div className="price">{formatPrice(p.priceCents)}</div>
            <div className={p.stock > 0 ? 'stock' : 'stock out'}>{p.stock > 0 ? 'In stock' : 'Sold out'}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
