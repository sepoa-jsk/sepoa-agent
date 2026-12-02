-- 경비관리 온프레미스 견적조건 (2026-12-02, 샘플 견적서 일진그룹 · 알피니언메디칼 ▣ 견적조건)
--
-- 새 세트 COND_EXPENSE_ONPREM 을 만들고 템플릿 EXPENSE_ONPREM 이 쓰게 한다. 지금까지 쓰던 COND_ONPREM(전자구매 · 전자인장과 함께 씀)은 그대로 둔다.
-- 샘플에서 고객사마다 다른 문장(자회사 구성 · 구현기간 6개월)은 뺐다.
-- 개발단가 문장의 'NN%'는 견적 작성 화면에서 기업구분을 고르면 경비관리 인건비 적용율(대기업 65 · 중견 60 · 중소 · 전략 50)로 바뀐다.
-- 이미 저장된 견적은 견적에 담긴 문장이 그대로 나온다.
-- 이 파일은 한 번에 끝까지 실행한다(DBeaver: Alt+X). 다시 실행해도 결과는 같다.
-- 개발 DB(test_01)에는 같은 내용을 수동 적용한다. Flyway 는 dev/기본 프로파일에서 꺼져 있다.

INSERT INTO `sq_condition_sets` (`code`, `name`) VALUES ('COND_EXPENSE_ONPREM', '경비관리 온프레미스 구축조건')
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

DELETE FROM `sq_condition_lines` WHERE `set_code` = 'COND_EXPENSE_ONPREM';
INSERT INTO `sq_condition_lines` (`set_code`, `line_no`, `text`) VALUES
  ('COND_EXPENSE_ONPREM', 1, '본 프로젝트의 투입 공수는 세부 업무 요건에 따라 변동될 수 있으며, 프로젝트는 비상주 방식으로 수행됩니다.'),
  ('COND_EXPENSE_ONPREM', 2, '법인카드 및 세금계산서 관련 데이터는 귀사에서 현재 사용 중인 서비스를 연동·활용하는 것을 전제로 합니다.'),
  ('COND_EXPENSE_ONPREM', 3, '개발 기준단가는 한국소프트웨어산업협회에서 공표한 노임단가 기준의 50%를 적용하여 산정하였습니다.'),
  ('COND_EXPENSE_ONPREM', 4, '솔루션 유지보수는 오픈일로부터 12개월간 하자에 대한 무상 유지보수를 제공한 이후 유상 유지보수로 전환됩니다.'),
  ('COND_EXPENSE_ONPREM', 5, '유상 유지보수 요율: 솔루션 공급가의 15%입니다.'),
  ('COND_EXPENSE_ONPREM', 6, '데이터 서비스는 필요한 모듈에 한하여 선택 적용이 가능하며, 과금은 서비스 오픈 시점을 기준으로 적용됩니다.'),
  ('COND_EXPENSE_ONPREM', 7, '외부 LLM AI 서비스(Gemini, ChatGPT, Claude) 사용 계약은 고객사가 해당 서비스 제공사에 직접 신청합니다.'),
  ('COND_EXPENSE_ONPREM', 8, '본 솔루션 운영에 필요한 하드웨어 및 소프트웨어(AP 서버, DB 서버, DBMS, WAS 등)는 고객사 인프라를 사용하는 것을 전제로 합니다.'),
  ('COND_EXPENSE_ONPREM', 9, '이중화 구성 적용 시, 솔루션 공급가의 25%에 해당하는 금액이 추가됩니다.');

UPDATE `sq_quote_templates` SET `condition_set` = 'COND_EXPENSE_ONPREM' WHERE `code` = 'EXPENSE_ONPREM';
