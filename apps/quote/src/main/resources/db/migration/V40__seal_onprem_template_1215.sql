-- 전자인장 온프레미스 가격정책 시트(12/14, 2026-12-15 재확인) · 온프레미스 템플릿 다시 작성(2026-12-15 사용자 요청)
--
-- 시트가 V39 뒤에 다시 바뀌었다:
-- 1) 제품명이 둘 — Poa Seal™ 8,000만 · Poa Contract™ 2,000만(옵션 → 제품). 옵션은 Poa Legal™ 3,000만 · Poa Notice™ 2,000만
-- 2) 기본탑재는 '결재, 관리자기능' 한 줄(제품 가격에 포함, 모든 제품에 기본 — Poa-Common · Poa-Base · Poa-Framework 기반)
--    → 따로 두던 0원 행 4개(Poa DocsCV™ · Poa Common™ · Poa Approval™ · Web Grid & Chart)는 사용 안 함, 제품 설명에 기본탑재를 적는다
--    (0원 행은 '제안단가를 입력하세요' 검사에 걸려 저장을 막았다)
-- 3) 가격 · 적용율 · 기타 이용료 · 인건비는 V39 그대로
--
-- 템플릿(전자인장 온프레미스 일시불 · 분납)의 솔루션 블록을 다시 짠다:
--   Poa Seal™ 1식만 기본으로 넣는다. Poa Contract™ · 옵션(Legal · Notice) · AI Platform · 회사추가 · 이중화는 견적에서 품목 추가로 고른다
--   (수량 0 행은 견적서에 0원 줄로 찍히므로 템플릿에 넣지 않는다). 공동인증 툴킷은 시트에 없어 템플릿에서 뺀다(품목은 남겨 고를 수 있다)
-- 개발인건비(LABOR) · 분납 서비스(SERVICE) 블록과 유지보수 템플릿은 그대로. 저장된 견적은 바꾸지 않는다.
--
-- 이 파일은 한 번에 끝까지 실행한다. 다시 실행해도 결과는 같다. 개발 DB(test_01)에는 수동 적용한다.

-- 1) 제품
UPDATE `sq_price_items` SET `spec` = '인감사용(신청)관리, 인감날인관리 / 기본탑재: 결재, 관리자기능'
 , `note` = '제품. 기본탑재(결재 · 관리자기능, Poa-Common · Poa-Base · Poa-Framework 기반)는 제품 가격에 포함. 공공은 조달청 등록금액 4,950만(부가세 포함)'
 WHERE `code` = 'POA_ECONTRACT';
UPDATE `sq_price_items` SET `category` = '솔루션', `spec` = '전자계약관리, 서명관리, 임직원 계약 / 기본탑재: 결재, 관리자기능',
  `note` = '제품. 기본탑재(결재 · 관리자기능)는 제품 가격에 포함', `sort` = 2
 WHERE `code` = 'ESEAL_ONP_CONTRACT';

-- 2) 기본탑재 0원 행 사용 안 함(지우지 않는다 — 예전 견적이 품목 코드를 가리킨다)
UPDATE `sq_price_items` SET `active` = 0
 WHERE `code` IN ('POA_DOCSCV_ES','POA_COMMON_ES','POA_APPROVAL_ES','WEB_GRID_ES') AND `solution` = 'SEAL';

-- 3) 템플릿 솔루션 블록 다시 작성
DELETE ti FROM `sq_template_items` ti JOIN `sq_quote_templates` t ON t.`id` = ti.`template_id`
 WHERE t.`code` IN ('ESEAL_ONPREM_LUMP','ESEAL_ONPREM_INSTALL') AND ti.`block_code` = 'SOLUTION';
INSERT INTO `sq_template_items` (`template_id`,`block_code`,`item_code`,`qty_default`,`sort`)
SELECT t.`id`, 'SOLUTION', 'POA_ECONTRACT', 1, 1 FROM `sq_quote_templates` t WHERE t.`code` IN ('ESEAL_ONPREM_LUMP','ESEAL_ONPREM_INSTALL');
