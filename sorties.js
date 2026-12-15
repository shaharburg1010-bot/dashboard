// sorties.js — the "גיחות" page: squadron training days and the sorties flown in each.
// Stored as one field, STATE.army.sorties (section 'army' = צבא, see sections.js — no new collection).
// Until 20.11.2026 it was STATE.sorties (section 'tasks'); boot.js moves it once the server knows 'army'.
// Shape:
//   { goals: { flights, night, sim, days },
//     days: [ { id, date: 'YYYY-MM-DD', copilot, captain, mm1, mm2, note,
//               standby?: 'short' | 'long',
//               flights: [ { kind: 'day' | 'night' | 'sim', quals, takeoff?: 'HH:MM' } ],
//               period? } ] }   period: optional name ('2.26') when a day counts in another period than its date
//                               (e.g. late-June days that belong to 2.26)
// Every text field is free text and optional. 'sim' (מאמן) is counted on its own, not as a sortie.
// Goals are per half-year period (January-June, July-December), named like '2.26'.
// The "last sortie / last night" dates look at all days.
export const SORTIE_KINDS = ['day', 'night', 'sim'];
export const SORTIE_GOALS = { flights: 27, night: 8, sim: 8, days: 45 };

// Field card ("כרטיס שדה") credit days, a goal of its own next to the sorties (Shahar, 15.12.2026).
// Each date counts once, at the most its activities are worth (days, not sorties):
// sim 1, day sortie 1, night sortie 1 (2 when it takes off at 22:00 or later, or after midnight before 06:00),
// short standby 2, long standby (120) 2. Several entries on the same date still count once.
export const STANDBY_KINDS = ['short', 'long'];
export const normTime = (t) => {
  const m = String(t || '').trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return String(+m[1]).padStart(2, '0') + ':' + m[2];
};
export const lateTakeoff = (t) => { const v = normTime(t); return !!v && (v >= '22:00' || v < '06:00'); };
export function dayCredit(d) {
  let c = 0;
  if (d && STANDBY_KINDS.includes(d.standby)) c = 2;
  for (const f of (d && d.flights) || []) {
    const k = SORTIE_KINDS.includes(f && f.kind) ? f.kind : 'day';
    c = Math.max(c, k === 'night' && lateTakeoff(f.takeoff) ? 2 : 1);
  }
  return c;
}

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
  const byDate = {};
  for (const d of s.days || []) {
    if (!validIso(d.date)) continue;
    const inPeriod = dayPeriodName(d) === period.name;
    if (inPeriod) {
      byDate[d.date] = Math.max(byDate[d.date] || 0, dayCredit(d));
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
  out.credit = Object.values(byDate).reduce((a, b) => a + b, 0);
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
