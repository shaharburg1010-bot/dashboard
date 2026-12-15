import test from 'node:test';
import assert from 'node:assert/strict';
import { sortieStats, sortiePeriod, prunePast, toIsoDate, moveSortiesToArmy, dayPeriodName, SORTIE_GOALS, dayCredit, creditDates, creditShares, lateLanding, normTime } from '../sorties.js';
import { diff } from '../model.js';
import { sectionOfOp } from '../sections.js';

const S = { days: [
  { id: 'a', date: '2026-06-28', flights: [{ kind: 'day' }, { kind: 'day' }, { kind: 'night' }] },
  { id: 'b', date: '2026-06-30', flights: [{ kind: 'sim' }, { kind: 'sim' }] },
  { id: 'c', date: '2026-07-10', flights: [{ kind: 'day', quals: 'x' }] },
  { id: 'd', date: 'bad', flights: [{ kind: 'night' }] },
  { id: 'e', date: '2026-07-12', flights: [] },
] };

test('counts day/night sorties, keeps simulator apart, ignores days without a valid date', () => {
  const S2 = { days: S.days.map((d) => Object.assign({}, d, { date: d.date.replace('2026-07-', '2026-06-') })) };
  const r = sortieStats(S2, new Date(2026, 5, 30));
  assert.equal(r.flights, 4); assert.equal(r.night, 1); assert.equal(r.day, 3); assert.equal(r.sim, 2);
  assert.equal(r.lastFlight, '2026-06-28'); assert.equal(r.sinceFlight, 2);
  assert.equal(r.lastNight, '2026-06-28'); assert.equal(r.sinceNight, 2);
  assert.equal(r.lastSim, '2026-06-30');
  assert.deepEqual(r.goals, SORTIE_GOALS);
});

test('only the current half-year counts; last dates look at everything', () => {
  // 20.11: period is July-December -> the June days drop out of the counts
  const r = sortieStats(S, new Date(2026, 10, 20));
  assert.deepEqual(r.period, { start: '2026-07-01', end: '2026-12-31', name: '2.26' });
  assert.equal(r.flights, 1); assert.equal(r.night, 0); assert.equal(r.sim, 0);
  assert.equal(r.lastNight, '2026-06-28'); assert.equal(r.lastFlight, '2026-07-10');
  assert.deepEqual(sortiePeriod(new Date(2027, 0, 3)), { start: '2027-01-01', end: '2027-06-30', name: '1.27' });
  assert.deepEqual(sortiePeriod(new Date(2026, 5, 30)), { start: '2026-01-01', end: '2026-06-30', name: '1.26' });
  // previous period, across a year boundary
  assert.equal(sortiePeriod(new Date(2027, 0, 3), 1).name, '2.26');
  const prev = sortieStats(S, new Date(2026, 10, 20), 1);
  assert.equal(prev.period.name, '1.26'); assert.equal(prev.flights, 3); assert.equal(prev.night, 1); assert.equal(prev.sim, 2);
});

test('keeps only the current and previous period', () => {
  const days = [{ id: '1', date: '2025-12-31' }, { id: '2', date: '2026-01-01' }, { id: '3', date: '2026-11-18' }, { id: '4', date: '' }];
  assert.deepEqual(prunePast(days, new Date(2026, 10, 20)).map((d) => d.id), ['2', '3', '4']);
  assert.deepEqual(prunePast(days, new Date(2027, 0, 5)).map((d) => d.id), ['3', '4']);
});

test('empty page and custom goals', () => {
  const r = sortieStats({ goals: { night: 10 } });
  assert.equal(r.flights, 0); assert.equal(r.lastFlight, null); assert.equal(r.sinceFlight, null);
  assert.equal(r.goals.night, 10); assert.equal(r.goals.flights, 27);
});

test('date text from the screen', () => {
  assert.equal(toIsoDate('28.6.2026'), '2026-06-28');
  assert.equal(toIsoDate('7.10.26'), '2026-10-07');
  assert.equal(toIsoDate('2026-11-18'), '2026-11-18');
  assert.equal(toIsoDate('31.2.2026'), null);
  assert.equal(toIsoDate('אתמול'), null);
});

test('moving the page to צבא: one op puts it in army, one deletes the old copy in tasks', () => {
  const view = { tasks: [], sorties: { goals: { night: 8 }, days: [{ id: 'a', date: '2026-11-18', flights: [] }] } };
  const next = moveSortiesToArmy(view);
  assert.deepEqual(next.army.sorties, view.sorties); assert.equal(next.sorties, undefined);
  const ops = diff(view, next);
  const bySec = ops.map((o) => [o.id, sectionOfOp(o), !!o.fields.deleted]);
  assert.deepEqual(bySec.sort(), [['army.sorties', 'army', false], ['sorties', 'tasks', true]]);
  assert.equal(moveSortiesToArmy(next), null);                    // nothing left to move
  // an existing army copy is never overwritten by the old one
  const both = moveSortiesToArmy({ sorties: { days: [] }, army: { sorties: { days: [{ id: 'x' }] } } });
  assert.equal(both.army.sorties.days[0].id, 'x');
});

