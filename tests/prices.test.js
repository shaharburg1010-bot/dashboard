import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPrices, sameScale, isTodayChange, usChangeDate, taseChangeDate, dayMove } from '../prices.js';

const state = () => ({ finance: { shortMedium: {
  ibkr: { fxUsdIls: 3.112, holdings: [
    { ticker: 'QQQ', shares: 9, price: 704.4, changePct: -0.01, gainPct: -7.03, valueUsd: 6339.6, valueIls: 19728.84 },
    { ticker: 'AINT', shares: 210, price: 29.407, changePct: 2.73, gainPct: -16.97, valueUsd: 6175.47, valueIls: 19218.06 } ],
    benchmark: { ticker: 'SPY', price: 1, changePct: 0 },
    priceHistory: [{ date: '25.10.2026', prices: { QQQ: 704.4 } }] },
  bank: { securities: 70285.68, securitiesBreakdown: [
    { label: 'קרן מחקה מדד ת״א 35 — הראל', value: 24224.08, price: 241.42, units: 100.34, gainPct: 1.28, changePct: -1.09 },
    { label: 'ETF מחקה מדד בנקים וביטוח ישראל', value: 46061.6, price: 454.66, units: 101.31, gainPct: 13.84, changePct: -1.34 } ] },
} } });

const P = { updatedAt: '2026-10-26T10:23:00Z', fx: { usdIls: 3.2 }, us: { QQQ: { price: 710, changePct: 0.8 }, SPY: { price: 760, changePct: 0.1 } },
  tase: { '5130661': { price: 24500, changePct: 1.5 } }, errors: ['AINT: x'] };

test('prices: values, totals, bank-style gain, agorot, history; missing ticker keeps old', () => {
  const { state: s, changed } = applyPrices(state(), P);
  assert.equal(changed, true);
  const ib = s.finance.shortMedium.ibkr, q = ib.holdings[0], a = ib.holdings[1];
  assert.equal(q.price, 710); assert.equal(q.valueUsd, 6390); assert.equal(q.valueIls, 20448);
  // cost backed out of the bank figure (19728.84 / 0.9297) → gain moves with price AND fx
  assert.ok(Math.abs(q.gainPct - ((20448 / (19728.84 / (1 - 0.0703)) - 1) * 100)) < 0.02);
  assert.equal(a.price, 29.407);                          // no new price → unchanged price
  assert.equal(a.valueIls, 19761.5);                     // …but revalued at the new dollar rate
  assert.equal(ib.totalIls, 40209.5);
  assert.equal(ib.fxUsdIls, 3.2); assert.equal(ib.benchmark.price, 760);
  const ta = s.finance.shortMedium.bank.securitiesBreakdown[0];
  assert.equal(ta.price, 245); assert.equal(ta.sid, '5130661');      // 24500 agorot → 245 ₪
  assert.ok(Math.abs(ta.value - 24224.08 * 245 / 241.42) < 0.05);
  assert.equal(s.finance.shortMedium.bank.securitiesBreakdown[1].value, 46061.6);
  assert.equal(ib.priceHistory.length, 2); assert.equal(ib.priceHistory[1].date, '26.10.2026');
  assert.equal(ib.pricesAsOf, '26.10.2026');
  // same file again → nothing to do
  assert.equal(applyPrices(s, P).changed, false);
});

