// SaaS 구간 금액(bandPrice) 테스트 — 전자구매 S2P = S2C 구간 금액 + P2P 발주 건수 구간 금액(2026-12-17)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './dom-shim.mjs';

const { bandPrice, hasOrderAdd, bandLine, BAND_LINE_RE } = await load('views/quote/wizard/step3-config.js');

const v = (key, min_qty, max_qty, price) => ({ key, min_qty, max_qty, price, label: `${min_qty}~${max_qty}` });
const S2P = [v('', 1, 5, 1000000), v('', 6, 10, 1500000), v('COUNT', 1, 10, 300000), v('COUNT', 11, 30, 500000),
  v('ORDER', 1, 300, 500000), v('ORDER', 301, 500, 700000)];
const P2P = [v('ORDER', 1, 300, 500000), v('ORDER', 301, 500, 700000)];

test('S2P: 인원 구간 금액 + 발주 건수 구간 금액', () => {
  assert.equal(hasOrderAdd(S2P), true);
  assert.equal(bandPrice(S2P, { band: 'USER', band_qty: 7, band_order: 400 }).price, 1500000 + 700000);
  assert.equal(bandPrice(S2P, { band: 'COUNT', band_qty: 20, band_order: 100 }).price, 500000 + 500000);
});
test('S2P: 발주 건수가 비었거나 구간 밖이면 금액 없음', () => {
  assert.equal(bandPrice(S2P, { band: 'USER', band_qty: 7 }), null);
  assert.equal(bandPrice(S2P, { band: 'USER', band_qty: 7, band_order: 9000 }), null);
});
test('P2P: 발주 건수만으로 구간 금액, 더하지 않는다', () => {
  assert.equal(hasOrderAdd(P2P), false);
  assert.equal(bandPrice(P2P, { band: 'ORDER', band_qty: 350 }).price, 700000);
});
test('구간 줄: S2P 는 발주 건수까지 적고, 저장된 줄은 떼어 낼 수 있다', () => {
  const line = bandLine({ band: 'USER', band_qty: 7, band_order: 400 });
  assert.equal(line, '(인원 7명 · 발주 400건 기준)');
  assert.equal(('세부기능\n' + line).replace(BAND_LINE_RE, ''), '세부기능');
  assert.equal(bandLine({ band: 'ORDER', band_qty: 350 }), '(발주 건수 350건 기준)');
});
