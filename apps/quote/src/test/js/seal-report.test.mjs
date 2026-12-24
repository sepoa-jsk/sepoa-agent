// 결재 상신용 보고내역 — 복수안을 의견 하나로 쓰는 규칙(2026-12-24)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './dom-shim.mjs';

const { bundleReport, createPlan, docName } = await load('views/quote/seal-report.js');
const text = (html) => html.replace(/<\/t[dh]>/g, ' | ').replace(/<\/(div|p|tr)>/g, '\n').replace(/<[^>]+>/g, '');

const onprem = { id: 1, quote_no: 'QT1', customer_name: '가나다', quote_type: 'BUILD', deployment: 'ONPREM_LUMP', solution: 'PROCURE',
  onetime_total: 100000000, monthly_total: 0, memo: '[견적용도] 전자구매 구축',
  blocks: [{ block_code: 'SOLUTION', subtotal: 60000000 }, { block_code: 'LABOR', subtotal: 40000000, labor: [{ mm: 4 }] }] };
const cloud = { id: 2, quote_no: 'QT2', customer_name: '가나다', quote_type: 'BUILD', deployment: 'SAAS', solution: 'PROCURE',
  onetime_total: 20000000, monthly_total: 3000000, memo: '[견적용도] 전자구매 구축',
  blocks: [{ block_code: 'SETUP', subtotal: 20000000, items: [{ unit: 'M/M', qty: 2 }] }] };
const plansOf = () => {
  const ps = [createPlan(onprem), createPlan(cloud)];
  ps[0].cost.lines = [{ kind: 'IN', rate: 8000000, mm: 3 }];
  ps[1].cost.lines = [{ kind: 'IN', rate: 8000000, mm: 1.5 }];
  return ps;
};

test('복수안 — 제목 · 구획이 한 벌이고 금액은 안별로 나란히, 합산하지 않는다', () => {
  const t = text(bundleReport(plansOf()));
  assert.equal(t.split('[견적서 상신 결재상세내역 보고]').length, 2);
  assert.equal(t.split('1. 기본 정보').length, 2);
  assert.match(t, /구분 \| 1안 온프레미스 일시불 \| 2안 퍼블릭 클라우드/);
  assert.match(t, /초기 견적금액 \| 10,000만 원 \| 2,000만 원/);
  assert.match(t, /월 사용료 \| - \| 월 300만 원/);
  assert.match(t, /예상 이익 \| 1,600만 원 \| 800만 원/);
  assert.match(t, /이익률 \(인건비 대비\) \| 40\.0% \| 40\.0%/);
  assert.match(t, /견적번호: 1안 QT1 \/ 2안 QT2/);
  assert.match(t, /5\. 검토 및 산출 근거/); // 사유가 없으면 사유 구획도 없다
  assert.doesNotMatch(t, /12,000만/);
});

test('복수안 — 공수가 견적과 같은 안만 사유를 적고, 비면 자가점검이 막는다', () => {
  const ps = plansOf();
  ps[1].cost.lines[0].mm = 2;
  assert.ok(ps[1].checks().some((c) => !c.ok && c.level === 'BLOCK'));
  ps[1].cost.reason = '연계 범위 확정';
  assert.ok(ps[1].checks().every((c) => c.ok));
  const t = text(bundleReport(ps));
  assert.match(t, /5\. 공수 관련 사유\n- 2안 \(견적공수와 동일\): 연계 범위 확정\n/);
  assert.match(t, /6\. 검토 및 산출 근거/);
});

test('날인서류 이름 — 구축형태 · 고객사 · 솔루션이 보인다', () => {
  assert.equal(docName(onprem), '온프레미스 일시불 견적서_가나다 전자구매_QT1.pdf');
  assert.equal(docName({ quote_no: 'QT3' }), '견적서__QT3.pdf');
});

test('견적 한 건 — 예전 양식 그대로', () => {
  const p = plansOf()[0];
  const t = text(p.detailTemplate());
  assert.match(t, /- 총 견적금액: 10,000만 원\n- 솔루션 비용: 6,000만 원\n- 인건비 비용: 4,000만 원/);
  assert.match(t, /- 내부 인력: 3\.00 M\/M \(1 M\/M 단가 800만 원 → 원가 2,400만 원\)\n- 외주 인력: 0\.00/);
});
