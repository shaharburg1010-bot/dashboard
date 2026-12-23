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
//   documents = [ { id, name, group, url, note?, expires?: 'YYYY-MM-DD', warnDays? } ]    the מסמכים page: links to files in Drive  (tasks inbox folder)
//       groups show in the order they first appear; only https links are shown.
//       { "add": "documents", "item": { "id": "warranty", "name": "אחריות מקרר", "group": "דירה", "url": "https://drive.google.com/…" } }
//       { "update": "documents", "id": "warranty", "fields": { "note": "עד 2028" } }   { "remove": "documents", "id": "warranty" }
//       expires: the document shows up in "כדאי לטפל" on the home page warnDays before it (default 60).
//   property = { name, taskCat, docGroup, policies: [<finance.insurances policy id>], dates: [ { id, name, date|null, note?, warnDays? } ] }
//       the apartment page (tasks inbox folder). Rent and mortgage come from finance.realEstate, tasks from the category
//       taskCat, documents from the group docGroup. A date that is null shows as missing.
//       { "set": "property.dates[lease].date", "value": "2027-08-31" }
//   attentionDone = { <item key>: <its date> }   what Shahar marked as handled; the item returns only when its date changes.
//   tasks[].due = 'YYYY-MM-DD'   optional
//   agenda = { day, events: [{ d, to?, t?, e?, x, k, long? }], birthdays: [{ d, x }], brief: { d, x, url }|null }
//       a copy of the calendar for the home page. Written by a service on Shahar's machine, never by hand and never by the app.
//       d = first day, to = last day, t/e = start and end hour, x = title, k = 'me'|'shared'|'army'|'holiday', long = a trip or a few days.
//   agendaHide = ['title', ...]   calendar titles that never show on the home page (daily routines)
//   trips = [ { id, date, done: [..], open: [..] } ]   what is booked and what is not, for the event that starts on `date`
//       { "path": "trips", "value": [{ "id": "t1", "date": "2027-05-01", "done": ["טיסות"], "open": ["לינה"] }], "replace": true }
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

// Where a stock's price stands against its plan: 'exit' or 'review' when it fell to that level, 'target' when it rose to it.
// Levels may be typed text ("109.3") or '-' for none.
export function priceMark(price, levels) {
  const n = (v) => { const x = parseFloat(String(v ?? '').replace(/[,$]/g, '')); return x > 0 ? x : null; };
  const p = n(price), l = levels || {}, target = n(l.target), review = n(l.review), exit = n(l.exit);
  if (p == null) return null;
  if (exit != null && p <= exit) return 'exit';
  if (review != null && p <= review) return 'review';
  return target != null && p >= target ? 'target' : null;
}

