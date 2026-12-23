import test from 'node:test';
import assert from 'node:assert/strict';
import { daysSince, homeAgenda } from '../content.js';
import { diff, docFromState, toState } from '../model.js';

const T = '2026-03-10';
const ev = (d, x, o) => ({ d, x, k: 'me', ...o });
const run = (events, more, now = '12:00') => homeAgenda({ agenda: { day: T, events, birthdays: [], brief: null, ...(more || {}) }, agendaHide: ['שגרה'], trips: [{ id: 't', date: '2026-04-01', done: ['טיסות'], open: ['לינה'] }] }, T, now);

test('agenda: no calendar copy is null, not an empty day', () => assert.equal(homeAgenda({}, T, '12:00'), null));

test('agenda: today by the hour, whole-day first, routines hidden, what ended is marked', () => {
  const r = run([ev(T, 'ב', { t: '13:00', e: '14:00' }), ev(T, 'א', { t: '08:00', e: '10:30' }), ev(T, 'שגרה', { t: '07:00' }), ev('2026-03-09', 'מלון', { to: '2026-03-12', long: true }), ev('2026-03-11', 'מחר', { t: '20:00' })]);
  assert.deepEqual(r.today, [
    { time: '', title: 'מלון', note: 'עד 12.3', over: false },
    { time: '08:00', title: 'א', note: 'עד 10:30', over: true },
    { time: '13:00', title: 'ב', note: 'עד 14:00', over: false }]);
  assert.deepEqual(r.tomorrow, ['20:00 מחר']);
});

test('agenda: the nearest trip is the card with what is open; the rest are lines, repeats once, army and holidays never', () => {
  const s = { k: 'shared' };
  const r = run([ev('2026-04-01', 'טיול', { ...s, to: '2026-04-05', long: true }), ev('2026-05-01', 'טיול', { ...s, to: '2026-05-05', long: true }), ev('2026-03-15', 'הופעה', s), ev('2026-03-22', 'הופעה', s),
    ev('2026-03-20', 'x', { k: 'army', long: true }), ev('2026-03-21', 'חג', { k: 'holiday' }), ev('2026-03-16', 'פרטי')]);
  assert.deepEqual([r.trip.title, r.trip.days, r.trip.last, r.trip.done, r.trip.open], ['טיול', 22, '2026-04-05', ['טיסות'], ['לינה']]);
  assert.deepEqual(r.next.map((x) => x.date), ['2026-03-15', '2026-05-01']);
});

test('agenda: birthdays of the next 30 days, or only the nearest one', () => {
  const b = (...l) => run([], { birthdays: l.map((d) => ({ d, x: d })) }).birthdays.map((x) => x.days);
  assert.deepEqual(b('2026-03-09', '2026-03-12', '2026-03-10', '2026-05-01'), [0, 2]);
  assert.deepEqual(b('2026-05-01', '2026-06-01'), [52]);
});

test('agenda: an old copy says so, an old or unsafe brief is dropped', () => {
  assert.equal(run([], { day: '2026-03-09' }).staleSince, null);
  assert.equal(run([], { day: '2026-03-07' }).staleSince, '2026-03-07');
  assert.equal(run([], { brief: { d: T, x: 'a', url: 'https://example.com' } }).brief.title, 'a');
  assert.equal(run([], { brief: { d: '2026-03-01', x: 'a', url: 'https://example.com' } }).brief, null);
  assert.equal(run([], { brief: { d: T, x: 'a', url: 'javascript:1' } }).brief, null);
});

test('daysSince: the newest date, never negative', () => {
  assert.equal(daysSince(['2026-03-01', '2026-02-01', ''], T), 9);
  assert.equal(daysSince(['2026-03-12'], T), 0);
  assert.equal(daysSince([], T), null);
});

test('agenda: a device that knows the block and changes something else does not write it back', () => {
  const s = { tasks: [{ id: 't1', cat: 'c', text: 'x' }], agenda: { day: T, events: [ev(T, 'א')], birthdays: [], brief: null } };
  const doc = docFromState(s), next = toState(doc);
  assert.deepEqual(next.agenda, s.agenda);
  next.tasks[0].text = 'y';
  assert.ok(diff(toState(doc), next).every((o) => o.id !== 'agenda'));
});
