import test from 'node:test';
import assert from 'node:assert/strict';
import { extractBearerToken, isAuthorized } from '../src/mcp/auth.js';

test('extractBearerToken: extrage cheia din header', () => {
  assert.equal(extractBearerToken({ headers: { authorization: 'Bearer mykey' } }), 'mykey');
  assert.equal(extractBearerToken({ headers: { authorization: 'bearer mykey' } }), 'mykey');
  assert.equal(extractBearerToken({ headers: { authorization: 'Bearer   spaced  ' } }), 'spaced');
});

test('extractBearerToken: scheme greșit / lipsă → null', () => {
  assert.equal(extractBearerToken({ headers: { authorization: 'Basic mykey' } }), null);
  assert.equal(extractBearerToken({ headers: { authorization: 'Bearer' } }), null);
  assert.equal(extractBearerToken({ headers: {} }), null);
  assert.equal(extractBearerToken({}), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('isAuthorized: comparare în timp constant', () => {
  assert.equal(isAuthorized('mykey', 'mykey'), true);
  assert.equal(isAuthorized('mykey', 'other'), false);
  assert.equal(isAuthorized('mykey', 'MYKEY'), false);
});

test('isAuthorized: fără cheie configurată sau fără cheie prezentă → false', () => {
  assert.equal(isAuthorized('mykey', null), false);
  assert.equal(isAuthorized('mykey', ''), false);
  assert.equal(isAuthorized(null, 'mykey'), false);
  assert.equal(isAuthorized(undefined, 'mykey'), false);
});