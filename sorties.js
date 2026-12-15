// sorties.js — the "גיחות" page: squadron training days and the sorties flown in each.
// Stored as one field, STATE.army.sorties (section 'army' = צבא, see sections.js — no new collection).
// Until 20.11.2026 it was STATE.sorties (section 'tasks'); boot.js moves it once the server knows 'army'.
// Shape:
//   { goals: { flights, night, sim, days },
//     days: [ { id, date: 'YYYY-MM-DD', copilot, captain, mm1, mm2, note,
//               standby?: 'short' | 'long',
//               dayKind?: 'train' | 'sim'   (label only, when there is no standby: אימונים / מאמן)
//               flights: [ { kind: 'day' | 'night' | 'sim', quals, landing?: 'HH:MM' } ],
//               period? } ] }   period: optional name ('2.26') when a day counts in another period than its date
//                               (e.g. late-June days that belong to 2.26)
// Every text field is free text and optional. 'sim' (מאמן) is counted on its own, not as a sortie.
// Goals are per half-year period (January-June, July-December), named like '2.26'.
// The "last sortie / last night" dates look at all days.
export const SORTIE_KINDS = ['day', 'night', 'sim'];
export const SORTIE_GOALS = { flights: 27, night: 8, sim: 8, days: 45 };

// Field card ("כרטיס שדה") credit days, a goal of its own next to the sorties (Shahar, 15.12.2026).
// Credit is counted in calendar days, not sorties. Each entry covers some dates, and the period's credit is
// the number of distinct dates covered, so overlaps count once:
//   sim, day sortie, night sortie -> its own date;
//   night sortie landing after midnight (a landing time before 12:00) -> its date and the next one;
//   a standby day (short, or long = 120) -> its date and the next one. One entry per standby day, so a
//   Friday-Saturday weekend standby covers Friday, Saturday and Sunday = 3 days.
export const STANDBY_KINDS = ['short', 'long'];
export const normTime = (t) => {
  const m = String(t || '').trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return String(+m[1]).padStart(2, '0') + ':' + m[2];
};
export const lateLanding = (t) => { const v = normTime(t); return !!v && v < '12:00'; };
function nextIso(iso) {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + 1));
  return d.toISOString().slice(0, 10);
}
// The dates one entry covers ([] when it has no activity or no valid date).
export function creditDates(d) {
  if (!d || !validIso(d.date)) return [];
  let span = 0;
  if (STANDBY_KINDS.includes(d.standby)) span = 2;
  for (const f of d.flights || []) {
    const k = SORTIE_KINDS.includes(f && f.kind) ? f.kind : 'day';
    span = Math.max(span, k === 'night' && lateLanding(f.landing) ? 2 : 1);
  }
  return span === 0 ? [] : span === 1 ? [d.date] : [d.date, nextIso(d.date)];
}
// How many credit days each entry adds to its period's total, so the cards add up to the total and a date
// shows its credit on one card only: dates in order, and on the same date the entry covering more goes first.
// -> { [id]: n } for entries of `periodName` (0 when everything it covers was already counted).
export function creditShares(days, periodName) {
  const list = (days || []).filter((d) => validIso(d.date) && dayPeriodName(d) === periodName)
    .map((d, i) => ({ d, i, c: creditDates(d) }))
    .sort((a, b) => (a.d.date < b.d.date ? -1 : a.d.date > b.d.date ? 1 : b.c.length - a.c.length || a.i - b.i));
  const seen = new Set(), out = {};
  for (const x of list) {
    let n = 0;
    for (const dt of x.c) if (!seen.has(dt)) { seen.add(dt); n++; }
    out[x.d.id] = n;
  }
  return out;
}
// What one entry is worth on its own (shown on its card).
export const dayCredit = (d) => (d && validIso(d.date) ? creditDates(d).length : creditDates(Object.assign({}, d, { date: '2000-01-01' })).length);

const DAY_MS = 864e5;
function isoDay(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function daysBetween(fromIso, toIso) {
  const a = Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10));
  const b = Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10));
  return Math.round((b - a) / DAY_MS);
}
export const validIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

