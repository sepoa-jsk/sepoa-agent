-- 전자인장 가격정책 (2026-12-14 사용자 승인, 구글시트 '전자인장 온프레미스 가격정책' · '전자인장 Public Cloud 가격정책' 12/03)
--
-- [온프레미스]
-- 1) 솔루션: Poa Seal™ 10,000만(금액 그대로, 설명만) · 기본탑재(DocsCV · Common · Approval · Web Grid) 0원 그대로(DocsCV 설명만)
--    옵션 Poa Contract™ · Poa Notice™ — 제품 가격에 포함(0원) 새로. 공동인증 툴킷은 시트에 없지만 그대로 둔다
--    Poa-AI Platform 2,000만 새로 — 기업구분별 고정가(AI 적용율): 대기업 · 공공 · 금융 · 중견 1,500만(75%) / 중소 · 전략 1,000만(50%)
-- 2) 이중화·품질서버 25% → 50%. 회사추가 25% · 50% 그대로
-- 3) 운영 유지보수 M/D 60만 → 70만. 솔루션 유지보수 연 15% 그대로
-- 4) 데이터서비스 5종 새로 — 각각 월 20만(법인카드 · 통합매입 · MAP&유류단가 · 과세유형 · 환율)
-- 5) 기업구분(전자인장 온프레미스) — 대기업 · 중견기업 · 중소기업 · 공공기관 · 금융 · 전략
-- 6) 기준단가 적용율(전자인장 전용, 상주 구분 없음 'ALL')
--      솔루션: 대기업 · 공공 · 금융 60% / 중견 40% / 중소 40% / 전략 50%
--      인건비: 대기업 · 공공 · 금융 65% / 중견 60% / 중소 · 전략 50%
--      AI Platform: 75% / 75% / 50% / 50%
--
-- [퍼블릭 클라우드(SAAS)]
-- 7) 서비스 이용료(SEAL · SEAL2CONTRACT · CONTRACT, 날인건수 = 인장날인 + 계약) 구간을 4개로:
--      1~100건 30만 / 101~200건 50만 / 201~400건 70만 / 401~800건 100만. 800건 초과는 별도 협의
-- 8) 초기 설치비 200만 → 300만
-- 9) 스토리지 새로 — 기본 100GB 제공, 초과 100GB당 월 5만(수량 = 초과 100GB 단위)
-- 10) 계열사 추가 새로 — 월 사용료(서비스 이용료)의 20%(견적 화면이 계산, 수량 = 회사 수) · 계열사 연동 및 개발비 1M/M 1,200만
-- 11) ERP · GW · HR 연동 합계 1,200만(1,739만 → 1,200만) · 커스터마이징 1M/M 1,200만(700만 → 1,200만, 10% 네고 가능)
--
-- 이 파일은 한 번에 끝까지 실행한다. 다시 실행해도 결과는 같다.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다(Flyway 는 dev/기본 프로파일에서 꺼져 있다). 저장된 견적 금액은 바꾸지 않는다.

-- 1) 솔루션 품목
UPDATE `sq_price_items` SET `spec` = '인감사용(신청)관리, 인감날인관리', `note` = 'Poa Seal로 통합관리(기본탑재: DocsCV · Common · Approval · Web Grid)'
 WHERE `code` = 'POA_ECONTRACT';
UPDATE `sq_price_items` SET `spec` = 'pdf 문서변환, 뷰어' WHERE `code` = 'POA_DOCSCV_ES';

INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`) VALUES
 ('SEAL','ONPREM_LUMP','SOLUTION','옵션','ESEAL_ONP_CONTRACT','Poa Contract™','전자계약관리, 서명관리, 임직원 계약','FIXED',0,'식',1,0,0,'제품 가격에 포함',1,6),
 ('SEAL','ONPREM_LUMP','SOLUTION','옵션','ESEAL_ONP_NOTICE','Poa Notice™','공문접수, 공문작성, 공문발송','FIXED',0,'식',1,0,0,'제품 가격에 포함(항목 이름 확인 중)',1,7),
 ('SEAL','ONPREM_LUMP','SOLUTION','AI 기능','ESEAL_ONP_AI','Poa AI Platform™','AI 기능 개발·운영 플랫폼(AI Gateway·LLM 연계, Agent/Workflow, RAG/Knowledge, Prompt·모델 관리, 모니터링·거버넌스)','FIXED',20000000,'식',1,0,0,'대기업·공공·금융·중견 1,500만 / 중소·전략 1,000만(일반 할인율 미적용). AI 토큰·API 이용료(외부 LLM)는 별도 협의',1,10)
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `base_price` = VALUES(`base_price`), `unit` = VALUES(`unit`), `note` = VALUES(`note`), `active` = 1, `sort` = VALUES(`sort`);

-- 2) 이중화·품질서버 50%
UPDATE `sq_price_items` SET `base_price` = 50, `spec` = '서버 이중화·품질서버 구성(솔루션 공급가의 50%)'
 WHERE `code` = 'ESEAL_ONP_HA';

-- 3) 운영 유지보수 M/D 70만
UPDATE `sq_price_items` SET `base_price` = 700000, `note` = '월 = 공수(M/M) × 20일 × M/D 70만'
 WHERE `code` = 'ESEAL_ONP_MAINT_OPS';

-- 4) 데이터서비스
INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`) VALUES
 ('SEAL','ONPREM_LUMP','DATASVC','데이터서비스','ESEAL_ONP_SVC_CARD','법인카드 데이터(Poa Card™)','법인카드 데이터 서비스','FIXED',200000,'식',1,0,1,'월 20만',1,21),
 ('SEAL','ONPREM_LUMP','DATASVC','데이터서비스','ESEAL_ONP_SVC_TAX','통합매입 서비스(Poa Tax™)','전자세금계산서 데이터 국세청 수신서비스','FIXED',200000,'식',1,0,1,'월 20만',1,22),
 ('SEAL','ONPREM_LUMP','DATASVC','데이터서비스','ESEAL_ONP_SVC_MAPOPI','MAP연동(Poa MAP™)&유류단가 연동(Poa OPI™)','MAP연동 이동거리 자동계산 및 오피넷 유류단가 연동(유종별/지역별 단가 자동계산)','FIXED',200000,'식',1,0,1,'월 20만',1,23),
 ('SEAL','ONPREM_LUMP','DATASVC','데이터서비스','ESEAL_ONP_SVC_TTS','과세유형 체크(Poa TTS™)','과세유형(휴폐업) 체크서비스','FIXED',200000,'식',1,0,1,'월 20만',1,24),
 ('SEAL','ONPREM_LUMP','DATASVC','데이터서비스','ESEAL_ONP_SVC_FX','환율정보(Poa TTS™)','환율정보 서비스','FIXED',200000,'식',1,0,1,'월 20만',1,25)
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `base_price` = VALUES(`base_price`), `unit` = VALUES(`unit`), `recurring` = 1, `note` = VALUES(`note`), `active` = 1, `sort` = VALUES(`sort`);

-- 5) 기업구분
UPDATE `sq_company_classes` SET `active` = 0 WHERE `solution` = 'SEAL' AND `deployment` = 'ONPREM';
INSERT INTO `sq_company_classes` (`solution`,`deployment`,`key`,`label`,`sort`,`active`) VALUES
 ('SEAL','ONPREM','ENT','대기업',1,1),
 ('SEAL','ONPREM','MID','중견기업',2,1),
 ('SEAL','ONPREM','SMALL','중소기업',3,1),
 ('SEAL','ONPREM','PUBLIC','공공기관',4,1),
 ('SEAL','ONPREM','FINANCE','금융',5,1),
 ('SEAL','ONPREM','STRAT','전략',6,1)
ON DUPLICATE KEY UPDATE `label` = VALUES(`label`), `sort` = VALUES(`sort`), `active` = 1;

-- 6) 기준단가 적용율 — 전자인장 전용(V33 의 solution 칸)
DELETE FROM `sq_nego_rates` WHERE `solution` = 'SEAL';
INSERT INTO `sq_nego_rates` (`solution`,`target`,`company_key`,`onsite_key`,`rate`,`sort`) VALUES
 ('SEAL','MODULE','ENT','ALL',0.600,1), ('SEAL','MODULE','MID','ALL',0.400,2), ('SEAL','MODULE','SMALL','ALL',0.400,3),
 ('SEAL','MODULE','PUBLIC','ALL',0.600,4), ('SEAL','MODULE','FINANCE','ALL',0.600,5), ('SEAL','MODULE','STRAT','ALL',0.500,6),
 ('SEAL','LABOR','ENT','ALL',0.650,1), ('SEAL','LABOR','MID','ALL',0.600,2), ('SEAL','LABOR','SMALL','ALL',0.500,3),
 ('SEAL','LABOR','PUBLIC','ALL',0.650,4), ('SEAL','LABOR','FINANCE','ALL',0.650,5), ('SEAL','LABOR','STRAT','ALL',0.500,6),
 ('SEAL','AI','ENT','ALL',0.750,1), ('SEAL','AI','MID','ALL',0.750,2), ('SEAL','AI','SMALL','ALL',0.500,3),
 ('SEAL','AI','PUBLIC','ALL',0.750,4), ('SEAL','AI','FINANCE','ALL',0.750,5), ('SEAL','AI','STRAT','ALL',0.500,6);

