-- 경비관리 온프레미스 가격정책 (2026-12-02, 구글시트 '경비정산 온프레미스 가격정책(11/26)' · 샘플 견적서 일진그룹 · 알피니언메디칼)
--
-- 1) 솔루션 품목 — 모듈 11개를 제품 3개 + 옵션 · AI 로 바꾼다. 옛 품목은 지우지 않고 끈다(active = 0, 저장된 견적은 영향 없음)
--      Poa BizCard™ 4,000만 · Poa Expense™ 8,000만 · Poa Travel™ 4,000만 · Poa Budget™(예산관리, 옵션) 2,000만 · Poa AI Platform™ 2,000만
--      결재 · 모바일 · 관리자 기능은 제품 가격에 포함(세부기능 설명에만)
--    요율 품목(단위 '%', 기준단가 = 요율) — 견적 화면이 솔루션 제품 행 합계 × 요율로 금액을 채운다
--      회사추가(동일 시스템) 25% · 회사추가(별도 시스템) 50% (수량 = 회사 수) · 이중화·품질서버 25%
-- 2) 데이터서비스 — 5종 각각 월 20만(고정). 회사 수 구간은 쓰지 않는다
--      법인카드(Poa Card™) · 통합매입(Poa Tax™) · MAP&유류단가(Poa MAP™ & Poa OPI™, 새로) · 과세유형 체크(Poa TTS™) · 환율정보(Poa TTS™, 새로)
--      끔: MAP · OPI(따로 있던 것) · DocsCV · OCR · OMD · IVA
-- 3) 운영 유지보수 M/D 60만 → 70만
-- 4) 템플릿 EXPENSE_ONPREM — 솔루션: Expense · Travel · AI Platform / 데이터서비스: MAP&유류단가
-- 5) 기업구분(경비관리 온프레미스) — 대기업 · 중견기업 · 중소기업 · 공공기관 · 금융 · 전략
-- 6) 기준단가 적용율(sq_nego_rates)에 솔루션 칸을 더한다. 비어 있으면 전 솔루션 공통(전자구매 등 지금 값 그대로)
--      경비관리(상주 구분 없음 'ALL'): 솔루션 90/70/50/50% · 인건비 65/60/50/50% · AI Platform 75%(1,500만)/50%(1,000만)
--
-- 이 파일은 한 번에 끝까지 실행한다(DBeaver: Alt+X). 다시 실행해도 결과는 같다.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.

-- 1) 솔루션 품목
UPDATE `sq_price_items` SET `active` = 0
 WHERE `solution` = 'EXPENSE' AND `deployment` = 'ONPREM_LUMP'
   AND `code` IN ('POA_CARD','POA_INVOICE','POA_BIZTRAVEL','POA_ERPJOURNAL','POA_GENEXP','POA_APPROVAL','POA_DOCSCV','POA_MOBILE','POA_COMMON','POA_BUDGET','POA_IVA');

INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`) VALUES
 ('EXPENSE','ONPREM_LUMP','SOLUTION','제품','EXP_ONP_BIZCARD','Poa BizCard™','법인카드·기타 경비전표 작성 및 정산, 증빙관리, 공통기능(결재·모바일·관리자)','FIXED',40000000,'식',1,0,0,'List Price',1,1),
 ('EXPENSE','ONPREM_LUMP','SOLUTION','제품','EXP_ONP_EXPENSE','Poa Expense™','법인카드·개인카드·현금 경비정산, 매입세금계산서 정산, ERP 전표 조회·증빙첨부·결재상신, 증빙관리(OCR·PDF 변환), 공통기능(결재·모바일·관리자)','FIXED',80000000,'식',1,0,0,'List Price',1,2),
 ('EXPENSE','ONPREM_LUMP','SOLUTION','제품','EXP_ONP_TRAVEL','Poa Travel™','국내/해외 출장 신청 및 출장비 정산, 출장 규정(일비·숙박비) 적용, 출장 경비 증빙 연계','FIXED',40000000,'식',1,0,0,'List Price',1,3),
 ('EXPENSE','ONPREM_LUMP','SOLUTION','옵션','EXP_ONP_BUDGET','Poa Budget™','예산관리(예산신청·예산이월·예산통제)','FIXED',20000000,'식',1,0,0,'List Price',1,4),
 ('EXPENSE','ONPREM_LUMP','SOLUTION','AI 기능','EXP_ONP_AI','Poa AI Platform™','AI 기능 개발·운영 플랫폼(AI Gateway·LLM 연계, Agent/Workflow, RAG/Knowledge, Prompt·모델 관리, 모니터링·거버넌스)\n증빙 판독·계정 추천·챗봇 등 AI 기능 제공','FIXED',20000000,'식',1,0,0,'대기업·공공·금융·중견 1,500만 / 중소·전략 1,000만(일반 할인율 미적용)',1,5),
 ('EXPENSE','ONPREM_LUMP','SOLUTION','회사 추가','EXP_ONP_ADD_SAME','회사추가(동일 시스템)','계열사·분사·해외법인 License 추가(회사당 솔루션 공급가의 25%)','FIXED',25,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율 × 회사 수',1,6),
 ('EXPENSE','ONPREM_LUMP','SOLUTION','회사 추가','EXP_ONP_ADD_SEP','회사추가(별도 시스템)','계열사·분사·해외법인 License 추가(회사당 솔루션 공급가의 50%)','FIXED',50,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율 × 회사 수',1,7),
 ('EXPENSE','ONPREM_LUMP','SOLUTION','서버 구성','EXP_ONP_HA','이중화·품질서버','서버 이중화·품질서버 구성(솔루션 공급가의 25%)','FIXED',25,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율',1,8)
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `base_price` = VALUES(`base_price`), `unit` = VALUES(`unit`), `note` = VALUES(`note`), `active` = 1, `sort` = VALUES(`sort`);

-- 2) 데이터서비스
UPDATE `sq_price_items` SET `active` = 0
 WHERE `solution` = 'EXPENSE' AND `deployment` = 'ONPREM_LUMP'
   AND `code` IN ('SVC_MAP','SVC_OPI','SVC_DOCSCV','SVC_OCR','SVC_OMD','SVC_IVA');

DELETE v FROM `sq_price_variants` v JOIN `sq_price_items` i ON i.`id` = v.`item_id`
 WHERE i.`solution` = 'EXPENSE' AND i.`deployment` = 'ONPREM_LUMP' AND i.`code` IN ('SVC_CARD','SVC_TAX','SVC_TTS');

UPDATE `sq_price_items` SET `name` = '법인카드 데이터(Poa Card™)', `spec` = '법인카드 데이터 서비스',
  `pricing_type` = 'FIXED', `base_price` = 200000, `unit` = '식', `note` = '월 20만', `sort` = 21, `active` = 1
 WHERE `solution` = 'EXPENSE' AND `deployment` = 'ONPREM_LUMP' AND `code` = 'SVC_CARD';
UPDATE `sq_price_items` SET `name` = '통합매입 서비스(Poa Tax™)', `spec` = '전자세금계산서 데이터 국세청 수신서비스',
  `pricing_type` = 'FIXED', `base_price` = 200000, `unit` = '식', `note` = '월 20만', `sort` = 22, `active` = 1
 WHERE `solution` = 'EXPENSE' AND `deployment` = 'ONPREM_LUMP' AND `code` = 'SVC_TAX';
UPDATE `sq_price_items` SET `name` = '과세유형 체크(Poa TTS™)', `spec` = '과세유형(휴폐업) 체크서비스',
  `pricing_type` = 'FIXED', `base_price` = 200000, `unit` = '식', `note` = '월 20만', `sort` = 24, `active` = 1
 WHERE `solution` = 'EXPENSE' AND `deployment` = 'ONPREM_LUMP' AND `code` = 'SVC_TTS';

INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`) VALUES
 ('EXPENSE','ONPREM_LUMP','DATASVC','데이터서비스','EXP_ONP_SVC_MAPOPI','MAP연동(Poa MAP™)&유류단가 연동(Poa OPI™)','MAP연동 이동거리 자동계산 및 오피넷 유류단가 연동(유종별/지역별 단가 자동계산)','FIXED',200000,'식',1,0,1,'월 20만',1,23),
 ('EXPENSE','ONPREM_LUMP','DATASVC','데이터서비스','EXP_ONP_SVC_FX','환율정보(Poa TTS™)','환율정보 서비스','FIXED',200000,'식',1,0,1,'월 20만',1,25)
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `base_price` = VALUES(`base_price`), `unit` = VALUES(`unit`), `recurring` = 1, `note` = VALUES(`note`), `active` = 1, `sort` = VALUES(`sort`);

