-- 구축형태 이름 변경 (2026-11-20, 사용자 요청: SaaS 용어가 '퍼블릭 클라우드'로 바뀜 — 온프레미스 · 퍼블릭 클라우드 · 프라이빗 클라우드 3개)
--
-- 코드(ONPREMISE · SAAS · PRIVATE)는 그대로 두고 이름만 바꾼다 — 저장된 견적 · 템플릿 · 가격정책은 코드로 이어져 영향 없음.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.
-- 되돌리기: 아래 이름을 '구축형(On-premise)' · 'SaaS' · 'Private Cloud' 로 다시 바꾼다.

UPDATE `sq_deployments` SET `name` = '온프레미스'        WHERE `code` = 'ONPREMISE';
UPDATE `sq_deployments` SET `name` = '퍼블릭 클라우드'   WHERE `code` = 'SAAS';
UPDATE `sq_deployments` SET `name` = '프라이빗 클라우드' WHERE `code` = 'PRIVATE';

-- 템플릿 이름 (2026-11-20 기준 5건: 경비관리 SaaS · 전자구매 클라우드(SaaS) · 전자구매 SaaS · 전자인장 SaaS · 전자인장 Private Cloud)
UPDATE `sq_quote_templates` SET `name` = REPLACE(`name`, '클라우드(SaaS)', '퍼블릭 클라우드') WHERE `name` LIKE '%클라우드(SaaS)%';
UPDATE `sq_quote_templates` SET `name` = REPLACE(`name`, 'SaaS', '퍼블릭 클라우드')          WHERE `name` LIKE '%SaaS%';
UPDATE `sq_quote_templates` SET `name` = REPLACE(`name`, 'Private Cloud', '프라이빗 클라우드') WHERE `name` LIKE '%Private Cloud%';

-- 견적조건 세트 이름 (COND_SAAS · COND_SAAS_PRO · COND_SAAS_SEAL · COND_PCLOUD)
UPDATE `sq_condition_sets` SET `name` = REPLACE(`name`, 'SaaS', '퍼블릭 클라우드')          WHERE `name` LIKE '%SaaS%';
UPDATE `sq_condition_sets` SET `name` = REPLACE(`name`, 'Private Cloud', '프라이빗 클라우드') WHERE `name` LIKE '%Private Cloud%';

-- 견적조건 문장 (1건: "…상세 협의 후 SaaS로 가능한 부분에 대해…")
UPDATE `sq_condition_lines` SET `text` = REPLACE(`text`, 'SaaS', '퍼블릭 클라우드') WHERE `text` LIKE '%SaaS%';