-- 7) 퍼블릭 클라우드 서비스 이용료 구간
DELETE v FROM `sq_price_variants` v JOIN `sq_price_items` i ON i.`id` = v.`item_id`
 WHERE i.`code` IN ('ESEAL_SAAS_S01','ESEAL_SAAS_S02','ESEAL_SAAS_S03') AND v.`key` = 'COUNT';
INSERT INTO `sq_price_variants` (`item_id`,`key`,`min_qty`,`max_qty`,`price`)
SELECT i.`id`, 'COUNT', t.`lo`, t.`hi`, t.`price` FROM `sq_price_items` i
 JOIN (SELECT 1 AS `lo`, 100 AS `hi`, 300000 AS `price` UNION ALL SELECT 101, 200, 500000
       UNION ALL SELECT 201, 400, 700000 UNION ALL SELECT 401, 800, 1000000) t
 WHERE i.`code` IN ('ESEAL_SAAS_S01','ESEAL_SAAS_S02','ESEAL_SAAS_S03');
UPDATE `sq_price_items` SET `base_price` = 300000, `note` = '날인건수(인장날인 + 계약) 월 구간: ~100건 30만 / ~200건 50만 / ~400건 70만 / ~800건 100만. 800건 초과는 별도 협의'
 WHERE `code` IN ('ESEAL_SAAS_S01','ESEAL_SAAS_S02','ESEAL_SAAS_S03');

-- 8) 초기 설치비 300만
UPDATE `sq_price_items` SET `base_price` = 3000000, `note` = '초기 설치비 300만(별도 청구)' WHERE `code` = 'ESEAL_SAAS_SETUP';
UPDATE `sq_price_variants` v JOIN `sq_price_items` i ON i.`id` = v.`item_id` SET v.`price` = 3000000
 WHERE i.`code` = 'ESEAL_SAAS_SETUP' AND v.`key` = 'PROPOSED';

