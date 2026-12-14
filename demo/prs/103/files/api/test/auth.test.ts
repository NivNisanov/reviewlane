import { test } from 'node:test';
import assert from 'node:assert/strict';
import { userFromAuthHeader } from '../src/auth.js';

test('valid bearer token maps to its user', () => {
  assert.equal(userFromAuthHeader('Bearer tok_demo_1001'), 'u_1001');
});

test('malformed headers are rejected', () => {
  assert.equal(userFromAuthHeader('tok_demo_1001'), null);
  assert.equal(userFromAuthHeader('Bearer '), null);
  assert.equal(userFromAuthHeader(undefined), null);
});