test('a day can count in another period than its date', () => {
  const days = [{ id: 'j', date: '2026-06-28', period: '2.26', flights: [{ kind: 'night' }] }, { id: 'k', date: '2026-06-29', flights: [{ kind: 'day' }] }];
  assert.equal(dayPeriodName(days[0]), '2.26'); assert.equal(dayPeriodName(days[1]), '1.26');
  const r = sortieStats({ days }, new Date(2026, 10, 20));
  assert.equal(r.flights, 1); assert.equal(r.night, 1);
  // in 1.27 the previous period is 2.26, so the June day moved to 2.26 is still kept; the plain June day is not
  assert.deepEqual(prunePast(days, new Date(2027, 1, 1)).map((d) => d.id), ['j']);
});

test('an empty צבא copy does not hide the real data', () => {
  const r = moveSortiesToArmy({ sorties: { days: [{ id: 'a' }] }, army: { sorties: {} } });
  assert.equal(r.army.sorties.days[0].id, 'a');
});

test('field card credit days: distinct dates covered; a night landing after midnight and each standby day cover the next date too', () => {
  assert.equal(normTime('9:05'), '09:05'); assert.equal(normTime('22.30'), '22:30'); assert.equal(normTime('25:00'), null);
  assert.equal(lateLanding('23:59'), false); assert.equal(lateLanding('00:00'), true); assert.equal(lateLanding('01:30'), true);
  assert.equal(lateLanding(''), false); assert.equal(lateLanding('21:00'), false);
  assert.equal(dayCredit({ flights: [{ kind: 'sim' }, { kind: 'day' }] }), 1);
  assert.equal(dayCredit({ flights: [{ kind: 'night', landing: '23:30' }] }), 1);
  assert.equal(dayCredit({ flights: [{ kind: 'day' }, { kind: 'night', landing: '00:40' }] }), 2);
  assert.equal(dayCredit({ standby: 'long', flights: [] }), 2);
  assert.equal(dayCredit({ standby: 'x', flights: [] }), 0);
  assert.equal(dayCredit({ flights: [] }), 0);
  assert.deepEqual(creditDates({ date: '2027-01-31', standby: 'short' }), ['2027-01-31', '2027-02-01']);
  const days = [
    { id: '1', date: '2027-01-05', flights: [{ kind: 'day' }, { kind: 'day' }] },               // 5
    { id: '2', date: '2027-01-05', flights: [{ kind: 'sim' }] },                                // 5 again
    { id: '3', date: '2027-01-07', flights: [{ kind: 'night', landing: '01:10' }] },             // 7, 8
    { id: '4', date: '2027-01-15', standby: 'short', flights: [] },                             // weekend: 15, 16
    { id: '5', date: '2027-01-16', standby: 'short', flights: [{ kind: 'day' }] },               // 16, 17 -> 3 days in all
    { id: '6', date: '2027-01-11', flights: [] },                                               // nothing
    { id: '7', date: '2026-12-30', standby: 'long', flights: [] },                              // previous period
  ];
  const r = sortieStats({ days }, new Date(2027, 0, 20));
  assert.equal(r.credit, 6); assert.equal(r.standby, 2); assert.equal(r.goals.days, 45);
  assert.equal(r.flights, 4); assert.equal(r.night, 1); assert.equal(r.sim, 1);               // sortie counts unchanged
  assert.equal(sortieStats({ days }, new Date(2027, 0, 20), 1).credit, 2);
});

test('credit shares: a date shows its credit on one card, and the cards add up to the total', () => {
  const days = [
    { id: 't1', date: '2026-12-10', flights: [{ kind: 'day' }] },
    { id: 't2', date: '2026-12-10', flights: [{ kind: 'night' }] },
    { id: 't3', date: '2026-12-11', flights: [{ kind: 'day' }] },
    { id: 's1', date: '2026-12-10', standby: 'short', flights: [] },
    { id: 's2', date: '2026-12-11', standby: 'short', flights: [] },
    { id: 'x', date: '2026-06-01', flights: [{ kind: 'day' }] },
  ];
  const sh = creditShares(days, '2.26');
  assert.deepEqual(sh, { s1: 2, t1: 0, t2: 0, s2: 1, t3: 0 });
  assert.equal(Object.values(sh).reduce((a, b) => a + b, 0), sortieStats({ days }, new Date(2026, 11, 15)).credit);
  assert.deepEqual(creditShares([{ id: 'a', date: '2026-12-01', flights: [{ kind: 'day' }] }, { id: 'b', date: '2026-12-01', flights: [{ kind: 'sim' }] }], '2.26'), { a: 1, b: 0 });
});