// A half-year period: back=0 is the one containing `today`, back=1 the one before it.
// -> { start, end, name } ('YYYY-MM-DD', name like '2.26' = second half of 2026).
export function sortiePeriod(today, back) {
  const t = today || new Date();
  let idx = t.getFullYear() * 2 + (t.getMonth() < 6 ? 0 : 1) - (back || 0);
  const y = Math.floor(idx / 2), h = idx % 2;
  return h === 0
    ? { start: y + '-01-01', end: y + '-06-30', name: '1.' + String(y).slice(2) }
    : { start: y + '-07-01', end: y + '-12-31', name: '2.' + String(y).slice(2) };
}

// The period a day counts in: its own `period` if set, otherwise the half-year of its date.
export function dayPeriodName(d) {
  if (d && /^[12]\.\d{2}$/.test(String(d.period || ''))) return d.period;
  if (!d || !validIso(d.date)) return null;
  const m = +d.date.slice(5, 7), y = d.date.slice(2, 4);
  return (m <= 6 ? '1.' : '2.') + y;
}

// Data is kept for the current and the previous period only. Days without a valid date are kept.
export const keepFrom = (today) => sortiePeriod(today, 1).start;
export function prunePast(days, today) {
  const keep = [sortiePeriod(today, 0).name, sortiePeriod(today, 1).name];
  return (days || []).filter((d) => !validIso(d.date) || keep.includes(dayPeriodName(d)));
}

// Totals for one period (back=0 current, 1 previous) and "last" dates over all days. today: a Date.
export function sortieStats(sorties, today, back) {
  const s = sorties || {};
  const goals = Object.assign({}, SORTIE_GOALS, s.goals || {});
  const t = isoDay(today || new Date());
  const period = sortiePeriod(today, back);
  const out = { day: 0, night: 0, sim: 0, flights: 0, credit: 0, standby: 0, goals, period, lastFlight: null, lastNight: null, lastSim: null };
  const covered = new Set();
  for (const d of s.days || []) {
    if (!validIso(d.date)) continue;
    const inPeriod = dayPeriodName(d) === period.name;
    if (inPeriod) {
      for (const x of creditDates(d)) covered.add(x);
      if (STANDBY_KINDS.includes(d.standby)) out.standby++;
    }
    for (const f of d.flights || []) {
      const k = SORTIE_KINDS.includes(f && f.kind) ? f.kind : 'day';
      if (inPeriod) out[k]++;
      if (k !== 'sim' && (!out.lastFlight || d.date > out.lastFlight)) out.lastFlight = d.date;
      if (k === 'night' && (!out.lastNight || d.date > out.lastNight)) out.lastNight = d.date;
      if (k === 'sim' && (!out.lastSim || d.date > out.lastSim)) out.lastSim = d.date;
    }
  }
  out.flights = out.day + out.night;
  out.credit = covered.size;
  out.sinceFlight = out.lastFlight ? daysBetween(out.lastFlight, t) : null;
  out.sinceNight = out.lastNight ? daysBetween(out.lastNight, t) : null;
  return out;
}

// "28.6.2026" / "28.06.26" / "2026-06-28" -> "2026-06-28" (null if not a real date).
// One-time move of the page from tasks ('sorties') to the צבא section ('army.sorties').
// Returns the new state, or null when there is nothing to move.
export function moveSortiesToArmy(state) {
  if (!state || state.sorties === undefined) return null;
  const next = JSON.parse(JSON.stringify(state));
  const army = next.army || (next.army = {});
  const hasDays = (x) => !!(x && Array.isArray(x.days) && x.days.length);
  // the old copy wins unless the צבא copy already holds days of its own
  if (army.sorties === undefined || (!hasDays(army.sorties) && hasDays(next.sorties))) army.sorties = next.sorties;
  delete next.sorties;
  return next;
}

export function toIsoDate(text) {
  const v = String(text || '').trim();
  let y, m, d;
  let mm = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (mm) { y = +mm[1]; m = +mm[2]; d = +mm[3]; }
  else if ((mm = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/))) { d = +mm[1]; m = +mm[2]; y = +mm[3]; if (y < 100) y += 2000; }
  else return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return isoDay(dt);
}
