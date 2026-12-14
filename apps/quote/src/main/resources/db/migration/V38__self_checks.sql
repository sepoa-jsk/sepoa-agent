-- 수익성 확보 자가점검 항목(2026-12-14 사용자 요청) — 상세설명 팝업에 체크칸으로 두지 않고 기준정보에서 항목을 관리하고,
--   견적앱이 항목마다 정해 둔 검사 규칙(rule_key)으로 판정한다. [확인 완료] · [저장] 때 검사하고, [AI점검]에서 결과와 AI 의견을 보여 준다.
--
-- rule_key — 견적앱 코드에 있는 검사(quote-actions.js SELF_RULES). 화면에서는 고르기만 한다
--   REQUIRED        필수 포함항목: 견적금액 · 견적공수 · 실투입공수 · 투입원가가 있고 모든 원가 행에 인력 유형이 있음
--   EFFORT_REASON   공수 관리 원칙: 실투입공수가 견적공수와 같거나 넘으면 사유가 있음
--   COST_BASIS      원가 근거: 공수가 있는 원가 행에 원가단가가 있고 원가 산출 근거가 비어 있지 않음
--   MIN_MARGIN      최소 이익률: 인건비 대비 이익률 ≥ param(%)
--   PROFIT_POSITIVE 적자 아님: 예상 이익 ≥ 0
-- level — BLOCK: 통과해야 확인 · 저장 / WARN: 알리고 진행 여부를 묻는다
--
-- 이 파일은 한 번에 끝까지 실행한다. 다시 실행해도 결과는 같다. 개발 DB(test_01)에는 수동 적용한다.

CREATE TABLE IF NOT EXISTS `sq_self_checks` (
  `id`          int NOT NULL AUTO_INCREMENT,
  `code`        varchar(40)  NOT NULL,
  `title`       varchar(200) NOT NULL COMMENT '항목명',
  `description` varchar(500) DEFAULT NULL COMMENT '설명',
  `rule_key`    varchar(30)  NOT NULL COMMENT '검사 규칙',
  `param`       decimal(10,2) DEFAULT NULL COMMENT '기준값(최소 이익률 % 등)',
  `level`       varchar(10)  NOT NULL DEFAULT 'BLOCK' COMMENT 'BLOCK 차단 / WARN 경고',
  `active`      tinyint(1)   NOT NULL DEFAULT 1,
  `sort`        int          NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_self_check_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='수익성 확보 자가점검 항목';

INSERT INTO `sq_self_checks` (`code`,`title`,`description`,`rule_key`,`param`,`level`,`active`,`sort`) VALUES
 ('CHK_REQUIRED','결재상신 필수 포함항목 기재 완료','견적금액(셋업비/월사용료), 견적공수, 인력 유형별 실투입공수, 투입원가 누락 없음','REQUIRED',NULL,'BLOCK',1,1),
 ('CHK_EFFORT','공수 관리 원칙 준수 (동일·초과 시 사유 명시)','실투입공수 < 견적공수 유지 또는 견적공수와 동일·초과 시 사유 기재','EFFORT_REASON',NULL,'BLOCK',1,2),
 ('CHK_COST','원가 내역 및 산출 근거 타당성 검증','원가 내역 누락 및 산출 근거 미흡 시 결재반려 처리됨을 확인','COST_BASIS',NULL,'BLOCK',1,3),
 ('CHK_PROFIT','예상 이익 적자 아님','인건비 비용 − 총 투입원가 ≥ 0','PROFIT_POSITIVE',NULL,'WARN',1,4),
 ('CHK_MARGIN','최소 이익률 확보','인건비 대비 이익률이 기준값(%) 이상','MIN_MARGIN',20,'WARN',0,5)
ON DUPLICATE KEY UPDATE `code` = `code`;
