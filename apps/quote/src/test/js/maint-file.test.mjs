// 유지보수 견적 — 파일에서 읽은 값을 '유지보수 기준' 칸에 넣는 규칙(maintPatchOf) 테스트(2026-12-21)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './dom-shim.mjs';

const { maintPatchOf } = await load('views/quote/wizard/maint-file.js');

test('구축 견적서 — 직접 입력 기준으로 공급가 · 계약일 · 원 계약명을 넣는다', () => {
  const { patch } = maintPatchOf({ kind: 'BUILD', solutionSupply: 70000000, quoteDate: '2025-01-15', purpose: '전자인장 구축 견적', customer: '가나다' }, {});
  assert.deepEqual(patch, { maint_basis: 'MANUAL', maint_date: '2025-01-15', maint_supply: 70000000, maint_contract: '전자인장 구축 견적', customer_name: '가나다' });
});

test('전년도 유지보수 견적서 — 전년도 금액 기준, 기간은 종료 다음 날부터 1년', () => {
  const { patch, applied } = maintPatchOf({ kind: 'MAINT', maintAnnual: 8400000, annualBasis: 'MONTHLY_X12', maintFrom: '2025-03-01', maintTo: '2026-02-28', purpose: '유지보수' }, {});
  assert.equal(patch.maint_basis, 'PREV');
  assert.equal(patch.maint_prev, 8400000);
  assert.equal(patch.maint_from, '2026-03-01');
  assert.equal(patch.maint_to, '2027-02-28');
  assert.equal(patch.maint_supply, undefined); // 유지보수 견적서에서는 공급가를 만들지 않는다
  assert.ok(applied.some(([k, v]) => k === '전년도 유지보수 금액 (연)' && v.includes('월 금액 × 12')));
});

test('이미 넣은 값은 덮지 않는다 — 수신처 · 유지보수 기간', () => {
  const { patch } = maintPatchOf({ kind: 'MAINT', maintAnnual: 1200000, maintTo: '2026-02-28', customer: '다른회사' },
    { customer_name: '기존고객', maint_from: '2026-04-01' });
  assert.equal(patch.customer_name, undefined);
  assert.equal(patch.maint_from, undefined);
  assert.equal(patch.maint_to, undefined);
});

test('읽지 못한 금액은 넣지 않는다 — 기준만 바꾼다', () => {
  const b = maintPatchOf({ kind: 'BUILD', solutionSupply: 0 }, {});
  assert.deepEqual(b.patch, { maint_basis: 'MANUAL' });
  const m = maintPatchOf({ kind: 'MAINT', maintAnnual: 0 }, {});
  assert.deepEqual(m.patch, { maint_basis: 'PREV' });
});

test('고른 솔루션과 견적서의 솔루션이 다르면 알린다', () => {
  const { notes } = maintPatchOf({ kind: 'BUILD', solution: 'SEAL', solutionSupply: 1 }, {}, 'PROCURE');
  assert.ok(notes.some((t) => t.includes('전자인장') && t.includes('전자구매')));
  assert.equal(maintPatchOf({ kind: 'BUILD', solution: 'SEAL' }, {}, 'SEAL').notes.some((t) => t.includes('맞는 파일인지')), false);
});
