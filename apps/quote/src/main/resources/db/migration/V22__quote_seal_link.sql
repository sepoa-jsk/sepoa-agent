-- 날인 신청 화면 주소 (2026-11-20, 사용자 요청: 결재요청으로 받은 인장시스템 신청 화면 주소를 견적에 저장하고,
--   같은 견적에서 [결재요청]을 다시 누르면 새 신청을 만들지 않고 그 화면을 다시 연다)
--
-- seal_link  인장시스템이 돌려준 ACCESS_LINK (예: https://sepoa-seal-sp.sepoa.co.kr/link.sux?ln=…). NULL 이면 아직 보내지 않은 견적.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.
-- 칸 추가만 한다 — 기존 행 · 값은 바뀌지 않는다(되돌리기: ALTER TABLE `sq_quotes` DROP COLUMN `seal_link`;).

ALTER TABLE `sq_quotes`
  ADD COLUMN IF NOT EXISTS `seal_link` varchar(500) DEFAULT NULL COMMENT '인장시스템 날인 신청 화면 주소';
