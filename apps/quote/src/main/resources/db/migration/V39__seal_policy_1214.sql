-- 전자인장 가격정책 12/14 개정(2026-12-15 사용자 요청, 구글시트 '전자인장 온프레미스 가격정책' · '전자인장 Public Cloud 가격정책' 12/14)
--   V37(12/03)에서 바뀐 것만 고친다. 저장된 견적 금액은 바꾸지 않는다.
--
-- [온프레미스]
-- 1) Poa Seal™ 10,000만 → 8,000만 (공공 조달청 등록금액 4,950만, 부가세 포함 — 비고)
-- 2) 옵션 유료화: Poa Contract™ 0 → 2,000만 · Poa Notice™ 0 → 2,000만 · Poa Legal™ 3,000만 새로
--      할인 후(솔루션 적용율 그대로): 대기업/공공/금융 60% · 중견 40% · 중소 40% · 전략 50%
--      합계(AI 제외) 15,000만 → 9,000만 / 6,000만 / 6,000만 / 7,500만
-- 3) 데이터서비스 5종(법인카드 · 통합매입 · MAP&유류 · 과세유형 · 환율)은 12/14 시트에서 빠졌다 → 사용 안 함(지우지 않는다)
--    그대로인 것: AI Platform 2,000만(1,500만 / 1,000만), 유지보수 15% · M/D 70만, 회사추가 25% · 50%, 이중화·품질서버 50%,
--    기업구분 · 적용율(V37), 인건비 단가(협회노임단가 회사단가와 같음)
--
-- [퍼블릭 클라우드(SAAS)]
-- 4) 계열사 추가: 월 사용료의 20% → 25%
-- 5) 옵션 월 이용료: 법무검토 20만 · 공문 10만 · AI기능 10만(사용 빈도에 따라 별도 협의) 새로,
--    Poa-BiA 20만 그대로, 독립인프라 70만 → Private Cloud 80만(서버 관련 별도 협의)
-- 6) 서비스 이용료 비고: 50건 이하 월 25만 네고 가능
-- 7) 가격정책 v1.2(기본정보 표에 옵션 행)
--
-- 이 파일은 한 번에 끝까지 실행한다. 다시 실행해도 결과는 같다. 개발 DB(test_01)에는 수동 적용한다.

-- 1) Poa Seal
UPDATE `sq_price_items` SET `base_price` = 80000000,
  `note` = 'Poa Seal로 통합관리(기본탑재: DocsCV · Common · Approval · Web Grid). 공공은 조달청 등록금액 4,950만(부가세 포함)'
 WHERE `code` = 'POA_ECONTRACT';

