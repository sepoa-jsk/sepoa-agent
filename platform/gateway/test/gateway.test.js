'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { matchRoute } = require('../server');

test('/quote 는 견적 Java 앱(3200)으로 간다 — 접두어를 떼지 않는다', () => {
  const r = matchRoute('/quote/api/health');
  assert.strictEqual(r.id, 'quote');
  assert.strictEqual(r.port, 3200);
  assert.strictEqual(r.stripPrefix, false);
});

test('옛 주소 /quote2 는 더 이상 라우팅하지 않는다(2026-12-21 J9 전환)', () => {
  assert.strictEqual(matchRoute('/quote2/api/health'), undefined);
});

test('경로 경계를 지킨다 — /quoteX 는 어느 업무에도 맞지 않는다', () => {
  assert.strictEqual(matchRoute('/quoteX/a'), undefined);
});

test('쿼리스트링이 있어도 맞는다', () => {
  assert.strictEqual(matchRoute('/blog?x=1').id, 'blog');
});

test('enabled:false 업무는 라우팅하지 않는다', () => {
  assert.strictEqual(matchRoute('/work/'), undefined);
});
