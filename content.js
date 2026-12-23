// content.js — lists that used to be fixed in legacy.js and are now read from the data (Shahar, 27.11.2026:
// content is data, not code). Change them with a dashboard-inbox file, no code change:
//   finance.longFunds = [ { id, label, in: 'longTerm'|'shortMedium' } ]      the long-range funds (finance folder)
//       the fund's own object is finance[in][id] (value, return, tracks, policy …). Order = order on screen.
//       { "add": "finance.longFunds", "item": { "id": "newFund", "label": "קופה חדשה", "in": "longTerm" } }
//       { "remove": "finance.longFunds", "id": "menorahGemel" }
//   finance.spending.buckets = { names: { food, fun, recurring, oneOff }, map: { <category>: bucket|null } }  (spending folder)
//       which budget bucket each spending category counts in; null = not in the budget; not listed = oneOff.
//       finance.spending.budget.map still wins per category (older override).
//       { "set": "finance.spending.buckets.map.AI וטוקנים", "value": "recurring" }
//   finance.spending.yearly = [ { id, name, amount, renews: 'MM-DD' | 'YYYY-MM-DD', note } ]  (spending folder)
//       charges that come once a year (subscriptions, insurance, licenses); the screen shows each one's monthly share.
//       { "add": "finance.spending.yearly", "item": { "id": "m365", "name": "Microsoft 365", "amount": 429, "renews": "01-20" } }
//   diet.mealTimes = ['בוקר', 'צהריים', 'ערב']    meal groups on the diet page (diet inbox folder)
//       a meal whose cat is not listed still shows, after these.
//   documents = [ { id, name, group, url, note? } ]    the מסמכים page: links to files in Drive  (tasks inbox folder)
//       groups show in the order they first appear; only https links are shown.
//       { "add": "documents", "item": { "id": "warranty", "name": "אחריות מקרר", "group": "דירה", "url": "https://drive.google.com/…" } }
//       { "update": "documents", "id": "warranty", "fields": { "note": "עד 2028" } }   { "remove": "documents", "id": "warranty" }
export const BUCKET_KEYS = ['food', 'recurring', 'oneOff', 'fun'];
// Defaults for a missing name only (the four budget keys are fixed by finance.spending.budget).
const BUCKET_DEFAULT_NAMES = { food: 'אוכל', fun: 'בילויים', recurring: 'שוטפות', oneOff: 'חד-פעמי' };

// -> [{ id, label, in, o }] only funds that exist in the data.
export function longFunds(fin) {
  const f = fin || {};
  const list = Array.isArray(f.longFunds) ? f.longFunds : [];
  return list.filter((d) => d && d.id).map((d) => {
    const where = d.in === 'shortMedium' ? 'shortMedium' : 'longTerm';
    const o = (f[where] || {})[d.id];
    return o && typeof o === 'object' ? { id: String(d.id), label: String(d.label || d.id), in: where, o } : null;
  }).filter(Boolean);
}
export function longTotal(fin) {
  return longFunds(fin).reduce((a, d) => a + (Number(d.o.value) || 0), 0);
}
// The fund's yearly returns: its own `return`, else its first track's.
export function fundReturn(o) {
  if (!o) return null;
  if (o.return) return o.return;
  return (o.tracks && o.tracks[0] && o.tracks[0].return) || null;
}

export function bucketOf(cat, spending) {
  const sp = spending || {};
  const over = sp.budget && sp.budget.map;
  if (over && over[cat] !== undefined) return over[cat];
  const map = (sp.buckets && sp.buckets.map) || {};
  if (map[cat] !== undefined) return map[cat] === null || BUCKET_KEYS.includes(map[cat]) ? map[cat] : 'oneOff';
  return 'oneOff';
}
export function bucketNames(spending) {
  const n = (spending && spending.buckets && spending.buckets.names) || {};
  const out = {};
  for (const k of BUCKET_KEYS) out[k] = n[k] ? String(n[k]) : BUCKET_DEFAULT_NAMES[k];
  return out;
}

// The next renewal on or after `today` (a Date) for 'MM-DD' or 'YYYY-MM-DD' (the year is ignored: it renews yearly).
function nextRenewal(renews, today) {
  const m = /^(?:\d{4}-)?(\d{1,2})-(\d{1,2})$/.exec(String(renews || '').trim());
  if (!m) return null;
  const mo = +m[1] - 1, d = +m[2];
  if (mo < 0 || mo > 11 || d < 1 || d > 31) return null;
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let n = new Date(t0.getFullYear(), mo, d);
  if (n < t0) n = new Date(t0.getFullYear() + 1, mo, d);
  return n;
}
const pad2 = (x) => String(x).padStart(2, '0');
// -> { items: [{ id, name, amount, monthly, next: 'YYYY-MM-DD'|null, days|null, note }], yearTotal, monthTotal }
//    sorted by the nearest renewal; items with no valid date last.
export function yearlyItems(spending, today) {
  const now = today || new Date();
  const list = Array.isArray(spending && spending.yearly) ? spending.yearly : [];
  const items = list.filter((x) => x && x.name).map((x) => {
    const amount = Number(x.amount) || 0;
    const n = nextRenewal(x.renews, now);
    const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return {
      id: String(x.id || x.name), name: String(x.name), amount, monthly: amount / 12,
      next: n ? n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate()) : null,
      days: n ? Math.round((n - t0) / 86400000) : null,
      note: x.note ? String(x.note) : '',
    };
  });
  items.sort((a, b) => (a.days == null ? 1e9 : a.days) - (b.days == null ? 1e9 : b.days));
  const yearTotal = items.reduce((a, x) => a + x.amount, 0);
  return { items, yearTotal, monthTotal: yearTotal / 12 };
}

// Meal groups in order: diet.mealTimes, then any other cat used by a meal.
export function mealTimes(diet) {
  const d = diet || {};
  const out = (Array.isArray(d.mealTimes) ? d.mealTimes : []).map(String).filter(Boolean);
  for (const m of d.meals || []) if (m && m.cat && !out.includes(m.cat)) out.push(m.cat);
  return out;
}

// -> [{ name, items: [{ id, name, url, note }] }] for the מסמכים page. Items without a name or an https link are left out.
export function documentGroups(state) {
  const list = state && Array.isArray(state.documents) ? state.documents : [];
  const groups = new Map();
  for (const d of list) {
    if (!d || !d.id || !d.name || !/^https:\/\//i.test(String(d.url || ''))) continue;
    const g = String(d.group || 'כללי');
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push({ id: String(d.id), name: String(d.name), url: String(d.url), note: d.note ? String(d.note) : '' });
  }
  return [...groups].map(([name, items]) => ({ name, items }));
}