-- 3) 운영 유지보수
UPDATE `sq_price_items` SET `base_price` = 700000, `note` = '월 = 공수(M/M) × 20.5일 × M/D 70만'
 WHERE `solution` = 'EXPENSE' AND `deployment` = 'ONPREM_LUMP' AND `code` = 'EXP_ONP_MAINT_OPS';

-- 4) 템플릿
DELETE ti FROM `sq_template_items` ti JOIN `sq_quote_templates` t ON t.`id` = ti.`template_id`
 WHERE t.`code` = 'EXPENSE_ONPREM' AND ti.`block_code` IN ('SOLUTION','DATASVC');
INSERT INTO `sq_template_items` (`template_id`,`block_code`,`item_code`,`qty_default`,`sort`)
SELECT `id`, 'SOLUTION', 'EXP_ONP_EXPENSE', 1, 0 FROM `sq_quote_templates` WHERE `code` = 'EXPENSE_ONPREM'
UNION ALL SELECT `id`, 'SOLUTION', 'EXP_ONP_TRAVEL', 1, 1 FROM `sq_quote_templates` WHERE `code` = 'EXPENSE_ONPREM'
UNION ALL SELECT `id`, 'SOLUTION', 'EXP_ONP_AI', 1, 2 FROM `sq_quote_templates` WHERE `code` = 'EXPENSE_ONPREM'
UNION ALL SELECT `id`, 'DATASVC', 'EXP_ONP_SVC_MAPOPI', 1, 10 FROM `sq_quote_templates` WHERE `code` = 'EXPENSE_ONPREM';

-- 5) 기업구분
UPDATE `sq_company_classes` SET `active` = 0 WHERE `solution` = 'EXPENSE' AND `deployment` = 'ONPREM';
INSERT INTO `sq_company_classes` (`solution`,`deployment`,`key`,`label`,`sort`,`active`) VALUES
 ('EXPENSE','ONPREM','ENT','대기업',1,1),
 ('EXPENSE','ONPREM','MID','중견기업',2,1),
 ('EXPENSE','ONPREM','SMALL','중소기업',3,1),
 ('EXPENSE','ONPREM','PUBLIC','공공기관',4,1),
 ('EXPENSE','ONPREM','FINANCE','금융',5,1),
 ('EXPENSE','ONPREM','STRAT','전략',6,1)
ON DUPLICATE KEY UPDATE `label` = VALUES(`label`), `sort` = VALUES(`sort`), `active` = 1;

-- 6) 기준단가 적용율 — 솔루션 칸
ALTER TABLE `sq_nego_rates` ADD COLUMN IF NOT EXISTS `solution` varchar(20) DEFAULT NULL COMMENT '비어 있으면 전 솔루션 공통' AFTER `id`;
ALTER TABLE `sq_nego_rates` DROP INDEX IF EXISTS `uq`;
ALTER TABLE `sq_nego_rates` ADD UNIQUE KEY IF NOT EXISTS `uq_sol` (`solution`,`target`,`company_key`,`onsite_key`);

DELETE FROM `sq_nego_rates` WHERE `solution` = 'EXPENSE';
INSERT INTO `sq_nego_rates` (`solution`,`target`,`company_key`,`onsite_key`,`rate`,`sort`) VALUES
 ('EXPENSE','MODULE','ENT','ALL',0.900,1), ('EXPENSE','MODULE','MID','ALL',0.700,2), ('EXPENSE','MODULE','SMALL','ALL',0.500,3),
 ('EXPENSE','MODULE','PUBLIC','ALL',0.900,4), ('EXPENSE','MODULE','FINANCE','ALL',0.900,5), ('EXPENSE','MODULE','STRAT','ALL',0.500,6),
 ('EXPENSE','LABOR','ENT','ALL',0.650,1), ('EXPENSE','LABOR','MID','ALL',0.600,2), ('EXPENSE','LABOR','SMALL','ALL',0.500,3),
 ('EXPENSE','LABOR','PUBLIC','ALL',0.650,4), ('EXPENSE','LABOR','FINANCE','ALL',0.650,5), ('EXPENSE','LABOR','STRAT','ALL',0.500,6),
 ('EXPENSE','AI','ENT','ALL',0.750,1), ('EXPENSE','AI','MID','ALL',0.750,2), ('EXPENSE','AI','SMALL','ALL',0.500,3),
 ('EXPENSE','AI','PUBLIC','ALL',0.750,4), ('EXPENSE','AI','FINANCE','ALL',0.750,5), ('EXPENSE','AI','STRAT','ALL',0.500,6);
