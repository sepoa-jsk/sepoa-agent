-- 복수안 견적 묶음 (2026-12-22, 사용자 요청: "견적서는 따로 만들고 합해서 인장시스템으로 보내는 기능과 하나의 미리보기, 다운로드")
--
-- 고객사가 견적을 2 ~ 3종류(온프레미스 일시불 · 퍼블릭 클라우드 등)로 요청하면 안마다 견적을 따로 만들고 묶는다.
-- bundle_id  묶음 번호 — 1안 견적(sq_quotes.id). 묶이지 않은 견적은 NULL. 같은 묶음의 안은 모두 같은 값이다.
-- bundle_no  안 번호(1안 = 1). 합본 PDF · 결재 상세설명의 순서.
-- 견적 금액 · 구성은 건드리지 않는다. 기존 견적은 모두 NULL(묶음 없음)로 남는다.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.

ALTER TABLE `sq_quotes`
  ADD COLUMN IF NOT EXISTS `bundle_id` int(10) unsigned DEFAULT NULL COMMENT '복수안 묶음 — 1안 견적 id(묶이지 않으면 NULL)',
  ADD COLUMN IF NOT EXISTS `bundle_no` int(11) DEFAULT NULL COMMENT '안 번호(1안 = 1)',
  ADD KEY IF NOT EXISTS `idx_quote_bundle` (`bundle_id`);