-- 9) · 10) 스토리지 · 계열사 추가
INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`) VALUES
 ('SEAL','SAAS','','기타','ESEAL_SAAS_STORAGE','스토리지 추가','기본 100GB 제공, 초과분 100GB당 월 5만원','FIXED',50000,'100GB',0,0,1,'수량 = 초과 100GB 단위',1,30),
 ('SEAL','SAAS','','계열사 추가','ESEAL_SAAS_ADD_CO','계열사 추가(Company 추가)','계열사 추가 — 기본 월 사용료의 20%','FIXED',20,'%',1,0,1,'기준단가 = 요율(%). 금액 = 서비스 이용료 합계 × 요율 × 회사 수(견적 화면이 계산)',1,31),
 ('SEAL','SAAS','','계열사 추가','ESEAL_SAAS_ADD_CO_DEV','계열사 추가 연동 및 개발비','계열사 추가에 따른 연동 및 개발(기본 1M/M)','MM',12000000,'M/M',1,0,0,'기본 1M/M, 1,200만',1,32)
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `base_price` = VALUES(`base_price`), `unit` = VALUES(`unit`), `recurring` = VALUES(`recurring`), `note` = VALUES(`note`), `active` = 1, `sort` = VALUES(`sort`);

-- 11) 연동 · 커스터마이징
UPDATE `sq_price_items` SET `base_price` = 12000000, `note` = 'ERP·GW·HR 연동 합계 1,200만. 고객사 시스템 측 개발·수정 미포함, 품의서·결재 양식 신규·변경은 별도 공수'
 WHERE `code` = 'ESEAL_SAAS_IF';
UPDATE `sq_price_items` SET `base_price` = 12000000, `note` = '1M/M 1,200만(10% 네고 가능). 결재양식 등 고객 요청에 따른 신규/변경 개발'
 WHERE `code` = 'ESEAL_SAAS_CUSTOM';

-- 12) 가격정책 새 버전 v1.1(sq_price_policy_versions) — 기본정보 표 · 서비스 구간. v1.0 은 이력으로 남는다
DELETE FROM `sq_price_policy_versions` WHERE `solution` = 'SEAL' AND `deployment` = 'SAAS' AND `version` = 'v1.1';
INSERT INTO `sq_price_policy_versions` (`solution`,`deployment`,`version`,`note`,`content`) VALUES ('SEAL','SAAS','v1.1','전자인장 Public Cloud 가격정책(12/03) 반영 — 날인건수 4구간, 설치비 300만, 스토리지, 계열사 추가, 연동 · 커스터마이징 1,200만','{"info":{"columns":[{"code":"ESEAL_SAAS_S01","label":"SEAL"},{"code":"ESEAL_SAAS_S02","label":"SEAL2CONTRACT"},{"code":"ESEAL_SAAS_S03","label":"CONTRACT"}],"rows":[{"label":"기본","sub":"서비스구분","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"SEAL\\n전자인장(인감 신청/날인)","ESEAL_SAAS_S02":"SEAL2CONTRACT (Seal to Contract)\\n전자인장 + 전자계약","ESEAL_SAAS_S03":"CONTRACT\\n전자계약"}},{"label":"기본","sub":"기본 제공 기능","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"인감사용(신청)관리, 인감날인관리\\npdf 문서변환, 뷰어\\n조직, 사용자, 메뉴, 권한, 시스템관리\\n결재함관리, 결재 워크플로우 관리","ESEAL_SAAS_S02":"인감사용(신청)관리, 인감날인관리\\npdf 문서변환, 뷰어\\n조직, 사용자, 메뉴, 권한, 시스템관리\\n결재함관리, 결재 워크플로우 관리\\n거래처 계약, 임직원 계약","ESEAL_SAAS_S03":"pdf 문서변환, 뷰어\\n조직, 사용자, 메뉴, 권한, 시스템관리\\n결재함관리, 결재 워크플로우 관리\\n거래처 계약, 임직원 계약"}},{"label":"기본","sub":"특별 제공 기능","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"개별 로그인페이지 제공","ESEAL_SAAS_S02":"개별 로그인페이지 제공","ESEAL_SAAS_S03":"개별 로그인페이지 제공"}},{"label":"기본","sub":"가격정책","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"월 날인건수(인장날인 + 계약 포함, 단위 - 건)","ESEAL_SAAS_S02":"월 날인건수(인장날인 + 계약 포함, 단위 - 건)","ESEAL_SAAS_S03":"월 날인건수(인장날인 + 계약 포함, 단위 - 건)"}},{"label":"기본","sub":"사용자당 가격","desc":"","type":"money","values":{"ESEAL_SAAS_S01":"","ESEAL_SAAS_S02":"","ESEAL_SAAS_S03":""}},{"label":"기본","sub":"최소가격","desc":"","type":"money","values":{"ESEAL_SAAS_S01":"300000","ESEAL_SAAS_S02":"300000","ESEAL_SAAS_S03":"300000"}},{"label":"기본","sub":"약정기간","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"1년","ESEAL_SAAS_S02":"1년","ESEAL_SAAS_S03":"1년"}},{"label":"기본","sub":"서비스 이용료","desc":"SEAL — 전자인장\\nSEAL2CONTRACT — 전자인장 + 전자계약\\nCONTRACT — 전자계약\\n월 날인건수 구간: ~100건 30만 / 101~200건 50만 / 201~400건 70만 / 401~800건 100만 (800건 초과 별도 협의)","type":"money","values":{"ESEAL_SAAS_S01":"300000","ESEAL_SAAS_S02":"300000","ESEAL_SAAS_S03":"300000"}},{"label":"기본","sub":"기본 셋업비","desc":"초기 설치비(별도 청구)","type":"money","values":{"ESEAL_SAAS_S01":"3000000","ESEAL_SAAS_S02":"3000000","ESEAL_SAAS_S03":"3000000"}},{"label":"부가","sub":"내부시스템 연계","desc":"ERP·GW·HR 연동 합계\\n고객사가 연동에 필요한 API 또는 연계 가이드를 제공\\n고객사 시스템 측 개발·수정은 포함하지 않으며, 품의서·결재 양식의 신규 개발 및 변경은 별도 공수를 산정합니다.","type":"money","values":{"ESEAL_SAAS_S01":"12000000","ESEAL_SAAS_S02":"12000000","ESEAL_SAAS_S03":"12000000"}},{"label":"부가","sub":"커스터마이징","desc":"결재양식 등 고객 요청에 따른 신규/변경 개발\\n별도 공수 산정(1MM 1,200만, 10% 네고 가능)","type":"money","values":{"ESEAL_SAAS_S01":"12000000","ESEAL_SAAS_S02":"12000000","ESEAL_SAAS_S03":"12000000"}},{"label":"부가","sub":"Poa-BiA 비용","desc":"인터페이스 모듈","type":"money","values":{"ESEAL_SAAS_S01":"200000","ESEAL_SAAS_S02":"200000","ESEAL_SAAS_S03":"200000"}},{"label":"부가","sub":"독립인프라","desc":"서버/DBMS","type":"money","values":{"ESEAL_SAAS_S01":"700000","ESEAL_SAAS_S02":"700000","ESEAL_SAAS_S03":"700000"}},{"label":"부가","sub":"스토리지 추가","desc":"기본 100GB 제공, 초과분 100GB당 월 5만원","type":"money","values":{"ESEAL_SAAS_S01":"50000","ESEAL_SAAS_S02":"50000","ESEAL_SAAS_S03":"50000"}},{"label":"부가","sub":"계열사 추가","desc":"계열사(Company) 추가 — 기본 월 사용료의 20%(회사당)\\n초기 설치비 · 옵션 및 기타이용료 없음","type":"text","values":{"ESEAL_SAAS_S01":"월 사용료의 20%","ESEAL_SAAS_S02":"월 사용료의 20%","ESEAL_SAAS_S03":"월 사용료의 20%"}},{"label":"부가","sub":"계열사 추가 연동 및 개발비","desc":"계열사 추가에 따른 연동 및 개발(기본 1M/M)","type":"money","values":{"ESEAL_SAAS_S01":"12000000","ESEAL_SAAS_S02":"12000000","ESEAL_SAAS_S03":"12000000"}},{"label":"부가","sub":"유지보수비용","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"없음","ESEAL_SAAS_S02":"없음","ESEAL_SAAS_S03":"없음"}}]},"services":[{"code":"ESEAL_SAAS_S01","name":"SEAL 서비스 이용료","spec":"전자인장(인감 신청 · 날인)","unit":"월","ranges":{"USER":[],"COUNT":[[1,100,300000],[101,200,500000],[201,400,700000],[401,800,1000000]]}},{"code":"ESEAL_SAAS_S02","name":"SEAL2CONTRACT 서비스 이용료","spec":"전자인장 + 전자계약","unit":"월","ranges":{"USER":[],"COUNT":[[1,100,300000],[101,200,500000],[201,400,700000],[401,800,1000000]]}},{"code":"ESEAL_SAAS_S03","name":"CONTRACT 서비스 이용료","spec":"전자계약","unit":"월","ranges":{"USER":[],"COUNT":[[1,100,300000],[101,200,500000],[201,400,700000],[401,800,1000000]]}}],"modules":[{"code":"ESEAL_SAAS_M01","name":"Poa Seal™","spec":"인감사용(신청)관리, 인감날인관리","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S01","ESEAL_SAAS_S02"]},{"code":"ESEAL_SAAS_M02","name":"Poa DocsCV™","spec":"pdf 문서변환, 뷰어","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S01","ESEAL_SAAS_S02","ESEAL_SAAS_S03"]},{"code":"ESEAL_SAAS_M03","name":"Poa Common™","spec":"조직, 사용자, 메뉴, 권한, 시스템관리","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S01","ESEAL_SAAS_S02","ESEAL_SAAS_S03"]},{"code":"ESEAL_SAAS_M04","name":"Poa Approval™","spec":"결재함관리, 결재 워크플로우 관리","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S01","ESEAL_SAAS_S02","ESEAL_SAAS_S03"]},{"code":"ESEAL_SAAS_M06","name":"Poa Contract™","spec":"거래처 계약, 임직원 계약","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S02","ESEAL_SAAS_S03"]}]}');
