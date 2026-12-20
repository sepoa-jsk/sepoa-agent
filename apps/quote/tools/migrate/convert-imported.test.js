// node --test tools/migrate/convert-imported.test.js
const test = require('node:test');
const assert = require('node:assert');
const { parseArgs, parseLedger, pickTargets } = require('./convert-imported');

test('대장 CSV — 번호가 아닌 줄 · 중복은 버리고 사용처를 붙인다', () => {
  const rows = parseLedger('\uFEFF날인신청번호,사용처\r\nSM261123000015,"세포아 고객"\nsmr25021200116\t\n메모 줄\nSM261123000015,중복\n');
  assert.deepStrictEqual(rows, [{ no: 'SM261123000015', customer: '세포아 고객' }, { no: 'SMR25021200116', customer: '' }]);
});

test('변환 대상 — 견적서 없는 건 · 이미 변환한 건은 뺀다', () => {
  const targets = [
    { id: 1, files: 1, blocks: 0 }, { id: 2, files: 1, blocks: 3 }, { id: 3, files: 0, blocks: 0 }, { id: 4, files: '1', blocks: '0' },
  ];
  const a = pickTargets(targets, { ids: null, force: false, limit: 0 });
  assert.deepStrictEqual(a.todo.map((t) => t.id), [1, 4]);
  assert.strictEqual(a.done, 1);
  assert.deepStrictEqual(a.noFile.map((t) => t.id), [3]);
  assert.deepStrictEqual(pickTargets(targets, { ids: null, force: true, limit: 0 }).todo.map((t) => t.id), [1, 2, 4]);
  assert.deepStrictEqual(pickTargets(targets, { ids: [2, 4], force: false, limit: 0 }).todo.map((t) => t.id), [4]);
  assert.deepStrictEqual(pickTargets(targets, { ids: null, force: false, limit: 1 }).todo.map((t) => t.id), [1]);
});

test('옵션 — 모르는 옵션은 거부한다', () => {
  assert.strictEqual(parseArgs(['--limit', '5', '--dry-run']).limit, 5);
  assert.strictEqual(parseArgs(['--no-convert']).convert, false);
  assert.throws(() => parseArgs(['--drop']), /모르는 옵션/);
});
