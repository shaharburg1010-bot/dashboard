// price-sources.mjs — pure parsers for the price sources used by fetch-prices.mjs.
// No network here, so every parser is tested in Node (tests/price-sources.test.js).
const round = (x, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
const num = (v) => { const n = typeof v === 'string' ? Number(v.replace(/[,₪%\s]/g, '')) : Number(v); return isFinite(n) ? n : NaN; };

// Yahoo chart API (v8). The daily change is measured against the official close of the PREVIOUS trading day.
// Ask for range=1d: there meta.previousClose / chartPreviousClose IS that close. Daily bars of a longer range are
// only a fallback, because Yahoo sometimes leaves a day empty (22.12.2026: close null) and the change then came out
// against the day before it (ONTO -8.2% instead of 0%). With an empty day in between, better no change than a wrong one.
// In a longer range chartPreviousClose is the close before its first bar (range=5d -> five days back), never yesterday.
export function yahooQuote(result) {
  const m = result && result.meta;
  if (!m) throw new Error('yahoo: no meta');
  const price = num(m.regularMarketPrice);
  if (!(price > 0)) throw new Error('yahoo: no price');
  const off = (m.gmtoffset || 0) * 1000;
  const dayOf = (sec) => new Date(sec * 1000 + off).toISOString().slice(0, 10);
  const today = dayOf(m.regularMarketTime);
  const ts = result.timestamp || [], closes = (((result.indicators || {}).quote || [])[0] || {}).close || [];
  let prev = num(m.previousClose);
  if (!(prev > 0) && (m.range === '1d' || ts.length <= 1)) prev = num(m.chartPreviousClose);
  if (!(prev > 0)) for (let i = 0; i < ts.length; i++) if (dayOf(ts[i]) < today) prev = closes[i] > 0 ? closes[i] : null;
  return {
    price: round(price),
    changePct: prev > 0 ? round((price / prev - 1) * 100, 2) : null,
    time: new Date(m.regularMarketTime * 1000).toISOString(),
    currency: m.currency, src: 'yahoo',
  };
}

// Look for the first positive number under any of `keys`, anywhere in a JSON value.
export function deepFind(obj, keys) {
  const want = new Set(keys.map((k) => k.toLowerCase()));
  const stack = [obj];
  while (stack.length) {
    const o = stack.shift();
    if (!o || typeof o !== 'object') continue;
    for (const [k, v] of Object.entries(o)) {
      if (want.has(k.toLowerCase()) && v != null && typeof v !== 'object' && !isNaN(num(v))) return num(v);
    }
    for (const v of Object.values(o)) if (v && typeof v === 'object') stack.push(v);
  }
  return NaN;
}

const PRICE_KEYS = ['UnitValuePrice', 'unitValuePrice', 'SellPrice', 'sellPrice', 'RedemptionPrice', 'redemptionPrice',
  'PurchasePrice', 'purchasePrice', 'LastRate', 'lastRate', 'BaseRate', 'Price', 'price', 'lastPrice', 'closePrice'];
const CHANGE_KEYS = ['DayYield', 'dayYield', 'DailyYield', 'dailyYield', 'UnitValueChange', 'Change', 'change', 'changePct',
  'dailyChange', 'DailyChange', 'BaseRateChangePercentage', 'changePercent'];

// TASE Maya API (fund details). The field names changed between versions, so search by name.
export function mayaQuote(j) {
  const price = deepFind(j, PRICE_KEYS);
  if (!(price > 0)) throw new Error('maya: no price');
  const ch = deepFind(j, CHANGE_KEYS);
  const q = { price, changePct: isNaN(ch) ? null : round(ch, 2), src: 'maya' };
  // The day the price and the daily change belong to ("ratesAsOf": "2026-12-09", or yields.dueDate).
  const asOf = mayaDate(j);
  if (asOf) q.asOf = asOf;
  return q;
}
function mayaDate(j) {
  const want = new Set(['ratesasof', 'duedate']);
  const stack = [j];
  while (stack.length) {
    const o = stack.shift();
    if (!o || typeof o !== 'object') continue;
    for (const [k, v] of Object.entries(o)) {
      const m = want.has(k.toLowerCase()) && typeof v === 'string' && /^(\d{4}-\d{2}-\d{2})/.exec(v);
      if (m) return m[1];
    }
    for (const v of Object.values(o)) if (v && typeof v === 'object') stack.push(v);
  }
  return null;
}

// Fund pages (funder.co.il, bizportal) embed the numbers as JSON in the HTML. Find a price that sits
// under a known key ("sellPrice": 241.42), and the daily change the same way.
export function htmlQuote(html, src) {
  const grab = (keys) => {
    for (const k of keys) {
      const m = new RegExp('["\']?' + k + '["\']?\\s*[:=]\\s*["\']?(-?[\\d,]+(?:\\.\\d+)?)', 'i').exec(html);
      if (m && !isNaN(num(m[1]))) return num(m[1]);
    }
    return NaN;
  };
  const price = grab(PRICE_KEYS);
  if (!(price > 0)) throw new Error(src + ': no price');
  const ch = grab(CHANGE_KEYS);
  return { price, changePct: isNaN(ch) ? null : round(ch, 2), src };
}

// Bizportal page of a TASE ETF (קרן סל), e.g. /tradedfund/quote/generalview/1146166:
//   <div class="top-rate-line" ...><div class="num">3,683.36</div><span class="num percent rise"><span>0.2%</span>
// The percent is written without a sign; the class says rise / fall.
export function bizportalEtfQuote(html) {
  const m = /top-rate-line[^>]*>\s*<div class="num">\s*([\d,]+(?:\.\d+)?)\s*<\/div>\s*(?:<span class="num percent ([a-z ]*)">\s*<span>\s*(-?[\d.]+)%)?/i.exec(String(html || ''));
  const price = m ? Number(m[1].replace(/,/g, '')) : NaN;
  if (!(price > 0)) throw new Error('bizportal-etf: no price');
  let ch = m[3] != null ? Number(m[3]) : null;
  if (ch != null && /fall|down|drop/.test(m[2] || '') && ch > 0) ch = -ch;
  return { price, changePct: ch == null || isNaN(ch) ? null : ch, src: 'bizportal-etf' };
}

// TheMarker page of a TASE ETF (קרן סל), e.g. finance.themarker.com/etf/1225994. The class names are
// generated, so the cells are found by their Hebrew labels:
//   <td ...>שער אחרון</td><td ...>6,779.00</td> ... <td ...>שינוי ב-%</td><td ...>‎-0.02</td>
//   <td ...>מועד עדכון אחרון</td><td ...>03/12/2026</td>
// The date matters: Bizportal kept showing the 24.11 price of 1225994 for over a week (found 3.12.2026).
export function themarkerQuote(html) {
  const cell = (label) => {
    const m = new RegExp(label + '\\s*</td>\\s*<td[^>]*>\\s*([^<]*)<').exec(String(html || ''));
    return m ? m[1].replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim() : '';
  };
  const price = num(cell('שער אחרון'));
  if (!(price > 0)) throw new Error('themarker: no price');
  const ch = num(cell('שינוי ב-%'));
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cell('מועד עדכון אחרון'));
  const asOf = d ? `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : null;
  return { price, changePct: isNaN(ch) ? null : round(ch, 2), asOf, src: 'themarker' };
}

// A quote that says it is from more than `days` days ago is stale (a source that stopped updating).
// Quotes without a date are not judged.
export function isStale(q, now = new Date(), days = 5) {
  if (!q || !q.asOf) return false;
  const t = Date.parse(q.asOf + 'T12:00:00Z');
  return isFinite(t) && now.getTime() - t > days * 86400000;
}
