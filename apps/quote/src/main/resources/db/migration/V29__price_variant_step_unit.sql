-- 구간 추가 금액의 '단위 수' (2026-11-20, 사용자 양식 경비정산 Public Cloud 가격정책: "사용자 수 300명 초과시 20명 단위로 월 10만원 추가")
--
-- step_unit  끝 없는 마지막 구간에서 step_price 를 더하는 단위 수(20명 · 100건 …). NULL · 1 이면 예전처럼 1단위마다 더한다(V20).
--            금액 = price + step_price × (올림((수 − min_qty + 1) ÷ step_unit) − 1)
--            예) 301명 이상 · price 1,600,000 · step 100,000 · unit 20 → 301~320명 160만 / 321~340명 170만 / 341~360명 180만
-- 그리고 경비관리 퍼블릭 클라우드 서비스 이용료에 '301명 이상' 구간을 넣는다.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.

ALTER TABLE `sq_price_variants`
  ADD COLUMN IF NOT EXISTS `step_unit` int(11) DEFAULT NULL COMMENT '추가 금액을 더하는 단위 수(끝 없는 구간)' AFTER `step_price`;

DELETE v FROM `sq_price_variants` v JOIN `sq_price_items` i ON i.`id` = v.`item_id`
 WHERE i.`code` = 'EXP_SAAS_S01' AND v.`key` = 'USER' AND v.`min_qty` = 301;
INSERT INTO `sq_price_variants` (`item_id`, `key`, `label`, `min_qty`, `max_qty`, `price`, `step_price`, `step_unit`, `sort`)
SELECT `id`, 'USER', '301인 이상', 301, NULL, 1600000, 100000, 20, 2 FROM `sq_price_items` WHERE `code` = 'EXP_SAAS_S01';
