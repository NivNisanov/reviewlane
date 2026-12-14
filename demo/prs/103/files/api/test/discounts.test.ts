import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCode, discountCents, discountFor, findDiscount } from '../src/discounts.js';

test('codes are case and space insensitive', () => {
  assert.equal(findDiscount(' summit10 ')?.code, 'SUMMIT10');
});

test('ten percent off above the minimum', () => {
  assert.equal(discountCents(10000, findDiscount('SUMMIT10')), 1000);
  assert.equal(discountCents(1500, findDiscount('SUMMIT10')), 0);
});

test('applied codes stick to the user', () => {
  applyCode('u_1', 'FREESHIP');
  assert.equal(discountFor('u_1')?.freeShipping, true);
  assert.equal(discountFor('u_2'), undefined);
});