// Gain in shekels of one holding: its value now less what it cost in shekels as the bank records it (costIls).
// Abroad this includes the dollar rate, so it may be a loss next to a positive percent, which follows the paper's own price.
// Without a shekel cost it is worked back from the percent.
export function gainIls(value, costIls, gainPct) {
  const v = Number(value) || 0;
  if (costIls != null && Number(costIls) > 0) return v - Number(costIls);
  return gainPct == null ? null : v - v / (1 + gainPct / 100);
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

// -> [{ name, items: [{ id, name, url, note, expires, warnDays }] }] for the מסמכים page. Items without a name or an https link are left out.
// A debt is money when it holds a sum (500 ₪, ≈4,330 ₪, 200$, or a bare number). Anything else is a borrowed thing
// (a book, a drill): it shows with the tasks, not under finance (Shahar, 23.12.2026).
export function isMoneyDebt(d) {
  const s = String((d && d.item) || '').trim();
  return /[\d][\d,.]*\s*(₪|\$|€|ש["״]ח|שקל|דולר|יורו)|[₪$€]\s*\d/.test(s) || /^\D{0,2}[\d,.]+$/.test(s);
}

// What the debts add up to, each currency on its own (no conversion). One sum per debt: its first one.
export function debtSums(list) {
  const out = { ils: 0, usd: 0, eur: 0 };
  for (const d of list || []) {
    const s = String((d && d.item) || '');
    const m = /([₪$€])?\s*(\d[\d,]*(?:\.\d+)?)\s*(₪|\$|€|ש["״]ח|שקל|דולר|יורו|$)/.exec(s);
    if (!m || (!m[1] && !m[3] && !/^\D{0,2}[\d,.]+$/.test(s.trim()))) continue;
    const sign = m[1] || m[3];
    out[/\$|דולר/.test(sign) ? 'usd' : /€|יורו/.test(sign) ? 'eur' : 'ils'] += Number(m[2].replace(/,/g, ''));
  }
  return out;
}

export function documentGroups(state) {
  const list = state && Array.isArray(state.documents) ? state.documents : [];
  const groups = new Map();
  for (const d of list) {
    if (!d || !d.id || !d.name || !/^https:\/\//i.test(String(d.url || ''))) continue;
    const g = String(d.group || 'כללי');
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push({ id: String(d.id), name: String(d.name), url: String(d.url), note: d.note ? String(d.note) : '',
      expires: isIsoDate(d.expires) ? d.expires : null, warnDays: warnOf(d, 60) });
  }
  return [...groups].map(([name, items]) => ({ name, items }));
}

/* ---------- dates: what needs attention, the apartment page, task dates (23.12.2026) ---------- */
export function isIsoDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
function warnOf(x, dflt) { return Number.isFinite(x.warnDays) && x.warnDays >= 0 ? x.warnDays : dflt; }
export function daysUntil(iso, todayIso) { return Math.round((Date.parse(iso) - Date.parse(todayIso)) / 864e5); }
export function inDays(n) {
  if (n === 0) return 'היום';
  if (n === 1) return 'מחר';
  if (n === -1) return 'אתמול';
  return n > 0 ? 'עוד ' + n + ' ימים' : 'לפני ' + -n + ' ימים';
}

// The end of a policy's period ('01.06.2026 – 31.05.2027') -> 'YYYY-MM-DD' or null.
export function policyEnd(p) {
  const m = /(\d{2})\.(\d{2})\.(\d{4})\s*$/.exec(String((p && p.period) || ''));
  const iso = m ? m[3] + '-' + m[2] + '-' + m[1] : '';
  return isIsoDate(iso) ? iso : null;
}
function policiesOf(state) {
  const ins = state && state.finance && state.finance.insurances;
  return ((ins && Array.isArray(ins.policies)) ? ins.policies : []).filter((p) => p && p.id && p.title);
}

// -> { name, taskCat, dates: [{ id, name, note, date|null, warnDays }], docs: [...], tasks: [...] } or null.
export function propertyInfo(state) {
  const p = state && state.property;
  if (!p || typeof p !== 'object') return null;
  const dates = (Array.isArray(p.dates) ? p.dates : []).filter((d) => d && d.id && d.name)
    .map((d) => ({ id: String(d.id), name: String(d.name), note: d.note ? String(d.note) : '', date: isIsoDate(d.date) ? d.date : null, warnDays: warnOf(d, 90) }));
  const ids = Array.isArray(p.policies) ? p.policies : [];
  for (const x of policiesOf(state)) if (ids.includes(x.id)) dates.push({ id: 'ins:' + x.id, name: String(x.title), note: String(x.company || ''), date: policyEnd(x), warnDays: 45 });
  const g = documentGroups(state).find((x) => x.name === p.docGroup);
  return { name: String(p.name || 'דירה'), taskCat: String(p.taskCat || ''), docGroup: String(p.docGroup || ''), dates, docs: g ? g.items : [],
    tasks: ((state.tasks) || []).filter((t) => t.cat === p.taskCat) };
}

// What to show under "כדאי לטפל": documents, insurance, yearly charges and apartment dates that are close, and plants to water.
// `plantsDue` = how many plants to water today. -> [{ key, title, note, date, days, href }], nearest first.
// An insurance or a yearly charge that ended over 30 days ago is dropped; a document or an apartment date stays until handled.
export function attentionItems(state, todayIso, plantsDue) {
  const s = state || {}, out = [], done = s.attentionDone || {};
  const add = (key, title, note, date, warn, href, keep) => {
    if (!date || done[key] === date) return;
    const days = daysUntil(date, todayIso);
    if (days > warn || (!keep && days < -30)) return;
    out.push({ key, title, note, date, days, href });
  };
  const pr = propertyInfo(s);
  for (const g of documentGroups(s)) for (const d of g.items) add('doc:' + d.id, d.name, 'תוקף המסמך', d.expires, d.warnDays, pr && g.name === pr.docGroup ? '#property' : '#documents', true);
  for (const p of policiesOf(s)) add('ins:' + p.id, String(p.title), 'ביטוח שמסתיים', policyEnd(p), 45, '#finance');
  const [y, m, d] = todayIso.split('-').map(Number);
  for (const x of yearlyItems(s.finance && s.finance.spending, new Date(y, m - 1, d)).items) add('year:' + x.id, x.name, 'חידוש שנתי', x.next, 30, '#finance');
  if (pr) for (const x of pr.dates) if (!x.id.startsWith('ins:')) add('prop:' + x.id, x.name, pr.name, x.date, x.warnDays, '#property', true);
  out.sort((a, b) => a.days - b.days);
  if (plantsDue) out.unshift({ key: 'plants', title: plantsDue === 1 ? 'צמח אחד להשקיה' : plantsDue + ' צמחים להשקיה', note: '', date: todayIso, days: 0, href: '#plants' });
  return out;
}

/* ---------- the calendar on the home page (24.12.2026) ---------- */
// -> null when there is no calendar copy; else
// { today: [{ time, title, note, over }], tomorrow: [text], trip: { title, date, days, last, done, open }|null,
//   next: [{ title, date, days, open }], birthdays: [{ title, date, days }], brief, staleSince: 'YYYY-MM-DD'|null }
// `now` = 'HH:MM'. The nearest trip is the card; `next` = the other things to wait for, from two days ahead.
export function homeAgenda(state, todayIso, now) {
  const a = state && state.agenda;
  if (!a || typeof a !== 'object') return null;
  const hide = Array.isArray(state.agendaHide) ? state.agendaHide : [];
  const evs = (Array.isArray(a.events) ? a.events : []).filter((e) => e && isIsoDate(e.d) && e.x && !hide.includes(e.x));
  const last = (e) => (isIsoDate(e.to) ? e.to : e.d);
  const at = (day) => evs.filter((e) => e.d <= day && last(e) >= day)
    .map((e) => ({ e, key: e.d < day || !e.t ? '' : e.t })).sort((x, y) => x.key.localeCompare(y.key)).map((x) => x.e);
  const today = at(todayIso).map((e) => {
    const till = last(e) > todayIso ? 'עד ' + dayMonth(last(e)) : e.e ? 'עד ' + e.e : '';
    return { time: e.d === todayIso && e.t ? e.t : '', title: String(e.x), note: till, over: !!e.e && last(e) === todayIso && e.e <= now };
  });
  const tomorrowIso = addDaysIso(todayIso, 1);
  const tomorrow = at(tomorrowIso).filter((e) => e.d === tomorrowIso).map((e) => (e.t ? e.t + ' ' : '') + e.x);
  const plans = new Map((Array.isArray(state.trips) ? state.trips : []).filter((t) => t && t.date).map((t) => [t.date, t]));
  const list = (v) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
  const wait = (e) => { const p = e.long && plans.get(e.d) || {}; return { title: String(e.x), date: e.d, last: last(e), days: daysUntil(e.d, todayIso), done: list(p.done), open: list(p.open) }; };
  const seen = new Set(), ahead = [];
  for (const e of evs.filter((x) => x.d > todayIso && (x.k === 'shared' || x.long) && x.k !== 'army' && x.k !== 'holiday').sort((x, y) => x.d.localeCompare(y.d))) {
    if (!e.long && seen.has(e.x)) continue;   // a weekly event shows once
    seen.add(e.x); ahead.push(e);
  }
  const trip = ahead.find((e) => e.long) || null;
  const birthdays = (Array.isArray(a.birthdays) ? a.birthdays : []).filter((b) => b && isIsoDate(b.d) && b.d >= todayIso && b.x)
    .map((b) => ({ title: String(b.x), date: b.d, days: daysUntil(b.d, todayIso) })).sort((x, y) => x.days - y.days)
    .filter((b, i) => i === 0 || b.days <= 30);
  const br = a.brief;
  return { today, tomorrow, trip: trip && wait(trip), next: ahead.filter((e) => e !== trip && e.d > tomorrowIso).map(wait), birthdays,
    brief: br && br.x && isIsoDate(br.d) && daysUntil(br.d, todayIso) >= -1 && /^https:\/\//.test(br.url || '') ? { title: String(br.x), date: br.d, url: br.url } : null,
    staleSince: isIsoDate(a.day) && daysUntil(a.day, todayIso) < -1 ? a.day : null };
}
function addDaysIso(iso, n) { return new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10); }
function dayMonth(iso) { return Number(iso.slice(8)) + '.' + Number(iso.slice(5, 7)); }

// Days since the newest date in the list, or null when there is none. A date in the future counts as today.
export function daysSince(dates, todayIso) {
  const l = (dates || []).filter(isIsoDate).sort().pop();
  return l ? Math.max(0, -daysUntil(l, todayIso)) : null;
}

// Tasks for "עכשיו": urgent, or due within `ahead` days (or late). Dated ones first, by date; the rest keep their order.
export function tasksNow(tasks, todayIso, ahead) {
  const has = (t) => isIsoDate(t.due);
  const list = (tasks || []).filter((t) => t.urgent || (has(t) && daysUntil(t.due, todayIso) <= ahead));
  return list.map((t, i) => [t, i]).sort((a, b) => (has(a[0]) ? a[0].due : '9999').localeCompare(has(b[0]) ? b[0].due : '9999') || a[1] - b[1]).map((x) => x[0]);
}
export function dueLabel(iso, todayIso) {
  if (!isIsoDate(iso)) return '';
  const n = daysUntil(iso, todayIso);
  if (n >= -1 && n <= 1) return inDays(n);
  const short = Number(iso.slice(8)) + '.' + Number(iso.slice(5, 7));
  return iso.slice(0, 4) === todayIso.slice(0, 4) || Math.abs(n) < 180 ? short : short + '.' + iso.slice(0, 4);
}
