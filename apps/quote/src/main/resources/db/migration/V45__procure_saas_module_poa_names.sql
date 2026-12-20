-- V45 — 전자구매 Public Cloud 모듈 명칭 Easy → Poa(2026-12-20 사용자 요청)
--   Easy Sourcing™ · Easy Contract™ · Easy Ordering™ · Easy EV™ · Easy Budget™ · Easy QM™ · Easy Inventory™
--   → Poa Sourcing™ · Poa Contract™ · Poa Ordering™ · Poa EV™ · Poa Budget™ · Poa QM™ · Poa Inventory™
--   금액 · 구간은 그대로다. 제품 브랜드 '전자구매클라우드(EasyPro™)' 와 이미 저장된 견적(스냅샷)은 바꾸지 않는다.
-- 다시 돌려도 같은 결과(조건 있는 UPDATE · ON DUPLICATE KEY UPDATE)

-- 1) 가격정책 품목 — 모듈 이름
UPDATE `sq_price_items` SET `name` = CONCAT('Poa ', SUBSTRING(`name`, 6))
 WHERE `solution` = 'PROCURE' AND `deployment` = 'SAAS' AND `name` LIKE 'Easy %';

-- 2) 가격정책 버전 — 전자구매 Public Cloud v1.3(v1.2 내용에서 모듈 이름만 바꾼다)
INSERT INTO `sq_price_policy_versions` (`solution`,`deployment`,`version`,`note`,`content`)
SELECT s.`solution`, s.`deployment`, 'v1.3', '전자구매 Public Cloud 모듈 명칭 Easy → Poa (Poa Sourcing™ · Poa Contract™ · Poa Ordering™ · Poa EV™ · Poa Budget™ · Poa QM™ · Poa Inventory™)',
       REPLACE(s.`content`, 'Easy ', 'Poa ')
  FROM (SELECT `solution`, `deployment`, `content` FROM `sq_price_policy_versions` WHERE `solution` = 'PROCURE' AND `deployment` = 'SAAS' AND `version` = 'v1.2') s
ON DUPLICATE KEY UPDATE `note` = VALUES(`note`), `content` = VALUES(`content`);