test('prices: Israeli fund in shekels or agorot keeps the bank scale; a wild number is ignored; dates move only when fresh', () => {
  const P2 = { updatedAt: '2026-11-10T16:00:00Z', us: {}, fx: null, errors: ['5133236: all sources failed'],
    tase: { '5130661': { price: 2.4521, changePct: 0.4 } } };       // shekels this time
  const s0 = state(); s0.finance.shortMedium.ibkr.pricesAsOf = '01.11.2026'; s0.finance.shortMedium.bank.pricesAsOf = '13.10.2026';
  const { state: s, changed } = applyPrices(s0, P2);
  assert.equal(changed, true);
  const [ta, banks] = s.finance.shortMedium.bank.securitiesBreakdown;
  assert.equal(ta.price, 245.21); assert.equal(ta.priceAsOf, '10.11.2026');
  assert.equal(banks.value, 46061.6);                                   // no price → untouched
  assert.equal(s.finance.shortMedium.bank.pricesAsOf, '10.11.2026');
  assert.equal(s.finance.shortMedium.ibkr.pricesAsOf, '01.11.2026');    // nothing new abroad → date stays
  assert.deepEqual(s.finance.shortMedium.pricesMissing, ['QQQ', 'AINT', 'ETF מחקה מדד בנקים וביטוח ישראל']);

  const bad = { updatedAt: '2026-11-10T17:00:00Z', us: { QQQ: { price: 700, changePct: 0 } }, tase: { '5130661': { price: 310 } } };
  const r = applyPrices(state(), bad).state.finance.shortMedium;
  assert.equal(r.bank.securitiesBreakdown[0].price, 241.42);           // +28% for an index fund = parsing mistake
  assert.ok(r.pricesMissing.includes('קרן מחקה מדד ת״א 35 — הראל'));
  assert.equal(r.bank.pricesAsOf, undefined);
});

test('sameScale picks agorot or shekels by the previous price', () => {
  assert.equal(sameScale(24500, 241.42), 245);
  assert.equal(sameScale(2.45, 241.42), 245);
  assert.equal(sameScale(245, 241.42), 245);
  assert.equal(sameScale(245, undefined), 245);
});

test('prices: a holding added after the file was applied gets its price from the same file', () => {
  const P = { updatedAt: '2026-11-20T11:24:00Z', fx: { usdIls: 3.3 }, tase: {},
    us: { QQQ: { price: 645, changePct: -2 }, SPMO: { price: 124.04, changePct: -2.09 } } };
  const s0 = { finance: { shortMedium: { pricesUpdatedAt: P.updatedAt, bank: {}, ibkr: { fxUsdIls: 3.3, holdings: [
    { ticker: 'QQQ', shares: 9, price: 645, priceAsOf: '20.11.2026', costIls: 22381.85 },
    { ticker: 'SPMO', shares: 14, costIls: 5848.72 } ] } } } };
  const { state: s, changed } = applyPrices(s0, P);
  assert.equal(changed, true);
  const spmo = s.finance.shortMedium.ibkr.holdings[1];
  assert.equal(spmo.price, 124.04);
  assert.equal(spmo.valueUsd, 1736.56);
  // all priced and the same file again: nothing to do
  assert.equal(applyPrices(s, P).changed, false);
});

test('prices: abroad gain is in dollars when the nominal cost is known', () => {
  const st = state();
  st.finance.shortMedium.ibkr.holdings[0].costBasis = 586.88;
  st.finance.shortMedium.ibkr.holdings[0].costIls = 22681.92;   // bank's adjusted cost: ignored for the % abroad
  const { state: s } = applyPrices(st, P);
  assert.equal(s.finance.shortMedium.ibkr.holdings[0].gainPct, Math.round((710 / 586.88 - 1) * 10000) / 100);
});

test('prices: short range gets price (agorot, like the bank), daily change, value, gain and total', () => {
  const s0 = state();
  s0.finance.shortTerm = { total: 5160.66, items: [
    { sid: '5139324', label: 'מור כספית', units: 2000, value: 2183.2, costIls: 2182 },
    { sid: '1146166', label: 'קסם 0-2', units: 81, value: 2977.46, costIls: 2976.81 } ] };
  const p = { updatedAt: '2026-11-23T12:00:00Z', tase: { '5139324': { price: 1.0917, changePct: 0.01 }, '1146166': { price: 3682.86, changePct: 0.19 } } };
  const st = applyPrices(s0, p).state.finance.shortTerm;
  const [m, k] = st.items;
  assert.equal(m.price, 109.17); assert.equal(m.changePct, 0.01); assert.equal(m.value, 2183.4);
  assert.ok(Math.abs(m.gainPct - (2183.4 / 2182 - 1) * 100) < 0.01);
  assert.equal(k.price, 3682.86); assert.equal(k.value, 2983.12);
  assert.equal(st.total, 5166.52);
});

