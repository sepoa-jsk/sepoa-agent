-- AI 옵션 구간별 금액 (2026-11-20, 경비정산 Public Cloud 가격정책: "AI(기본 가격정책 구간) 1구간 10만원 / 2~3구간 20만원")
--
-- Poa AI Platform™(EXP_SAAS_M11) 에 TIER 구간을 넣는다 — 견적 작성 3단계에서 고른 요금 구간이 몇 번째인지(1 · 2 · 3)로 금액을 고른다.
--   1구간(사용자 ~200명 · 카드 ~2,000건) → 월 100,000 / 2~3구간 → 월 200,000
--   (사용자 301명 이상 구간도 3번째라 20만. 3구간을 넘는 경우는 정책상 별도 협의)
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.

DELETE v FROM `sq_price_variants` v JOIN `sq_price_items` i ON i.`id` = v.`item_id`
 WHERE i.`code` = 'EXP_SAAS_M11' AND v.`key` = 'TIER';
INSERT INTO `sq_price_variants` (`item_id`, `key`, `label`, `min_qty`, `max_qty`, `price`, `sort`)
SELECT `id`, 'TIER', '1구간', 1, 1, 100000, 0 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_M11';
INSERT INTO `sq_price_variants` (`item_id`, `key`, `label`, `min_qty`, `max_qty`, `price`, `sort`)
SELECT `id`, 'TIER', '2~3구간', 2, NULL, 200000, 1 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_M11';
