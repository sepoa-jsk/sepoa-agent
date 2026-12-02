-- 날인 결재상태 (2026-11-20, 사용자 요청: 견적현황에 인장시스템 결재상태를 보인다)
--
-- seal_status  인장시스템 날인요청 상세조회(doDetail, 명세 ver1.3)의 SM_STATUS 를 마지막으로 읽은 값.
--              T 임시저장 · I 결재요청 · R 결재반려 · CW 전자날인 대기 · CP 전자날인 처리중 · CF 전자날인 실패
--              SCF 계약 생성 실패 · C 완료 · DW 검수요청 · DR 검수반려 · DC 검수완료. NULL 이면 아직 읽지 않음.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.
-- 칸 추가만 한다 — 기존 행 · 값은 바뀌지 않는다(되돌리기: ALTER TABLE `sq_quotes` DROP COLUMN `seal_status`;).

ALTER TABLE `sq_quotes`
  ADD COLUMN IF NOT EXISTS `seal_status` varchar(10) DEFAULT NULL COMMENT '인장시스템 결재상태(SM_STATUS)';