test('prices: an Israeli paper added by hand (no price yet, value = its cost) gets a shekel value from an agorot price', () => {
  const s0 = state();
  s0.finance.shortMedium.bank.securitiesBreakdown.push({ sid: '5130661', label: 'ת״א 35', units: 4000, costIls: 16000, value: 16000 });
  s0.finance.shortMedium.bank.securitiesBreakdown[0].sid = 'x';   // keep the old row out of the way
  const { state: s } = applyPrices(s0, { updatedAt: '2026-11-24T10:00:00Z', fx: { usdIls: 3.3 }, us: {}, tase: { '5130661': { price: 410, changePct: 0.5 } } });
  const row = s.finance.shortMedium.bank.securitiesBreakdown.find((x) => x.label === 'ת״א 35');
  assert.equal(row.value, 16400);               // 4000 units × 410 agorot
  assert.equal(row.gainPct, 2.5);
});

import { withDataTickers } from '../tools/fetch-prices.mjs';
test('prices: tickers from the data are added to the config (a new paper in the vault needs no code)', () => {
  const fin = { shortMedium: { ibkr: { holdings: [{ ticker: 'NVDA' }, { ticker: 'meta' }] }, bank: { securitiesBreakdown: [{ sid: '5130661' }] } },
    shortTerm: { items: [{ sid: '1146166' }] },
    plan: { investments: { items: [{ ticker: 'ONTO' }] }, actions: [{ item: 'x', ticker: 'AMAT' }, { item: 'y', sid: '5131081' }, { item: 'bad', ticker: '1;rm' }] } };
  const c = withDataTickers({ us: ['QQQ'], tase: ['5133236'], fx: 'USDILS' }, fin);
  assert.deepEqual(c.us.sort(), ['AMAT', 'META', 'NVDA', 'ONTO', 'QQQ']);
  assert.deepEqual(c.tase.sort(), ['1146166', '5130661', '5131081', '5133236']);
  assert.equal(c.fx, 'USDILS');
  assert.deepEqual(withDataTickers({ us: ['QQQ'], tase: [] }, null).us, ['QQQ']);
});

test('prices: papers in the plan that are not held get their own price in finance.watchPrices', () => {
  const s0 = state();
  s0.finance.plan = { investments: { items: [{ ticker: 'onto' }] },
    actions: [{ item: 'ת"א 35', sid: '1225994' }, { item: 'QQQ', ticker: 'QQQ' }, { item: 'המרה', side: 'המרה' }] };
  const P3 = { updatedAt: '2026-12-01T20:00:00Z', fx: { usdIls: 3.24 }, us: { QQQ: { price: 658.15, changePct: 1.1 }, ONTO: { price: 189.46, changePct: 6.19 } },
    tase: { '1225994': { price: 6610, changePct: 2.46 } } };
  const { state: s, changed } = applyPrices(s0, P3);
  assert.equal(changed, true);
  const w = s.finance.watchPrices;
  assert.deepEqual(Object.keys(w).sort(), ['1225994', 'ONTO', 'QQQ']);
  assert.equal(w['1225994'].price, 6610); assert.equal(w.ONTO.price, 189.46); assert.equal(w.QQQ.priceAsOf, '01.12.2026');
  // same file again → nothing to do
  assert.equal(applyPrices(s, P3).changed, false);
  // a paper added to the plan later is priced from the same file, without waiting for a new one
  const s1 = JSON.parse(JSON.stringify(s)); s1.finance.plan.actions.push({ item: 'SPMO', ticker: 'SPMO' });
  const P4 = Object.assign({}, P3, { us: Object.assign({ SPMO: { price: 126.39, changePct: 1.93 } }, P3.us) });
  assert.equal(applyPrices(s1, P4).state.finance.watchPrices.SPMO.price, 126.39);
  // next day: the source answers in shekels → kept in the same scale; a paper left out of the plan is dropped
  const s2 = JSON.parse(JSON.stringify(s)); s2.finance.plan.investments.items = [];
  const P5 = { updatedAt: '2026-12-02T20:00:00Z', us: {}, tase: { '1225994': { price: 66.4, changePct: 0.45 } } };
  const w2 = applyPrices(s2, P5).state.finance.watchPrices;
  assert.equal(w2['1225994'].price, 6640); assert.equal(w2['1225994'].priceAsOf, '02.12.2026');
  assert.equal(w2.QQQ.price, 658.15); assert.equal(w2.ONTO, undefined);
});

