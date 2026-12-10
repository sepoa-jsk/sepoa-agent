-- 경비관리 온프레미스 투입인력 — 역할 · 세부역할 (2026-12-07 사용자 요청)
--
-- 역할 · 세부역할은 솔루션마다 다르다. 가격정책 > 온프레미스 > 투입인력 탭의 품목(구분 '개발인건비')에 두고,
-- 협회노임단가 직무(labor_role_code)에 이어 둔다. 견적 작성에서 그 직무를 고르면 역할 · 세부역할이 함께 들어간다.
--   PM(IT 컨설턴트)              ← CONSULTANT(IT 컨설턴트)
--   개발(응용소프트웨어 개발자)   ← DEV(응용소프트웨어 개발자)
--   기술지원(IT 품질관리자)       ← QA(IT 품질관리자)
-- 기준단가 칸은 참고 값(2026년 회사 기준단가)이다 — 견적의 인건비 기준단가는 협회노임단가의 회사 기준단가를 쓴다.
--
-- 다시 실행해도 결과는 같다. 개발 DB(test_01)에는 같은 내용을 수동 적용한다(Flyway 는 dev/기본 프로파일에서 꺼져 있다).

INSERT INTO `sq_price_items` (`solution`,`deployment`,`block`,`category`,`code`,`name`,`spec`,`pricing_type`,`base_price`,`unit`,`qty_default`,`required`,`recurring`,`note`,`active`,`sort`,`labor_role_code`) VALUES
 ('EXPENSE','ONPREM','LABOR','개발인건비','EXP_ONP_LABOR_PM','PM(IT 컨설턴트)','프로젝트 관리, 요건정의 및 GAP분석, 프로세스 설계','MM',26000000,'M/M',1,0,0,NULL,1,1,'CONSULTANT'),
 ('EXPENSE','ONPREM','LABOR','개발인건비','EXP_ONP_LABOR_DEV','개발(응용소프트웨어 개발자)','솔루션 커스터마이징(ERP연동 포함)','MM',19000000,'M/M',1,0,0,NULL,1,2,'DEV'),
 ('EXPENSE','ONPREM','LABOR','개발인건비','EXP_ONP_LABOR_SUP','기술지원(IT 품질관리자)','솔루션 환경설정, 시스템설치 및 튜닝','MM',25000000,'M/M',1,0,0,NULL,1,3,'QA')
ON DUPLICATE KEY UPDATE `block` = VALUES(`block`), `category` = VALUES(`category`), `name` = VALUES(`name`), `spec` = VALUES(`spec`),
 `pricing_type` = VALUES(`pricing_type`), `unit` = VALUES(`unit`), `active` = 1, `sort` = VALUES(`sort`), `labor_role_code` = VALUES(`labor_role_code`);
