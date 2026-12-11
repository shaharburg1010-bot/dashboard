// prices.js — puts the hourly prices (prices.json from the GitHub Action) into the finance data.
// Pure function, so it is tested in Node. boot.js fetches the file and turns the result into ops.
//
// Every holding remembers the day its own price was last updated (priceAsOf), and the dates shown
// for "abroad" / "Israel" move only when that side really got new prices. Holdings the file had no
// price for are listed in shortMedium.pricesMissing, so the app can say what is out of date.
//
// "Since purchase" follows the bank: the first time a holding is updated, its cost in ₪ is backed
// out of the bank's own figures (valueIls and gainPct) and stored as costIls; after that gainPct
// is recomputed from it, so it moves with the price and the dollar rate exactly like the bank's.
const clone = (x) => JSON.parse(JSON.stringify(x));
const r2 = (x) => Math.round(x * 100) / 100;

export function ilDate(d) {
  return new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Jerusalem' }).replace(/\//g, '.');
}

// ---- "Daily" means today (Shahar, 10.12.2026) ----
// Every fresh quote stores changeDate: the trading day (YYYY-MM-DD) its changePct belongs to. The screen
// shows the daily change only when that day is today in Israel, so at 00:00 Israel time every paper goes
// back to "—" until its own market trades again: Israeli papers after the TASE opens, US papers after
// Wall Street opens. No holiday calendar: a market that is closed simply gives no quote dated today.
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export function dayIn(d, timeZone) {
  const t = new Date(d);
  return isNaN(t) ? null : t.toLocaleDateString('en-CA', { timeZone });   // en-CA → 2026-12-10
}
export const israelDay = (now = new Date()) => dayIn(now, 'Asia/Jerusalem');
export function isTodayChange(changeDate, now = new Date()) {
  return !!changeDate && changeDate === israelDay(now);
}
// Today's move of a whole portfolio (Shahar, 11.12.2026). items: [{v: value now, changePct: today's % or null}].
// ils = today's shekel change of the papers that traded today; pct = that change over the value of the WHOLE
// portfolio at the start of the day (papers that did not trade yet count too, at an unchanged value).
// Nothing traded yet: ₪0 and 0%.
export function dayMove(items) {
  let total = 0, ils = 0;
  for (const x of items || []) {
    const v = Number(x && x.v) || 0;
    total += v;
    if (x && x.changePct != null && isFinite(x.changePct)) ils += v - v / (1 + x.changePct / 100);
  }
  const start = total - ils;
  return { ils, pct: start ? (ils / start) * 100 : null };
}
// US quote: the date of the last regular-session trade in New York (Yahoo keeps yesterday's time before
// the open and the 16:00 close time after hours). Stooq without a trade date: unknown.
export function usChangeDate(q) {
  if (!q) return null;
  if (q.asOf && ISO_DAY.test(q.asOf)) return q.asOf;
  if (q.src === 'stooq' || !q.time) return null;
  return dayIn(q.time, 'America/New_York');
}
// TASE quote: the date the source gives (TheMarker, Maya); Yahoo's own trade time; otherwise a price that
// moved since the last update was traded today, and an unchanged price keeps the day it had.
export function taseChangeDate(q, prevPrice, newPrice, prevDate, updatedAt) {
  if (!q) return prevDate || null;
  if (q.asOf && ISO_DAY.test(q.asOf)) return q.asOf;
  if (q.src === 'yahoo' && q.time) return dayIn(q.time, 'Asia/Jerusalem');
  if (prevPrice > 0 && newPrice !== prevPrice) return israelDay(updatedAt);
  return prevDate || null;
}
// Israeli funds in the bank list don't carry their security number yet: recognise them by name.
function taseId(x) {
  if (x.sid) return x.sid;
  const l = x.label || '';
  if (/35/.test(l)) return '5130661';
  if (/בנקים/.test(l)) return '5133236';
  if (/טכנולוגיה/.test(l)) return '5131081';
  return null;
}

// Sources quote Israeli funds in agorot or in shekels. Use the scale (÷100, ×1, ×100) that is
// closest to the price we already have, so the value stays in the bank's units.
export function sameScale(price, prev) {
  if (!(prev > 0)) return price;
  const best = [price / 100, price, price * 100].reduce((b, c) => (Math.abs(Math.log(c / prev)) < Math.abs(Math.log(b / prev)) ? c : b));
  return Math.round(best * 1e6) / 1e6;
}

