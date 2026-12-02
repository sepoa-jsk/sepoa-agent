-- 계열사 추가 · 스토리지 품목 단위 표기 (2026-11-20) — 견적서 수량 칸이 '2 50명' · '1 100GB' 로 읽혀 어색하다.
--   단위 기준은 품목 이름에 넣고(50명당 · 100GB당 · 계열사당), 수량 칸 단위는 '식'으로.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.

UPDATE `sq_price_items` SET `name` = '계열사 추가 기본 월사용료(50명당)', `unit` = '식' WHERE `code` = 'EXP_SAAS_AFF';
UPDATE `sq_price_items` SET `name` = '스토리지 추가(100GB당)',       `unit` = '식' WHERE `code` = 'EXP_SAAS_STORAGE';
UPDATE `sq_price_items` SET `name` = '계열사 추가 초기 설치비(계열사당)', `unit` = '식' WHERE `code` = 'EXP_SAAS_AFF_SETUP';
