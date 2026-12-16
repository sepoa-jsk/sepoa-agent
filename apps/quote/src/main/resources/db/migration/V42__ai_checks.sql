-- 결재요청 전 AI 검증 항목(2026-12-16 사용자 요청) — 검증 항목을 정의하고 항목마다 검증 프롬프트를 관리한다.
--   결재요청 창의 [확인 완료]가 사용 중인 항목 전부를 AI 엔진(quote.verify_checks)으로 검증한다(강제).
--   차단(BLOCK) 항목이 '부적합'이면 결재요청을 막고, 경고(WARN)는 알리고 진행 여부를 묻는다.
--   AI 엔진에 연결하지 못해도 결재요청은 막는다(검증을 건너뛸 수 없다).
-- 프롬프트는 '무엇을 보고 어떤 경우 부적합인지'를 쓴다. AI 엔진이 보고내역 · 규칙 판정과 함께 넘겨 적합/부적합과 사유를 받는다.
-- 기준정보 > AI 검증 항목(#/ai-checks)에서 고친다. 이 파일은 한 번에 끝까지 실행한다. 다시 실행해도 결과는 같다.

CREATE TABLE IF NOT EXISTS `sq_ai_checks` (
  `id`          int NOT NULL AUTO_INCREMENT,
  `code`        varchar(40)  NOT NULL,
  `title`       varchar(200) NOT NULL COMMENT '검증 항목',
  `description` varchar(500) DEFAULT NULL COMMENT '설명(화면 표시)',
  `prompt`      text         NOT NULL COMMENT 'AI 검증 프롬프트 — 판단 기준',
  `solution`    varchar(20)  DEFAULT NULL COMMENT '비우면 전 솔루션 공통',
  `level`       varchar(10)  NOT NULL DEFAULT 'BLOCK' COMMENT 'BLOCK 차단 / WARN 경고',
  `active`      tinyint(1)   NOT NULL DEFAULT 1,
  `sort`        int          NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ai_check_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='결재요청 전 AI 검증 항목 · 프롬프트';

INSERT INTO `sq_ai_checks` (`code`,`title`,`description`,`prompt`,`solution`,`level`,`active`,`sort`) VALUES
 ('AI_NUMBERS','손익 수치 정합성','보고내역의 금액 · 이익 · 이익률 계산이 서로 맞는지',
  '보고내역 "견적 및 손익 요약"과 "공수 및 인력 투입 내역"의 숫자를 다시 계산하라.\n- 인건비 비용 = 총 견적금액 − 솔루션 비용(월 사용료형은 셋업비 = 초기 총 견적금액 − 솔루션 비용)\n- 예상 이익 = 인건비(셋업비) − 총 투입원가\n- 이익률 = 예상 이익 ÷ 각 기준 금액\n- 총 투입원가 = 인력 유형별 원가 합계, 총 실투입공수 = 유형별 공수 합계\n만 원 단위 반올림 차이는 허용한다. 계산이 맞지 않는 곳이 있으면 부적합, 어느 숫자가 어떻게 다른지 사유에 쓴다.',
  NULL,'BLOCK',1,1),
 ('AI_REASON','공수 초과 · 동일 사유 타당성','견적공수와 같거나 넘을 때 적은 사유가 구체적인지',
  '실투입공수가 견적공수와 같거나 넘는 경우에만 판단한다(견적공수 이내면 적합, 사유에 "해당 없음").\n사유가 원인(요구사항 변경 · 연동 범위 · 일정 등)과 그로 인한 공수 근거를 구체적으로 설명하면 적합.\n"고객 요청", "추가 작업"처럼 원인이나 규모가 드러나지 않는 한 줄 사유, 또는 사유 미기재는 부적합.',
  NULL,'BLOCK',1,2),
 ('AI_BASIS','원가 산출 근거 충분성','원가 산출 근거로 결재권자가 원가를 납득할 수 있는지',
  '"검토 및 산출 근거"가 인력 유형별 공수 · 원가단가 · 투입원가를 설명하고, 보고내역의 다른 숫자와 모순이 없으면 적합.\n인력 유형 미선택, 원가단가 미입력, 근거가 비어 있거나 숫자와 맞지 않으면 부적합.',
  NULL,'BLOCK',1,3),
 ('AI_RISK','특이사항 위험 확인','계약 · 일정 · 범위 위험을 특이사항에서 놓쳤는지',
  '보고내역 전체를 보고 결재권자가 되물을 만한 위험(턴키 수행, 이익률이 낮음(인건비 대비 20% 미만), 적자, 공수 초과, 월 사용료형인데 셋업 이익이 낮음 등)이 있는데 "특이사항"에 설명이 없으면 부적합. 위험이 없거나 특이사항에 설명돼 있으면 적합.',
  NULL,'WARN',1,4)
ON DUPLICATE KEY UPDATE `code` = `code`;
