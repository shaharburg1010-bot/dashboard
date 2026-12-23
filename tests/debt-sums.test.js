import test from 'node:test';
import assert from 'node:assert/strict';
import { debtSums, isMoneyDebt } from '../content.js';

const items = (...l) => l.map((item) => ({ item }));

test('debt sums: each currency on its own, decimals counted, things are not money', () => {
  assert.deepEqual(debtSums(items('350 ₪', '1,200 ש"ח', '49.90 ₪')), { ils: 1599.9, usd: 0, eur: 0 });
  assert.deepEqual(debtSums(items('200$', '$50', '100 דולר', '30 €')), { ils: 0, usd: 350, eur: 30 });
  assert.deepEqual(debtSums(items('ספר', 'מקדחה 18V')), { ils: 0, usd: 0, eur: 0 });
  assert.deepEqual(debtSums(undefined), { ils: 0, usd: 0, eur: 0 });
});

test('a debt written in words of a currency is money', () => {
  assert.equal(isMoneyDebt({ item: '100 דולר' }), true);
  assert.equal(isMoneyDebt({ item: 'אופניים' }), false);
});
