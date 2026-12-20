-- V46 — 전자구매 Public Cloud Sourcing 사용자 수 구간은 30명까지(2026-12-20 사용자 확인)
--   Sourcing 의 31~40명 · 41~50명 구간(V44 에서 넣은 300만)을 뺀다. 맨 위 구간은 26~30명 300만, 30명 초과는 별도 협의.
--   S2C · S2P(1~50명) · 건수 구간 · P2P 발주 건수 구간은 그대로다. 이미 저장된 견적(스냅샷)은 바꾸지 않는다.
-- 다시 돌려도 같은 결과(조건 있는 DELETE · UPDATE · ON DUPLICATE KEY UPDATE)

-- 1) Sourcing 사용자 수 31~50명 구간 삭제
DELETE v FROM `sq_price_variants` v JOIN `sq_price_items` i ON i.`id` = v.`item_id`
 WHERE i.`code` = 'PRO_SAAS_SOURCING' AND (v.`key` IS NULL OR v.`key` IN ('','USER')) AND v.`min_qty` IN (31,41);
UPDATE `sq_price_items` SET `note` = '기본요금 월 30만. 사용자 수 또는 견적/입찰 월 건수 구간. 30명 · 500건 초과 별도 협의'
 WHERE `code` = 'PRO_SAAS_SOURCING';

-- 2) 가격정책 버전 — 전자구매 Public Cloud v1.4(v1.3 내용에서 Sourcing 사용자 수 31~50명 구간만 뺀다)
INSERT INTO `sq_price_policy_versions` (`solution`,`deployment`,`version`,`note`,`content`)
SELECT s.`solution`, s.`deployment`, 'v1.4', '전자구매 Public Cloud — Sourcing 사용자 수 구간은 30명까지(31~50명 구간 삭제, 30명 초과 별도 협의)',
       REPLACE(s.`content`, '[26,30,3000000],[31,40,3000000],[41,50,3000000]]', '[26,30,3000000]]')
  FROM (SELECT `solution`, `deployment`, `content` FROM `sq_price_policy_versions` WHERE `solution` = 'PROCURE' AND `deployment` = 'SAAS' AND `version` = 'v1.3') s
ON DUPLICATE KEY UPDATE `note` = VALUES(`note`), `content` = VALUES(`content`);
