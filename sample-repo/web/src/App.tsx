import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { CartPage } from './CartPage.js';
import { ProductsPage } from './ProductsPage.js';

/** The pages table. ReviewLane reads it to name the pages a change can reach. */
export const pages: Record<string, () => JSX.Element> = {
  '#/products': ProductsPage,
  '#/cart': CartPage,
};

function App() {
  const [hash, setHash] = useState(location.hash || '#/products');
  useEffect(() => { const f = () => setHash(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const Page = pages[hash] ?? ProductsPage;
  return (
    <div className="shell">
      <header><span className="logo">Summit Outfitters</span><nav><a href="#/products">Shop</a><a href="#/cart">Cart</a></nav></header>
      <main><Page /></main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
