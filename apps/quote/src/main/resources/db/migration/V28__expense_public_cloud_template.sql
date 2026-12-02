-- 경비관리 퍼블릭 클라우드 템플릿 정리 (2026-11-20, 사용자 양식 · 가격정책 v1.1(V27))
--
-- EXPENSE_SAAS 템플릿 서비스 비용 블록에서 V27 로 끈 기본 모듈 5개를 뺀다 — Poa Expense™ 하나로 합쳤다.
--   빼는 품목: POA General Expense™(M05) · POA Approval™(M06) · POA DocsCV™(M07) · POA Mobile™(M08) · POA Common™(M09)
-- 남는 구성: 서비스 비용 = Poa Expense™ 서비스 이용료(구간) + Poa Expense™ / 도입비용 = 서비스 기본셋업 · ERP 연동 · 커스터마이징
-- 옵션(Poa Budget™ · Poa AI Platform™ · Poa BIA™ · 출장정산 등)은 견적 작성 3단계에서 견적마다 고른다.
-- 이미 저장된 견적은 바뀌지 않는다.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.

DELETE ti FROM `sq_template_items` ti
  JOIN `sq_quote_templates` t ON t.`id` = ti.`template_id`
 WHERE t.`code` = 'EXPENSE_SAAS'
   AND ti.`item_code` IN ('EXP_SAAS_M05', 'EXP_SAAS_M06', 'EXP_SAAS_M07', 'EXP_SAAS_M08', 'EXP_SAAS_M09');
