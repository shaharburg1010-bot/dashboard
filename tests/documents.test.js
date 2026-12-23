import test from 'node:test';
import assert from 'node:assert/strict';
import { documentGroups } from '../content.js';
import { applyChanges } from '../inbox.js';
import { diff, docFromState, toState } from '../model.js';
import { sectionOfOp } from '../sections.js';

const doc = (id, group, extra) => ({ id, name: 'מסמך ' + id, group, url: 'https://example.com/' + id, ...extra });

test('documents are grouped in the order the groups first appear', () => {
  const g = documentGroups({ documents: [doc('a', 'אישי'), doc('b', 'דירה', { note: 'עד 2028' }), doc('c', 'אישי')] });
  assert.deepEqual(g.map((x) => [x.name, x.items.map((i) => i.id)]), [['אישי', ['a', 'c']], ['דירה', ['b']]]);
  assert.equal(g[1].items[0].note, 'עד 2028');
});

test('missing data is an empty page; items without a name or an https link are left out', () => {
  assert.deepEqual(documentGroups({}), []);
  assert.deepEqual(documentGroups(null), []);
  assert.deepEqual(documentGroups({ documents: [null, { id: 'x' }, doc('y', '', { url: 'javascript:alert(1)' })] }), []);
  assert.equal(documentGroups({ documents: [doc('z')] })[0].name, 'כללי');
});

test('a document is added and removed by data only, and survives the sync format', () => {
  const s0 = { documents: [doc('a', 'אישי')] };
  const { state: s1, errors } = applyChanges(s0, [{ add: 'documents', item: doc('b', 'דירה') }]);
  assert.deepEqual(errors, []);
  const ops = diff(s0, s1);
  assert.deepEqual(ops.map((o) => [o.coll, o.id, sectionOfOp(o)]), [['fields', 'documents', 'tasks']]);
  assert.deepEqual(toState(docFromState(s1)).documents, s1.documents);
  assert.equal(applyChanges(s1, [{ remove: 'documents', id: 'a' }]).state.documents.length, 1);
});
