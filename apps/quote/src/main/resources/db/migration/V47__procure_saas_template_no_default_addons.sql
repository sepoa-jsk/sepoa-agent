-- V47 — 전자구매 퍼블릭 클라우드 템플릿(EPRO_SAAS) — 부가 항목을 기본으로 넣지 않는다(2026-12-20 사용자 요청)
--   견적 구성 질문의 '부가 항목'(독립인프라 · Poa-BiA · 커스터마이징)이 처음부터 체크돼 있던 것을 푼다.
--   필요한 견적에서 체크하면 가격정책 금액으로 행이 들어간다. 내부 연계(PRO_SAAS_IF)와 가격정책 품목은 그대로다.
--   이미 저장된 견적(스냅샷)은 바꾸지 않는다. 다시 돌려도 같은 결과(조건 있는 DELETE)
DELETE ti FROM `sq_template_items` ti JOIN `sq_quote_templates` t ON t.`id` = ti.`template_id`
 WHERE t.`code` = 'EPRO_SAAS' AND ti.`item_code` IN ('PRO_SAAS_INFRA_S2C','PRO_SAAS_BIA','PRO_SAAS_CUSTOM');