-- 2) 옵션
INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`) VALUES
 ('SEAL','ONPREM_LUMP','SOLUTION','옵션','ESEAL_ONP_CONTRACT','Poa Contract™','전자계약관리, 서명관리, 임직원 계약','FIXED',20000000,'식',1,0,0,'옵션',1,6),
 ('SEAL','ONPREM_LUMP','SOLUTION','옵션','ESEAL_ONP_LEGAL','Poa Legal™','법률질의, 계약서 법무 검토, 공정거래CP운용, 준법통제 점검 등','FIXED',30000000,'식',1,0,0,'옵션',1,7),
 ('SEAL','ONPREM_LUMP','SOLUTION','옵션','ESEAL_ONP_NOTICE','Poa Notice™','공문접수, 공문작성, 공문발송','FIXED',20000000,'식',1,0,0,'옵션',1,8)
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `base_price` = VALUES(`base_price`), `unit` = VALUES(`unit`), `note` = VALUES(`note`), `active` = 1, `sort` = VALUES(`sort`);

-- 3) 데이터서비스 사용 안 함
UPDATE `sq_price_items` SET `active` = 0
 WHERE `code` IN ('ESEAL_ONP_SVC_CARD','ESEAL_ONP_SVC_TAX','ESEAL_ONP_SVC_MAPOPI','ESEAL_ONP_SVC_TTS','ESEAL_ONP_SVC_FX');

-- 4) SaaS 계열사 추가 25%
UPDATE `sq_price_items` SET `base_price` = 25, `spec` = '계열사 추가 — 기본 월 사용료의 25%'
 WHERE `code` = 'ESEAL_SAAS_ADD_CO';

-- 5) SaaS 옵션 — 품목 이름은 가격정책 기본정보 행 이름과 같게(행을 고르면 금액을 채운다)
UPDATE `sq_price_items` SET `name` = 'Private Cloud', `spec` = '서버/DBMS 독립 인프라', `base_price` = 800000, `category` = '옵션',
  `note` = '서버 관련 별도 협의'
 WHERE `code` = 'ESEAL_SAAS_INFRA';
UPDATE `sq_price_items` SET `category` = '옵션', `note` = '연동 필요 시' WHERE `code` = 'ESEAL_SAAS_BIA';
INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`) VALUES
 ('SEAL','SAAS','SAAS_ETC','옵션','ESEAL_SAAS_OPT_LEGAL','법무검토','Poa Legal™ — 법률질의, 계약서 법무 검토 등','FIXED',200000,'식',1,0,1,'월 20만',1,24),
 ('SEAL','SAAS','SAAS_ETC','옵션','ESEAL_SAAS_OPT_NOTICE','공문','Poa Notice™ — 공문접수, 공문작성, 공문발송','FIXED',100000,'식',1,0,1,'월 10만',1,25),
 ('SEAL','SAAS','SAAS_ETC','옵션','ESEAL_SAAS_OPT_AI','AI기능','AI 기능','FIXED',100000,'식',1,0,1,'월 10만 — AI 사용 빈도에 따른 별도 협의(원가 산정 필요)',1,26)
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `base_price` = VALUES(`base_price`), `unit` = VALUES(`unit`), `recurring` = 1, `note` = VALUES(`note`), `active` = 1, `sort` = VALUES(`sort`);

-- 6) 서비스 이용료 비고
UPDATE `sq_price_items` SET `note` = '월 날인건수 구간 — 고객 여건에 따라 50건 이하 월 25만 네고 가능'
 WHERE `code` IN ('ESEAL_SAAS_S01','ESEAL_SAAS_S02','ESEAL_SAAS_S03');

