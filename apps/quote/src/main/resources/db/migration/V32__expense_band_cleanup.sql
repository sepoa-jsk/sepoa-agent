-- 경비관리 퍼블릭 클라우드 구간 정리 (2026-11-20) — V27 · V29 · V30 적용 후 확인해 보니 구간이 섞여 있었다.
--   서비스 이용료(EXP_SAAS_S01): 예전 구간(1~100 · 101~200 · 201~300 200만 · 501~1000)이 남아 있고 301명 이상이 두 줄.
--   AI(EXP_SAAS_M11) TIER 도 두 줄씩. → 이 품목들의 구간을 모두 지우고 새 정책 구간만 다시 넣는다.
-- 이 파일은 순서대로 한 번에 실행한다(지우기 → 넣기). 다시 실행해도 결과는 같다.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.

DELETE FROM `sq_price_variants` WHERE `item_id` = (SELECT `id` FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_S01');
INSERT INTO `sq_price_variants` (`item_id`, `key`, `label`, `min_qty`, `max_qty`, `price`, `step_price`, `step_unit`, `sort`)
SELECT `id`, 'USER',  '1~200인',        1,    200,  1000000, NULL,   NULL, 0 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_S01'
UNION ALL SELECT `id`, 'USER',  '201~300인',      201,  300,  1500000, NULL,   NULL, 1 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_S01'
UNION ALL SELECT `id`, 'USER',  '301인 이상',     301,  NULL, 1600000, 100000, 20,   2 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_S01'
UNION ALL SELECT `id`, 'COUNT', '1~2,000건',      1,    2000, 1000000, NULL,   NULL, 3 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_S01'
UNION ALL SELECT `id`, 'COUNT', '2,001~3,000건',  2001, 3000, 1500000, NULL,   NULL, 4 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_S01'
UNION ALL SELECT `id`, 'COUNT', '3,001~4,000건',  3001, 4000, 2000000, NULL,   NULL, 5 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_S01';

DELETE FROM `sq_price_variants` WHERE `key` = 'TIER' AND `item_id` = (SELECT `id` FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_M11');
INSERT INTO `sq_price_variants` (`item_id`, `key`, `label`, `min_qty`, `max_qty`, `price`, `sort`)
SELECT `id`, 'TIER', '1구간',   1, 1,    100000, 0 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_M11'
UNION ALL SELECT `id`, 'TIER', '2~3구간', 2, NULL, 200000, 1 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_M11';