// ---- daily change = today only (Shahar, 10.12.2026) ----
// 10.12.2026 is a Thursday. December: Israel UTC+2, New York UTC−5. TASE trades Mon–Fri, US Mon–Fri.
// `shown` is the screen's rule (dayChg in legacy.js): the change only when its trading day is today in Israel.
const shown = (x, now) => (isTodayChange(x.changeDate, new Date(now)) ? x.changePct : null);
const dayState = () => { const s = state(); s.finance.shortMedium.bank.securitiesBreakdown[1].sid = '5133236'; return s; };
const quotes = (updatedAt, usTime, taseAsOf) => ({ updatedAt, fx: { usdIls: 3.2 },
  us: { QQQ: { price: 700, changePct: 0.6, time: usTime, src: 'yahoo' }, AINT: { price: 30, changePct: 1.6, time: usTime, src: 'yahoo' } },
  tase: { '5130661': { price: 245, changePct: -0.8, asOf: taseAsOf, src: 'themarker' }, '5133236': { price: 455, changePct: 0.4, asOf: taseAsOf, src: 'maya' } } });
const view = (s, now) => ({
  us: s.finance.shortMedium.ibkr.holdings.map((h) => shown(h, now)),
  il: s.finance.shortMedium.bank.securitiesBreakdown.map((x) => shown(x, now)) });

test('daily: before the TASE opens nothing shows; after it opens only Israeli papers', () => {
  // 08:30 Israel: yesterday's US close (16:00 NY = 21:00Z) and yesterday's TASE date
  let s = applyPrices(dayState(), quotes('2026-12-10T06:30:00Z', '2026-12-09T21:00:00Z', '2026-12-09')).state;
  assert.equal(s.finance.shortMedium.ibkr.holdings[0].changeDate, '2026-12-09');
  assert.deepEqual(view(s, '2026-12-10T06:30:00Z'), { us: [null, null], il: [null, null] });
  // 10:30 Israel: TASE traded today, Wall Street not yet
  s = applyPrices(s, quotes('2026-12-10T08:30:00Z', '2026-12-09T21:00:00Z', '2026-12-10')).state;
  assert.deepEqual(view(s, '2026-12-10T08:30:00Z'), { us: [null, null], il: [-0.8, 0.4] });
});

test('daily: after the US opens both show; the final move stays until 00:00 Israel, then resets', () => {
  // 17:00 Israel = 10:00 NY
  let s = applyPrices(dayState(), quotes('2026-12-10T15:00:00Z', '2026-12-10T14:59:00Z', '2026-12-10')).state;
  assert.deepEqual(view(s, '2026-12-10T15:00:00Z'), { us: [0.6, 1.6], il: [-0.8, 0.4] });
  // 23:30 Israel: the US closed at 23:00, the day's final move still shows
  s = applyPrices(s, quotes('2026-12-10T21:30:00Z', '2026-12-10T21:00:00Z', '2026-12-10')).state;
  assert.deepEqual(view(s, '2026-12-10T21:30:00Z'), { us: [0.6, 1.6], il: [-0.8, 0.4] });
  // 00:30 Israel on Friday: reset without any new price
  assert.deepEqual(view(s, '2026-12-10T22:30:00Z'), { us: [null, null], il: [null, null] });
  // an after-hours quote time after 00:00 Israel is still Thursday in New York → not Friday's change
  assert.equal(usChangeDate({ time: '2026-12-10T23:30:00Z', src: 'yahoo' }), '2026-12-10');
  s = applyPrices(s, quotes('2026-12-10T23:40:00Z', '2026-12-10T23:30:00Z', '2026-12-10')).state;
  assert.deepEqual(view(s, '2026-12-10T23:40:00Z'), { us: [null, null], il: [null, null] });
});

