-- 날인 신청 번호 (2026-11-20, 인장시스템 연계 명세 ver1.3: 날인요청 응답에 DOC_NUMBER(생성된 날인 요청 번호)가 온다)
--
-- seal_no  인장시스템이 돌려준 날인 신청 번호(DOC_NUMBER). 상세조회(doDetail) · 파일 다운로드(doDownload)의 smNumber 로 쓴다.
--          NULL 이면 아직 보내지 않았거나 ver1.3 전에 보낸 견적.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.
-- 칸 추가만 한다 — 기존 행 · 값은 바뀌지 않는다(되돌리기: ALTER TABLE `sq_quotes` DROP COLUMN `seal_no`;).

ALTER TABLE `sq_quotes`
  ADD COLUMN IF NOT EXISTS `seal_no` varchar(40) DEFAULT NULL COMMENT '인장시스템 날인 신청 번호(DOC_NUMBER)';
