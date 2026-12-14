import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartTotal, findProduct, lineTotal } from '../src/pricing.js';

test('line total is price times quantity', () => {
  assert.equal(lineTotal({ productId: 2, qty: 3 }), 3 * 1850);
});

test('unknown products cost nothing and do not throw', () => {
  assert.equal(findProduct(999), undefined);
  assert.equal(lineTotal({ productId: 999, qty: 2 }), 0);
  assert.equal(cartTotal([{ productId: 999, qty: 1 }, { productId: 4, qty: 1 }]), 3325);
});

test('empty cart totals zero', () => {
  assert.equal(cartTotal([]), 0);
});
