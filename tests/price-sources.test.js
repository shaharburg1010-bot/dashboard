import test from 'node:test';
import assert from 'node:assert/strict';
import { yahooQuote, mayaQuote, htmlQuote, deepFind, bizportalEtfQuote, themarkerQuote, isStale } from '../tools/price-sources.mjs';

// Yahoo range=5d: chartPreviousClose is 5 days back; the daily change must use yesterday's close.
const day = (d, h = 20) => Date.UTC(2026, 10, d, h) / 1000;
const yres = (closes, meta = {}) => ({
  meta: { regularMarketPrice: 178.67, regularMarketTime: day(9, 21), gmtoffset: -18000, chartPreviousClose: 202.05, currency: 'USD', ...meta },
  timestamp: [day(3, 14), day(4, 14), day(5, 14), day(6, 14), day(9, 14)],
  indicators: { quote: [{ close: closes }] },
});

test('yahoo: daily change against the previous trading day, not the start of the range', () => {
  const q = yahooQuote(yres([200, 195, 190, 186.64, 178.67]));
  assert.equal(q.price, 178.67);
  assert.equal(q.changePct, -4.27);                       // 178.67 / 186.64 − 1, not / 202.05
});
test('yahoo: today has no bar yet → last bar is yesterday', () => {
  const r = yres([200, 195, 190, 186.64]); r.timestamp = r.timestamp.slice(0, 4);
  r.meta.regularMarketTime = day(9, 16);
  assert.equal(yahooQuote(r).changePct, -4.27);
});
test('yahoo: no bars → previousClose, and chartPreviousClose only for a one-day range', () => {
  assert.equal(yahooQuote({ meta: { regularMarketPrice: 110, regularMarketTime: day(9), previousClose: 100 } }).changePct, 10);
  assert.equal(yahooQuote({ meta: { regularMarketPrice: 110, regularMarketTime: day(9), chartPreviousClose: 100 }, timestamp: [day(9)], indicators: { quote: [{ close: [110] }] } }).changePct, 10);
  assert.throws(() => yahooQuote({ meta: { regularMarketPrice: 0 } }));
});
test('yahoo: the official previous close wins over the bars', () => {
  assert.equal(yahooQuote(yres([200, 195, 190, 100, 178.67], { previousClose: 186.64 })).changePct, -4.27);
  // range=1d with many intraday bars: chartPreviousClose is yesterday
  const r = { meta: { regularMarketPrice: 110, regularMarketTime: day(9, 16), gmtoffset: -18000, chartPreviousClose: 100, range: '1d' },
    timestamp: [day(9, 15), day(9, 16)], indicators: { quote: [{ close: [109, 110] }] } };
  assert.equal(yahooQuote(r).changePct, 10);
});
test('yahoo: yesterday\'s bar is empty → no change, never the change against the day before it', () => {
  assert.equal(yahooQuote(yres([200, 195, 190, null, 178.67])).changePct, null);
});
test('maya: price and change found by name at any depth', () => {
  assert.deepEqual(mayaQuote({ UnitValuePrice: 245.1, DayYield: -0.31 }), { price: 245.1, changePct: -0.31, src: 'maya' });
  assert.deepEqual(mayaQuote({ data: { fund: { sellPrice: '245.10', dailyYield: '0.12' } } }), { price: 245.1, changePct: 0.12, src: 'maya' });
  assert.throws(() => mayaQuote({ name: 'x' }));
  // the day the price belongs to (Maya v1: ratesAsOf, yields.dueDate)
  assert.equal(mayaQuote({ purchasePrice: 431.62, ratesAsOf: '2026-12-09', yields: { dueDate: '2026-12-09', dayYield: -1.9 } }).asOf, '2026-12-09');
  assert.equal(mayaQuote({ fund: { sellPrice: 1, dueDate: '2026-12-08T00:00:00' } }).asOf, '2026-12-08');
  assert.ok(isNaN(deepFind({ a: { b: 'x' } }, ['b'])));
});
test('html pages: numbers embedded as JSON', () => {
  const html = '<script>window.__d = {"fundId":5130661,"sellPrice":"2,451.20","dailyYield":-0.4}</script>';
  assert.deepEqual(htmlQuote(html, 'funder'), { price: 2451.2, changePct: -0.4, src: 'funder' });
  assert.throws(() => htmlQuote('<html>no numbers</html>', 'bizportal'));
});

test('bizportal ETF page: price, and the change sign from rise/fall', () => {
  const up = '<div class="data-row mutual-funds etf"><div class="top-rate-line" style="display: inline-block;"><div class="num">3,683.36</div><span class="num percent rise"><span>0.2%</span></span></div>';
  assert.deepEqual(bizportalEtfQuote(up), { price: 3683.36, changePct: 0.2, src: 'bizportal-etf' });
  assert.equal(bizportalEtfQuote(up.replace('rise', 'fall')).changePct, -0.2);
  assert.throws(() => bizportalEtfQuote('<html></html>'), /no price/);
});

test('themarker ETF page: price, signed change (with a direction mark) and the date', () => {
  const row = (l, v) => `<tr class="fi he"><td class="qn qo xe">${l}</td><td class="qn qo ce qp">${v}</td></tr>`;
  const page = (p, c, d) => '<table><tbody>' + row('שער אחרון', p) + row('שינוי באגורות', '180.15') + row('שינוי ב-%', c) + row('מועד עדכון אחרון', d) + '</tbody></table>';
  assert.deepEqual(themarkerQuote(page('6,779.00', '2.73', '03/12/2026')), { price: 6779, changePct: 2.73, asOf: '2026-12-03', src: 'themarker' });
  assert.equal(themarkerQuote(page('3,684.87', '\u200e-0.02', '03/12/2026')).changePct, -0.02);
  assert.throws(() => themarkerQuote('<html></html>'), /no price/);
});

test('a quote dated more than 5 days back is stale; an undated one is not judged', () => {
  const now = new Date('2026-12-03T15:00:00Z');
  assert.equal(isStale({ asOf: '2026-11-24' }, now), true);
  assert.equal(isStale({ asOf: '2026-12-01' }, now), false);
  assert.equal(isStale({ price: 1 }, now), false);
});
