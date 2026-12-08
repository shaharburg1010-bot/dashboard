// boot.js runs only in a browser, so this checks the order of steps in runSync from its source.
// Prices must be applied after the data came down from the server: applied to an old local copy they
// write the whole finance block back with old quantities, over the server's newer ones (8.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../boot.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('async function runSync'), src.indexOf('// ---------------- prices'));

test('runSync applies prices only after the section sync', () => {
  const sync = body.indexOf('syncOnce(');
  const prices = body.indexOf('pullPrices(');
  assert.ok(sync > 0, 'syncOnce call found');
  assert.ok(prices > 0, 'pullPrices call found');
  assert.ok(prices > sync, 'pullPrices runs after syncOnce');
  assert.equal(body.split('pullPrices(').length - 1, 1, 'pullPrices is called once per round');
});

test('new prices are pushed in another round', () => {
  assert.match(body, /if \(await pullPrices\(forcePrices\)\) again = true/);
  assert.match(src, /return ops\.length > 0;/);
});
