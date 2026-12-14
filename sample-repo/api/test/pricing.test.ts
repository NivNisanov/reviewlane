import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartTotal, shippingCents } from '../src/pricing.js';

test('cart total adds every line', () => {
  assert.equal(cartTotal([{ productId: 1, qty: 1 }, { productId: 2, qty: 3 }]), 12999 + 3 * 1850);
});

test('free shipping from $50', () => {
  assert.equal(shippingCents(4999), 499);
  assert.equal(shippingCents(5000), 0);
});
