// 견적 작성 3단계 금액 계산(recalcBlocks) 테스트 — 실행: node --test src/test/js
// 화면 없이 계산만 본다. 화면 동작(입력 · 표시)은 quote-tester 에이전트가 브라우저로 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './dom-shim.mjs';

const { recalcBlocks, computeDc } = await load('views/quote/wizard/step3-config.js');

// 솔루션 173,250,000 + 솔루션유지보수(연 15%) 한 줄짜리 구축 견적
const quote = ({ maintProp = 2165625, solProp = 173250000, discount, monthly_discount, round_unit } = {}) => ({
  type: { quote_type: 'BUILD' }, basic: {},
  discount: discount || { mode: 'TARGET', value: null }, monthly_discount: monthly_discount || { mode: 'TARGET', value: null }, round_unit, // 화면 초기값과 같게
  blocks: [
    { block_code: 'SOLUTION', items: [{ item_code: 'EXP_ONP_MOD_X', qty: 1, base_price: solProp, proposed_price: solProp }] },
    { block_code: 'MAINT', recurring: true, items: [{ item_code: 'EXP_ONP_MAINT_SOL', qty: 1, maint_rate: 15, base_price: 2165625, proposed_price: maintProp }] },
  ],
});
const maint = (s) => s.blocks[1].items[0];

test('유지보수: 손대지 않은 제안단가는 계산 값(솔루션 × 15% ÷ 12)을 따른다', () => {
  const s = quote();
  const c = recalcBlocks(s);
  assert.equal(maint(s).proposed_price, 2165625);
  assert.equal(c.monthly, 2165625);
});

test('유지보수: 직접 고친 제안단가가 제안금액 · 월 합계에 반영된다 (2026-12-07)', () => {
  const s = quote({ maintProp: 2100000 });
  const c = recalcBlocks(s);
  assert.equal(maint(s).base_price, 2165625);
  assert.equal(maint(s).proposed_price, 2100000);
  assert.equal(maint(s).amount, 2100000);
  assert.equal(c.monthly, 2100000);
});

test('유지보수: 솔루션 금액이 바뀌면 손대지 않은 행만 따라간다', () => {
  const auto = quote({ solProp: 100000000 });
  recalcBlocks(auto);
  assert.equal(maint(auto).proposed_price, 1250000);

  const manual = quote({ solProp: 100000000, maintProp: 2100000 });
  recalcBlocks(manual);
  assert.equal(maint(manual).base_price, 1250000);
  assert.equal(maint(manual).proposed_price, 2100000);
});

test('유지보수: 제안단가를 비우면 다시 계산 값으로 채운다', () => {
  const s = quote({ maintProp: null });
  recalcBlocks(s);
  assert.equal(maint(s).proposed_price, 2165625);
});

test('특별할인 → 절사 → 견적금액 · 부가세 순서 (일시불)', () => {
  const c = recalcBlocks(quote({ solProp: 318250000, discount: { mode: 'AMOUNT', value: 3000000 } }));
  assert.equal(c.onetime, 318250000);
  assert.equal(c.dcAmt, 3000000);
  assert.equal(c.final, 315200000); // 315,250,000 → 십만원 미만 절사
  assert.equal(c.trunc, 50000);
  assert.equal(c.vat, 31520000);
});

test('특별할인 방식: 최종금액 지정 · 할인액 · 할인율 · 빈값', () => {
  assert.equal(computeDc({ mode: 'TARGET', value: 300000000 }, 318250000), 18250000);
  assert.equal(computeDc({ mode: 'AMOUNT', value: 1000000 }, 318250000), 1000000);
  assert.equal(computeDc({ mode: 'RATE', value: 10 }, 318250000), 31825000);
  assert.equal(computeDc({ mode: 'RATE', value: '' }, 318250000), 0);
  assert.equal(computeDc(null, 318250000), 0);
});

test('절사 단위: 만원 / 절사 없음', () => {
  assert.equal(recalcBlocks(quote({ solProp: 318256789, round_unit: 10000 })).final, 318250000);
  assert.equal(recalcBlocks(quote({ solProp: 318256789, round_unit: 0 })).final, 318256789);
});

test('월 사용료는 절사하지 않는다', () => {
  const c = recalcBlocks(quote({ maintProp: 2100001 }));
  assert.equal(c.monthlyFinal, 2100001);
});

test('할인 상태가 아예 없어도 전액 할인되지 않는다', () => {
  const s = quote({ solProp: 318250000 });
  delete s.discount;
  assert.equal(recalcBlocks(s).final, 318200000);
});

// 전자인장 퍼블릭 클라우드 계열사 추가(2026-12-14) — 서비스 이용료(구간형) 합계 × 25% × 회사 수(12/14 개정)
const saas = (addRow) => ({
  type: { quote_type: 'BUILD', deployment: 'SAAS' }, basic: {},
  discount: { mode: 'TARGET', value: null }, monthly_discount: { mode: 'TARGET', value: null },
  blocks: [
    { block_code: 'SETUP', items: [{ item_code: 'ESEAL_SAAS_SETUP', qty: 1, base_price: 3000000, proposed_price: 3000000 }] },
    { block_code: 'SERVICE', recurring: true, items: [
      { item_code: 'ESEAL_SAAS_S01', band: 'COUNT', band_qty: 150, qty: 1, base_price: 500000, proposed_price: 500000 },
      { item_code: 'ESEAL_SAAS_BIA', qty: 1, base_price: 200000, proposed_price: 200000 },
      addRow,
    ] },
  ],
});

test('SaaS 계열사 추가: 품목에서 고르면 서비스 이용료 × 25% × 회사 수 (부가 품목은 기준에서 뺀다)', () => {
  const s = saas({ item_code: 'ESEAL_SAAS_ADD_CO', qty: 2, unit: '%', base_price: 25, proposed_price: 25 });
  recalcBlocks(s);
  const r = s.blocks[1].items[2];
  assert.equal(r.base_price, 125000);
  assert.equal(r.proposed_price, 125000);
  assert.equal(r.unit, '개사');
  assert.equal(r.amount, 250000);
});

test('SaaS 계열사 추가: 가격정책 기본정보에서 고른 행(코드 없이 이름만)은 기본 50%(2026-12-17 가격정책)', () => {
  const s = saas({ name: '계열사 추가', qty: 1, base_price: null, proposed_price: 0 });
  recalcBlocks(s);
  assert.equal(s.blocks[1].items[2].proposed_price, 250000);
});

test('SaaS 계열사 추가: 세부 내용에 요율이 있으면 그 요율', () => {
  const s = saas({ name: '계열사 추가', spec: '월 사용료의 25%', qty: 1, base_price: null, proposed_price: 0 });
  recalcBlocks(s);
  assert.equal(s.blocks[1].items[2].proposed_price, 125000);
});
