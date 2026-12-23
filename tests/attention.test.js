import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionItems, dueLabel, inDays, isIsoDate, isMoneyDebt, levelGap, policyEnd, priceMark, propertyInfo, tasksNow } from '../content.js';
import { applyChanges } from '../inbox.js';
import { diff, docFromState, toState } from '../model.js';
import { sectionOfOp } from '../sections.js';

const T = '2026-03-10';
const doc = (id, extra) => ({ id, name: id, group: 'g', url: 'https://example.com/' + id, ...extra });
const pol = (id, period) => ({ id, title: 'ביטוח ' + id, company: 'חברה', period });

test('dates: only real ISO dates count', () => {
  assert.ok(isIsoDate('2028-02-29'));
  for (const x of ['2026-02-29', '2026-13-01', '1.3.2026', '', null]) assert.equal(isIsoDate(x), false);
  assert.equal(policyEnd({ period: '01.06.2025 – 31.05.2026' }), '2026-05-31');
  assert.equal(policyEnd({ period: 'מתחדש' }), null);
  assert.deepEqual([0, 1, -1, 5, -5].map(inDays), ['היום', 'מחר', 'אתמול', 'עוד 5 ימים', 'לפני 5 ימים']);
});

test('attention: nothing close is an empty list', () => {
  assert.deepEqual(attentionItems({}, T, 0), []);
  assert.deepEqual(attentionItems({ documents: [doc('a', { expires: '2027-01-01' }), doc('b')] }, T, 0), []);
});

test('attention: each source inside its own warning window, nearest first, plants on top', () => {
  const s = {
    documents: [doc('late', { expires: '2026-01-01' }), doc('edge', { expires: '2026-05-09' }), doc('out', { expires: '2026-05-10' }), doc('early', { expires: '2026-11-01', warnDays: 270 })],
    finance: { insurances: { policies: [pol('p', '01.01.2020 – 31.03.2026'), pol('old', '01.01.2020 – 01.02.2026')] },
      spending: { yearly: [{ id: 'y', name: 'מנוי', amount: 1, renews: '03-20' }] } },
    property: { name: 'דירה', dates: [{ id: 'lease', name: 'חוזה', date: '2026-06-01' }, { id: 'none', name: 'חסר', date: null }] },
  };
  assert.deepEqual(attentionItems(s, T, 2).map((x) => [x.key, x.days]), [
    ['plants', 0], ['doc:late', -68], ['year:y', 10], ['ins:p', 21], ['doc:edge', 60], ['prop:lease', 83], ['doc:early', 236]]);
});

test('attention: handled hides that date only', () => {
  const s = { documents: [doc('a', { expires: '2026-03-20' })], attentionDone: { 'doc:a': '2026-03-20' } };
  assert.equal(attentionItems(s, T, 0).length, 0);
  s.documents[0].expires = '2026-04-01';
  assert.equal(attentionItems(s, T, 0).length, 1);
});

test('tasks now: urgent or close, dated first; labels', () => {
  const t = [{ id: 'a', urgent: true }, { id: 'b' }, { id: 'c', due: '2026-03-11' }, { id: 'd', due: '2026-03-01' }, { id: 'e', due: '2026-03-15' }];
  assert.deepEqual(tasksNow(t, T, 1).map((x) => x.id), ['d', 'c', 'a']);
  assert.deepEqual(tasksNow(t, T, 7).map((x) => x.id), ['d', 'c', 'e', 'a']);
  assert.equal(dueLabel('2026-03-15', T), '15.3');
  assert.equal(dueLabel('2027-12-15', T), '15.12.2027');
  assert.equal(dueLabel(undefined, T), '');
});

test('apartment page is data only and survives the sync format', () => {
  assert.equal(propertyInfo({}), null);
  const s0 = { tasks: [{ id: 't', cat: 'דירה', text: 'x', due: '2026-04-01' }], documents: [doc('a', { group: 'נכס' })],
    finance: { insurances: { policies: [pol('home', '01.06.2025 – 31.05.2026')] } },
    property: { name: 'הדירה', taskCat: 'דירה', docGroup: 'נכס', policies: ['home'], dates: [{ id: 'lease', name: 'חוזה', date: null }] } };
  const { state: s1, errors } = applyChanges(s0, [{ set: 'property.dates[lease].date', value: '2026-08-31' }]);
  assert.deepEqual(errors, []);
  const p = propertyInfo(s1);
  assert.deepEqual(p.dates.map((d) => d.date), ['2026-08-31', '2026-05-31']);
  assert.deepEqual([p.docs.length, p.tasks.length], [1, 1]);
  assert.deepEqual(diff(s0, s1).map((o) => [o.id, sectionOfOp(o)]), [['property', 'tasks']]);
  const back = toState(docFromState(s1));
  assert.deepEqual([back.property, back.tasks[0].due], [s1.property, '2026-04-01']);
});

test('a document of the apartment points to the apartment page, any other to the documents page', () => {
  const doc = (id, group) => ({ id, name: id, group, url: 'https://example.com/' + id, expires: '2026-12-30' });
  const state = { documents: [doc('a', 'נכס'), doc('b', 'אישי')], property: { name: 'הדירה', docGroup: 'נכס' } };
  const href = Object.fromEntries(attentionItems(state, '2026-12-23', 0).map((x) => [x.key, x.href]));
  assert.deepEqual(href, { 'doc:a': '#property', 'doc:b': '#documents' });
});

test('a sum is a money debt, a borrowed thing is not', () => {
  for (const item of ['500 ₪', '≈4,330 ₪', '10,000 ₪', '200$', '$200', '350']) assert.equal(isMoneyDebt({ item }), true, item);
  for (const item of ['ספר', 'ספר "1984"', 'מקדחה', '2 ספרים', '', undefined]) assert.equal(isMoneyDebt({ item }), false, String(item));
});

test('a stock is marked only when its price reached a planned level', () => {
  const l = { target: 300, review: 150, exit: '100' };
  assert.deepEqual([200, 150, 99, 300, null].map((p) => priceMark(p, l)), [null, 'review', 'exit', 'target', null]);
  assert.equal(priceMark(90, { target: '-', review: '-', exit: '' }), null);
  assert.equal(priceMark(90, undefined), null);
});

test('a level shows how far the price has to move, in percent', () => {
  assert.deepEqual([levelGap(200, 250), levelGap(200, '150'), levelGap('1,000', '$900')].map(Math.round), [25, -25, -10]);
  for (const [p, l] of [[200, '-'], [null, 100], [0, 100], [200, '']]) assert.equal(levelGap(p, l), null);
});