test('daily: Friday both markets trade; Saturday (or a TASE holiday) shows nothing', () => {
  const s = applyPrices(dayState(), quotes('2026-12-11T17:00:00Z', '2026-12-11T16:30:00Z', '2026-12-11')).state;
  assert.deepEqual(view(s, '2026-12-11T17:00:00Z'), { us: [0.6, 1.6], il: [-0.8, 0.4] });
  // Saturday: the sources still give Friday's quotes
  const sat = applyPrices(s, quotes('2026-12-12T09:00:00Z', '2026-12-11T21:00:00Z', '2026-12-11')).state;
  assert.deepEqual(view(sat, '2026-12-12T09:00:00Z'), { us: [null, null], il: [null, null] });
  // a TASE holiday on a weekday: the Israeli quote keeps the last trading day, US trades
  const hol = applyPrices(s, quotes('2026-12-14T17:00:00Z', '2026-12-14T16:00:00Z', '2026-12-11')).state;
  assert.deepEqual(view(hol, '2026-12-14T17:00:00Z'), { us: [0.6, 1.6], il: [null, null] });
});

test('daily: trade day of a quote without a date', () => {
  assert.equal(usChangeDate({ price: 1, time: '2026-12-10T08:00:00Z', src: 'stooq' }), null);   // fetch time, not a trade
  assert.equal(usChangeDate({ price: 1, asOf: '2026-12-09', src: 'stooq' }), '2026-12-09');
  assert.equal(usChangeDate(undefined), null);
  // TASE: Yahoo's own trade time; otherwise a moved price traded today, an unchanged one keeps its day
  assert.equal(taseChangeDate({ src: 'yahoo', time: '2026-12-10T08:00:00Z' }, 1, 1, null, '2026-12-10T09:00:00Z'), '2026-12-10');
  assert.equal(taseChangeDate({ src: 'bizportal' }, 240, 241, '2026-12-09', '2026-12-10T08:00:00Z'), '2026-12-10');
  assert.equal(taseChangeDate({ src: 'bizportal' }, 240, 240, '2026-12-09', '2026-12-10T08:00:00Z'), '2026-12-09');
  assert.equal(taseChangeDate({ src: 'bizportal' }, 0, 240, undefined, '2026-12-10T08:00:00Z'), null);
  assert.equal(isTodayChange(null, new Date('2026-12-10T10:00:00Z')), false);
  // a short-range fund and a plan paper get the day too
  const s0 = dayState();
  s0.finance.shortTerm = { items: [{ label: 'k', sid: '5139324', value: 1000, units: 10, price: 100 }] };
  s0.finance.plan = { investments: { items: [{ ticker: 'QQQ' }] } };
  const P3 = quotes('2026-12-10T08:30:00Z', '2026-12-09T21:00:00Z', '2026-12-10');
  P3.tase['5139324'] = { price: 100.5, changePct: 0.5, src: 'maya', asOf: '2026-12-09' };
  const s = applyPrices(s0, P3).state;
  assert.equal(s.finance.shortTerm.items[0].changeDate, '2026-12-09');
  assert.equal(s.finance.watchPrices.QQQ.changeDate, '2026-12-09');
});

// ---- today's % of a whole portfolio (Shahar, 11.12.2026) ----
// The % is today's shekel move over the value of the WHOLE portfolio at the start of the day,
// not an average of only the papers that traded today.
test('day move: one paper -2% inside a bigger portfolio moves the portfolio by its share only', () => {
  // ₪16,400 paper down 2% in a ₪126,000 portfolio (the rest did not trade yet)
  const m = dayMove([{ v: 16400, changePct: -2 }, { v: 109600, changePct: null }]);
  assert.ok(Math.abs(m.ils - (16400 - 16400 / 0.98)) < 1e-9);            // ≈ −₪334.69
  assert.equal(m.pct.toFixed(2), '-0.26');
  assert.ok(Math.abs(m.pct - m.ils / (126000 - m.ils) * 100) < 1e-12);
});

test('day move: nothing traded yet → ₪0 and 0%; all traded → the weighted move; empty → no %', () => {
  assert.deepEqual(dayMove([{ v: 100, changePct: null }, { v: 50 }]), { ils: 0, pct: 0 });
  const all = dayMove([{ v: 102, changePct: 2 }, { v: 99, changePct: -1 }]);   // start 100 + 100, now 201
  assert.ok(Math.abs(all.ils - 1) < 1e-9); assert.ok(Math.abs(all.pct - 0.5) < 1e-9);
  assert.deepEqual(dayMove([]), { ils: 0, pct: null });
  assert.deepEqual(dayMove(null), { ils: 0, pct: null });
});