-- 가격정책 새 버전 v1.2(sq_price_policy_versions) — v1.1 은 이력으로 남는다
DELETE FROM `sq_price_policy_versions` WHERE `solution` = 'SEAL' AND `deployment` = 'SAAS' AND `version` = 'v1.2';
INSERT INTO `sq_price_policy_versions` (`solution`,`deployment`,`version`,`note`,`content`) VALUES ('SEAL','SAAS','v1.2','전자인장 Public Cloud 가격정책(12/14) 반영 — 옵션(법무검토 · 공문 · Poa-BiA · AI기능 · Private Cloud 80만), 계열사 추가 25%','{"info":{"columns":[{"code":"ESEAL_SAAS_S01","label":"SEAL"},{"code":"ESEAL_SAAS_S02","label":"SEAL2CONTRACT"},{"code":"ESEAL_SAAS_S03","label":"CONTRACT"}],"rows":[{"label":"기본","sub":"서비스구분","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"SEAL\\n전자인장(인감 신청/날인)","ESEAL_SAAS_S02":"SEAL2CONTRACT (Seal to Contract)\\n전자인장 + 전자계약","ESEAL_SAAS_S03":"CONTRACT\\n전자계약"}},{"label":"기본","sub":"기본 제공 기능","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"인감사용(신청)관리, 인감날인관리\\npdf 문서변환, 뷰어\\n조직, 사용자, 메뉴, 권한, 시스템관리\\n결재함관리, 결재 워크플로우 관리","ESEAL_SAAS_S02":"인감사용(신청)관리, 인감날인관리\\npdf 문서변환, 뷰어\\n조직, 사용자, 메뉴, 권한, 시스템관리\\n결재함관리, 결재 워크플로우 관리\\n거래처 계약, 임직원 계약","ESEAL_SAAS_S03":"pdf 문서변환, 뷰어\\n조직, 사용자, 메뉴, 권한, 시스템관리\\n결재함관리, 결재 워크플로우 관리\\n거래처 계약, 임직원 계약"}},{"label":"기본","sub":"특별 제공 기능","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"개별 로그인페이지 제공","ESEAL_SAAS_S02":"개별 로그인페이지 제공","ESEAL_SAAS_S03":"개별 로그인페이지 제공"}},{"label":"기본","sub":"가격정책","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"월 날인건수(인장날인 + 계약 포함, 단위 - 건)","ESEAL_SAAS_S02":"월 날인건수(인장날인 + 계약 포함, 단위 - 건)","ESEAL_SAAS_S03":"월 날인건수(인장날인 + 계약 포함, 단위 - 건)"}},{"label":"기본","sub":"사용자당 가격","desc":"","type":"money","values":{"ESEAL_SAAS_S01":"","ESEAL_SAAS_S02":"","ESEAL_SAAS_S03":""}},{"label":"기본","sub":"최소가격","desc":"","type":"money","values":{"ESEAL_SAAS_S01":"300000","ESEAL_SAAS_S02":"300000","ESEAL_SAAS_S03":"300000"}},{"label":"기본","sub":"약정기간","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"1년","ESEAL_SAAS_S02":"1년","ESEAL_SAAS_S03":"1년"}},{"label":"기본","sub":"서비스 이용료","desc":"SEAL — 전자인장\\nSEAL2CONTRACT — 전자인장 + 전자계약\\nCONTRACT — 전자계약\\n월 날인건수 구간: ~100건 30만 / 101~200건 50만 / 201~400건 70만 / 401~800건 100만 (800건 초과 별도 협의)\\n고객 여건에 따라 50건 이하 월 25만 네고 가능","type":"money","values":{"ESEAL_SAAS_S01":"300000","ESEAL_SAAS_S02":"300000","ESEAL_SAAS_S03":"300000"}},{"label":"기본","sub":"기본 셋업비","desc":"초기 설치비(별도 청구)","type":"money","values":{"ESEAL_SAAS_S01":"3000000","ESEAL_SAAS_S02":"3000000","ESEAL_SAAS_S03":"3000000"}},{"label":"옵션","sub":"법무검토","desc":"Poa Legal™ — 법률질의, 계약서 법무 검토 등","type":"money","values":{"ESEAL_SAAS_S01":"200000","ESEAL_SAAS_S02":"200000","ESEAL_SAAS_S03":"200000"}},{"label":"옵션","sub":"공문","desc":"Poa Notice™ — 공문접수, 공문작성, 공문발송","type":"money","values":{"ESEAL_SAAS_S01":"100000","ESEAL_SAAS_S02":"100000","ESEAL_SAAS_S03":"100000"}},{"label":"옵션","sub":"Poa-BiA 비용","desc":"인터페이스 모듈(연동 필요 시)","type":"money","values":{"ESEAL_SAAS_S01":"200000","ESEAL_SAAS_S02":"200000","ESEAL_SAAS_S03":"200000"}},{"label":"옵션","sub":"AI기능","desc":"AI사용 빈도에 따른 별도 협의 필요","type":"money","values":{"ESEAL_SAAS_S01":"100000","ESEAL_SAAS_S02":"100000","ESEAL_SAAS_S03":"100000"}},{"label":"옵션","sub":"Private Cloud","desc":"서버/DBMS 독립 인프라(서버 관련 별도 협의)","type":"money","values":{"ESEAL_SAAS_S01":"800000","ESEAL_SAAS_S02":"800000","ESEAL_SAAS_S03":"800000"}},{"label":"부가","sub":"내부시스템 연계","desc":"ERP·GW·HR 연동 합계\\n고객사가 연동에 필요한 API 또는 연계 가이드를 제공\\n고객사 시스템 측 개발·수정은 포함하지 않으며, 품의서·결재 양식의 신규 개발 및 변경은 별도 공수를 산정합니다.","type":"money","values":{"ESEAL_SAAS_S01":"12000000","ESEAL_SAAS_S02":"12000000","ESEAL_SAAS_S03":"12000000"}},{"label":"부가","sub":"커스터마이징","desc":"결재양식 등 고객 요청에 따른 신규/변경 개발\\n별도 공수 산정(1MM 1,200만, 10% 네고 가능)","type":"money","values":{"ESEAL_SAAS_S01":"12000000","ESEAL_SAAS_S02":"12000000","ESEAL_SAAS_S03":"12000000"}},{"label":"부가","sub":"스토리지 추가","desc":"기본 100GB 제공, 초과분 100GB당 월 5만원","type":"money","values":{"ESEAL_SAAS_S01":"50000","ESEAL_SAAS_S02":"50000","ESEAL_SAAS_S03":"50000"}},{"label":"부가","sub":"계열사 추가","desc":"계열사(Company) 추가 — 기본 월 사용료의 25%(회사당)\\n초기 설치비 · 옵션 및 기타이용료 없음","type":"text","values":{"ESEAL_SAAS_S01":"월 사용료의 25%","ESEAL_SAAS_S02":"월 사용료의 25%","ESEAL_SAAS_S03":"월 사용료의 25%"}},{"label":"부가","sub":"계열사 추가 연동 및 개발비","desc":"계열사 추가에 따른 연동 및 개발(기본 1M/M)","type":"money","values":{"ESEAL_SAAS_S01":"12000000","ESEAL_SAAS_S02":"12000000","ESEAL_SAAS_S03":"12000000"}},{"label":"부가","sub":"유지보수비용","desc":"","type":"text","values":{"ESEAL_SAAS_S01":"없음","ESEAL_SAAS_S02":"없음","ESEAL_SAAS_S03":"없음"}}]},"services":[{"code":"ESEAL_SAAS_S01","name":"SEAL 서비스 이용료","spec":"전자인장(인감 신청 · 날인)","unit":"월","ranges":{"USER":[],"COUNT":[[1,100,300000],[101,200,500000],[201,400,700000],[401,800,1000000]]}},{"code":"ESEAL_SAAS_S02","name":"SEAL2CONTRACT 서비스 이용료","spec":"전자인장 + 전자계약","unit":"월","ranges":{"USER":[],"COUNT":[[1,100,300000],[101,200,500000],[201,400,700000],[401,800,1000000]]}},{"code":"ESEAL_SAAS_S03","name":"CONTRACT 서비스 이용료","spec":"전자계약","unit":"월","ranges":{"USER":[],"COUNT":[[1,100,300000],[101,200,500000],[201,400,700000],[401,800,1000000]]}}],"modules":[{"code":"ESEAL_SAAS_M01","name":"Poa Seal™","spec":"인감사용(신청)관리, 인감날인관리","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S01","ESEAL_SAAS_S02"]},{"code":"ESEAL_SAAS_M02","name":"Poa DocsCV™","spec":"pdf 문서변환, 뷰어","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S01","ESEAL_SAAS_S02","ESEAL_SAAS_S03"]},{"code":"ESEAL_SAAS_M03","name":"Poa Common™","spec":"조직, 사용자, 메뉴, 권한, 시스템관리","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S01","ESEAL_SAAS_S02","ESEAL_SAAS_S03"]},{"code":"ESEAL_SAAS_M04","name":"Poa Approval™","spec":"결재함관리, 결재 워크플로우 관리","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S01","ESEAL_SAAS_S02","ESEAL_SAAS_S03"]},{"code":"ESEAL_SAAS_M06","name":"Poa Contract™","spec":"거래처 계약, 임직원 계약","mode":"BUNDLE","base_price":0,"services":["ESEAL_SAAS_S02","ESEAL_SAAS_S03"]}]}');
