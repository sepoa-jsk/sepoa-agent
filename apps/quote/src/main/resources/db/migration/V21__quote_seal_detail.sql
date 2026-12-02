-- 날인요청 상세설명 (2026-11-20, 사용자 요청: [상세설명] 버튼으로 팝업에서 고쳐 저장 → [결재요청] 때 인장시스템 상세설명으로 보낸다)
--
-- seal_detail  인장시스템 날인요청 DETAILED_EXPLANATION 에 들어갈 HTML (1. 견적 요약 / 2. 원가내역 / 3. 담당자 의견).
--              NULL 이면 결재요청 때 견적 데이터로 새로 만든다.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.
-- 칸 추가만 한다 — 기존 행 · 값은 바뀌지 않는다(되돌리기: ALTER TABLE `sq_quotes` DROP COLUMN `seal_detail`;).

ALTER TABLE `sq_quotes`
  ADD COLUMN IF NOT EXISTS `seal_detail` mediumtext DEFAULT NULL COMMENT '날인요청 상세설명(HTML)';