// [kind, id] for every paper in the plan: US tickers from items and actions, Israeli security numbers from actions.
export function planWatchIds(plan) {
  const out = [], seen = new Set(), pl = plan || {};
  const add = (k, id) => { if (id && !seen.has(id)) { seen.add(id); out.push([k, id]); } };
  for (const x of (pl.investments && pl.investments.items) || []) if (x && x.ticker) add('us', String(x.ticker).trim().toUpperCase());
  for (const x of pl.actions || []) {
    if (x && x.ticker) add('us', String(x.ticker).trim().toUpperCase());
    if (x && x.sid) add('tase', String(x.sid).trim());
  }
  return out;
}

export function applyPrices(state, p) {
  const s = clone(state);
  const sm = s.finance && s.finance.shortMedium;
  if (!sm || !p || !p.updatedAt) return { state: s, changed: false };
  const ib = sm.ibkr || {}, bank = sm.bank || {};
  // Already applied this file — unless a holding was added since (e.g. SPMO from the portfolio file)
  // and still has no price although the file has one. Then apply again, or it waits for the next file.
  const unpriced = (ib.holdings || []).some((h) => !(h.price > 0) && p.us && p.us[h.ticker] && p.us[h.ticker].price > 0);
  // Papers named in the plan (items and actions), held or not, keyed by ticker or security number.
  const watchIds = planWatchIds(s.finance.plan);
  const watchOld = s.finance.watchPrices || {};
  const unwatched = watchIds.some(([k, id]) => !watchOld[id] && p[k] && p[k][id] && p[k][id].price > 0);
  if (sm.pricesUpdatedAt && sm.pricesUpdatedAt >= p.updatedAt && !unpriced && !unwatched) return { state: s, changed: false };
  const fx = (p.fx && p.fx.usdIls) || ib.fxUsdIls;
  const day = ilDate(p.updatedAt);
  let any = false;

  let usFresh = false, taseFresh = false;
  const missing = [];
  // abroad
  for (const h of ib.holdings || []) {
    const q = p.us && p.us[h.ticker];
    const fresh = q && q.price > 0;
    if (!fresh) missing.push(h.ticker);
    if (!fresh && fx === ib.fxUsdIls) continue;            // nothing new for this one
    if (h.costIls == null && h.valueIls && h.gainPct != null) h.costIls = r2(h.valueIls / (1 + h.gainPct / 100));
    if (fresh) { h.price = q.price; h.changePct = q.changePct; h.changeDate = usChangeDate(q); h.priceAsOf = day; usFresh = true; }
    h.valueUsd = r2((h.shares || 0) * h.price);
    h.valueIls = r2(h.valueUsd * fx);
    // "since purchase" abroad is in dollars (price vs the nominal cost the bank shows), like the strategy rules
    if (h.costBasis > 0 && h.price > 0) h.gainPct = r2((h.price / h.costBasis - 1) * 100);
    else if (h.costIls) h.gainPct = r2((h.valueIls / h.costIls - 1) * 100);
    any = true;
  }
  if (ib.holdings && ib.holdings.length) {
    ib.totalIls = r2(ib.holdings.reduce((a, h) => a + (h.valueIls || 0), 0));
    ib.totalUsd = r2(ib.holdings.reduce((a, h) => a + (h.valueUsd || 0), 0));
    for (const h of ib.holdings) h.pct = ib.totalIls ? r2(h.valueIls / ib.totalIls * 100) : 0;
  }
  if (p.fx && p.fx.usdIls) { ib.fxUsdIls = r2(p.fx.usdIls * 100) / 100; ib.fxAsOf = day; }
  const spy = p.us && p.us.SPY;
  if (spy && ib.benchmark) { ib.benchmark.price = spy.price; ib.benchmark.changePct = spy.changePct; }

  // Israel (bank funds): value moves with the price; units/price scale is taken from the last value
  for (const x of bank.securitiesBreakdown || []) {
    const id = taseId(x); if (!id) continue;
    const q = p.tase && p.tase[id];
    if (!q || !(q.price > 0)) { missing.push(x.label || id); continue; }
    x.sid = id;
    // a paper added by hand has no price yet: its scale comes from value/units, in agorot like the bank shows it
    const ref = x.price > 0 ? x.price : (x.value > 0 && x.units > 0 ? x.value / x.units * 100 : 0);
    const price = sameScale(q.price, ref);
    // a fund does not move 15% between two updates: a number that far off is a parsing mistake
    if (x.price > 0 && Math.abs(price / x.price - 1) > 0.15) { missing.push(x.label || id); continue; }
    if (x.costIls == null && x.value && x.gainPct != null) x.costIls = r2(x.value / (1 + x.gainPct / 100));
    const k = ref > 0 && x.units > 0 && x.value ? x.value / (x.units * ref) : (x.price > 0 ? 1 : 0.01);
    x.changeDate = taseChangeDate(q, x.price, r2(price), x.changeDate, p.updatedAt);
    x.price = r2(price); x.changePct = q.changePct; x.priceAsOf = day; taseFresh = true;
    if (x.units > 0) x.value = r2(x.units * price * k);
    if (x.costIls) x.gainPct = r2((x.value / x.costIls - 1) * 100);
    any = true;
  }
  // Short range (money-market fund, short bonds), matched by security number. The first time there is
  // no price yet, so the scale comes from value/units, in agorot like the bank shows it.
  const st = s.finance.shortTerm;
  for (const x of (st && st.items) || []) {
    const id = x.sid; if (!id) continue;
    const q = p.tase && p.tase[id];
    if (!q || !(q.price > 0)) { missing.push(x.label || id); continue; }
    const ref = x.price > 0 ? x.price : (x.value > 0 && x.units > 0 ? x.value / x.units * 100 : 0);
    const price = sameScale(q.price, ref);
    if (ref > 0 && Math.abs(price / ref - 1) > 0.15) { missing.push(x.label || id); continue; }
    const k = ref > 0 && x.units > 0 && x.value ? x.value / (x.units * ref) : 0.01;
    x.changeDate = taseChangeDate(q, x.price, r2(price), x.changeDate, p.updatedAt);
    x.price = r2(price); x.changePct = q.changePct; x.priceAsOf = day; taseFresh = true;
    if (x.units > 0) x.value = r2(x.units * price * k);
    if (x.costIls) x.gainPct = r2((x.value / x.costIls - 1) * 100);
    any = true;
  }
  if (st && st.items && st.items.length) st.total = r2(st.items.reduce((a, x) => a + (x.value || 0), 0));
  if (bank.securitiesBreakdown && bank.securitiesBreakdown.length) {
    bank.securities = r2(bank.securitiesBreakdown.reduce((a, x) => a + (x.value || 0), 0));
    for (const x of bank.securitiesBreakdown) x.pct = bank.securities ? r2(x.value / bank.securities * 100) : 0;
  }
  // The plan's papers keep their own last price in finance.watchPrices, so a limit can be checked against
  // the price of a paper that is not held yet. The list comes from the plan in the data, not from code.
  if (watchIds.length || Object.keys(watchOld).length) {
    const watch = {};
    for (const [k, id] of watchIds) {
      const prev = watchOld[id], q = p[k] && p[k][id];
      if (!(q && q.price > 0)) { if (prev) watch[id] = prev; continue; }
      const price = k === 'tase' && prev && prev.price > 0 ? sameScale(q.price, prev.price) : q.price;
      if (k === 'tase' && prev && prev.price > 0 && Math.abs(price / prev.price - 1) > 0.15) { watch[id] = prev; continue; }
      const wp = Math.round(price * 1e4) / 1e4;
      const changeDate = k === 'us' ? usChangeDate(q) : taseChangeDate(q, prev && prev.price, wp, prev && prev.changeDate, p.updatedAt);
      watch[id] = { price: wp, changePct: q.changePct == null ? null : q.changePct, changeDate, priceAsOf: day };
    }
    if (JSON.stringify(watch) !== JSON.stringify(watchOld)) { s.finance.watchPrices = watch; any = true; }
  }
  if (!any) return { state: clone(state), changed: false };
  if (usFresh) ib.pricesAsOf = day;
  if (taseFresh) bank.pricesAsOf = day;
  sm.pricesUpdatedAt = p.updatedAt;
  sm.pricesMissing = missing;

  // one point per day for the chart
  if (Array.isArray(ib.priceHistory)) {
    const prices = {};
    for (const [t, q] of Object.entries(p.us || {})) if (q && q.price > 0) prices[t] = q.price;
    const today = ib.priceHistory.find((e) => e.date === day);
    if (today) Object.assign(today.prices, prices); else ib.priceHistory.push({ date: day, prices });
    if (ib.priceHistory.length > 180) ib.priceHistory = ib.priceHistory.slice(-180);
  }
  return { state: s, changed: true };
}
