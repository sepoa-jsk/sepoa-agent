-- 회사추가 · 이중화 요율 정책을 전자구매 · 전자인장에도 (2026-12-07 사용자 요청)
--
-- 회사추가(동일 25% · 별도 50%) · 이중화·품질서버(25%)는 모듈이 아니라 전 솔루션이 같이 쓰는 정책이다.
-- 경비관리에만 있던 것(V33)을 같은 요율로 전자구매 · 전자인장에 넣는다. 관리는 솔루션별로 따로 한다
-- (가격정책 > 온프레미스 > '회사추가·이중화' 탭).
--
-- 견적 화면은 코드 끝자리(_ONP_ADD_SAME · _ONP_ADD_SEP · _ONP_HA)로 요율 품목을 알아본다(step3-config.js isPctItem).
--   단위 '%' · 기준단가 = 요율. 금액 = 솔루션 블록의 다른 행 합계(응용소프트웨어 제외) × 요율 × 수량(회사 수)
-- 코드 머리 · 구축형태는 각 솔루션의 유지보수 품목(PRO_ONP_MAINT_SOL · ESEAL_ONP_MAINT_SOL)을 따른다.
--
-- 다시 실행해도 결과는 같다. 개발 DB(test_01)에는 같은 내용을 수동 적용한다(Flyway 는 dev/기본 프로파일에서 꺼져 있다).

INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`) VALUES
 ('PROCURE','ONPREM','SOLUTION','회사 추가','PRO_ONP_ADD_SAME','회사추가(동일 시스템)','계열사·분사·해외법인 License 추가(회사당 솔루션 공급가의 25%)','FIXED',25,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율 × 회사 수',1,11),
 ('PROCURE','ONPREM','SOLUTION','회사 추가','PRO_ONP_ADD_SEP','회사추가(별도 시스템)','계열사·분사·해외법인 License 추가(회사당 솔루션 공급가의 50%)','FIXED',50,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율 × 회사 수',1,12),
 ('PROCURE','ONPREM','SOLUTION','서버 구성','PRO_ONP_HA','이중화·품질서버','서버 이중화·품질서버 구성(솔루션 공급가의 25%)','FIXED',25,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율',1,13),
 ('SEAL','ONPREM_LUMP','SOLUTION','회사 추가','ESEAL_ONP_ADD_SAME','회사추가(동일 시스템)','계열사·분사·해외법인 License 추가(회사당 솔루션 공급가의 25%)','FIXED',25,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율 × 회사 수',1,11),
 ('SEAL','ONPREM_LUMP','SOLUTION','회사 추가','ESEAL_ONP_ADD_SEP','회사추가(별도 시스템)','계열사·분사·해외법인 License 추가(회사당 솔루션 공급가의 50%)','FIXED',50,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율 × 회사 수',1,12),
 ('SEAL','ONPREM_LUMP','SOLUTION','서버 구성','ESEAL_ONP_HA','이중화·품질서버','서버 이중화·품질서버 구성(솔루션 공급가의 25%)','FIXED',25,'%',1,0,0,'기준단가 = 요율(%). 금액 = 솔루션 제품 합계 × 요율',1,13)
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `base_price` = VALUES(`base_price`), `unit` = VALUES(`unit`), `note` = VALUES(`note`), `active` = 1, `sort` = VALUES(`sort`);
