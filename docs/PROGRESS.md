# 작업 기록 (PROGRESS)

> **작업을 시작할 때 이 문서를 먼저 읽는다.** 지금 상태, 최근에 한 일, 아직 열려 있는 일이 여기에 있다.
> 작업을 마치면 맨 위 "현재 상태"와 "열려 있는 일"을 고치고, 한 일을 날짜 구획으로 덧붙인다.
> 견적 Java 이식의 단계별 진행표(J0~J14)는 `apps/quote/docs/PROGRESS.md` 에 따로 있다 — 이 문서는 저장소 전체의 작업 기록이다.
> 확인하지 못한 것은 확인했다고 쓰지 않는다. "확인 못 함"으로 남긴다.

---

## 현재 상태 (2026-12-21 기준)

| 항목 | 상태 |
|---|---|
| 브랜치 | `main` 하나뿐이다(로컬 · 원격). 작업 브랜치 · 임시 보관(stash)은 모두 정리했다 |
| 업무 앱 | `apps/quote`(견적, Java, 3200, 주소 `/quote`) · `apps/blog`(블로그 콘솔 4317 + 하네스) |
| 플랫폼 | `platform/gateway`(8080) · `platform/ai-engine`(8100) · `platform/ports.json` |
| Node 견적앱 | 2026-12-21 삭제. `/quote` 는 Java 앱이 받는다. 옛 주소 `/quote2` 는 열리지 않는다 |
| 가격정책 | 전자구매 Public Cloud v1.4 (개발 DB 적용 완료, 반영 파일 V45~V47) |
| 운영 | **바뀐 것 없음.** 아래 "열려 있는 일" 1번 참조 |

Git 에 올라가지 않아 PC 마다 직접 두어야 하는 파일:
`apps/quote/.env` · `apps/blog/web-console/.env` · `platform/ai-engine/.env` · `apps/quote/docs/sample-quote.xlsx`.

---

## 열려 있는 일

### 결정 · 작업이 필요한 것

1. **운영 전환을 하지 않았다.** 저장소와 개발 환경만 `/quote` → Java 로 바꿨다. 운영 서버에서 Node 프로세스를 내리고
   `quote.war` 로 바꾸는 작업, 외부 Tomcat 배포 검증은 하지 않았다(`apps/quote/docs/README.md` 의 미확인 표).
   Node 앱에만 있던 기능이 Java 에 모두 있는지도 따로 대조하지 않았다.
2. **옛 주소 `/quote2`** 로 들어오는 요청을 새 주소로 넘겨 주는 처리가 없다. 필요하면 게이트웨이에 넣는다.
3. **전자구매 Sourcing 구간이 구글 시트와 다르다.** 시스템은 사용자 수 구간을 30명까지로 줄였는데(사용자 결정),
   시트 "전자구매 Public Cloud 가격정책"은 31~50명 구간과 "50명 초과 별도협의"가 그대로다. 시트를 고쳐야 맞는다.
4. **독립인프라 금액이 시스템 안에서 엇갈린다.** 품목은 S2C 60만 / S2P 80만, 정책 기본정보 표는 70만. 시트에는 없는 항목이라 어느 쪽이 맞는지 정해야 한다.
5. **발주 기준 '인원'** — 구성 질문의 발주 칸에 기준 선택 상자를 미리 두었다(지금은 '건수'만). 가격정책에 발주 인원 구간이 생기면 선택지를 더한다.
6. **가져온 견적 일괄 변환의 운영 실행.** `API_KEY` 가 `.env` 에 비어 있어 일괄 프로그램이 인증하지 못한다. 대량 · 동시 실행은 돌려 보지 않았다(건당 13~25초).

### 알려진 결함 · 한계

- 가져온 견적 변환은 AI 가 원본 PDF 를 읽은 값이다. 같은 양식인데 공급 형태를 다르게 읽은 사례(견적 168 SaaS / 176 Private Cloud)와
  구분 칸이 겹치거나 비는 사례가 있었다. 금액은 원본과 대조해 맞았다. 운영에서는 `--limit` 으로 몇 건 먼저 돌려 원본과 견준다.
- 서비스를 P2P 에서 Sourcing · S2C 로 바꾸면 저장되는 세부기능 끝 "(… 기준)" 줄에 발주 건수가 남을 수 있다(화면 표시는 고쳤다. 저장 문구는 예전 동작 그대로).
- Excel 견적서의 수량 칸은 "~10명 · 발주 ~500건" 한 줄이다(PDF · 미리보기만 두 줄로 고쳤다).
- 가져온 견적의 4단계(인력투입계획)에는 "결재요청을 누르세요" 라는 기존 안내문이 그대로 보인다.
- `apps/quote/tools/ops/dbdump.test.js` 는 개발 DB 계정에 임시 스키마(`test_01_dumpsrc`)를 만들 권한이 없어 실패한다. 코드 결함이 아니다.
- `QuoteRepositoryContractTest` 는 `DB_HOST` 환경변수가 있을 때만 돈다. 평소 `mvnw test` 에서는 건너뛴다.
- `apps/quote/.claude/launch.json` · `quote-tester.md` 의 경로는 `E:\Project\...` 로 고정이다. (집 PC 는 `E:` 가 `D:` 에 연결된 가상 드라이브라 동작한다.)

### 화면에서 확인하지 못한 것

- 경비정산 · 전자인장 견적의 구성 질문(체크 칸 칩 모양 · 둘째 줄 배치가 같이 적용된다) · 유지보수 견적의 선택 항목.
- 결재요청 상세내용 창: 입력칸 폭 제한과 견적공수 계산은 값으로만 확인했고 창을 직접 열어 보지 않았다.
- 블로그 콘솔이 옮긴 `.env` 의 pandoc 경로를 실제로 쓰는지(docx 올리기).

---

## 2026-12-20 ~ 12-21 작업

커밋: `d7ff82f` · `582e5d9` · `7026b2b` · `fb10caa` · `9abd301` · `12a880a` (모두 `main`, 푸시 완료).

### 1. 환경 정비

- 저장소 루트 `CLAUDE.md` 작성(구조 · 경계 규칙 · 명령 · 지킬 것).
- AI 엔진: `uv run pytest` 가 `app` 모듈을 못 찾던 것 수정(`pythonpath`), health 의 LLM 설정 판정에 `cli` 모드 반영.
- 폴더를 다른 드라이브로 옮긴 뒤에는 `platform/ai-engine` 에서 `uv sync --reinstall` 이 필요하다(`.venv` 가 옛 경로를 기억한다).

### 2. 인장시스템에서 가져온 견적(IM 번호)을 현재 구조로

- AI 엔진 작업 `quote.extract_items` — 원본 견적서 글자에서 블록 · 품목을 뽑는다.
- `ImportedQuoteConverter` — 뽑은 결과를 `sq_quote_blocks` · `sq_quote_items` 로 저장. 이미 변환한 건은 건너뛴다(`force` 로 다시).
  금액은 견적서 숫자만 옮기고, 어긋나면 맞추지 않고 메모의 `[변환 경고]` 줄로 남긴다.
  화면이 원본 금액을 그대로 계산해 내도록 절사 없음(`round_unit 0`) + 차액은 특별할인 '최종금액 지정'으로 저장한다. 수량이 "-" 인 줄은 수량 0.
- API: `GET /api/seal-sync/targets` · `POST /api/seal-sync/convert/{id}`(관리자 또는 API 키) · `GET /api/quotes/{id}/seal/original`(원본 PDF).
- 화면: 가져온 견적도 일반 견적과 같은 4단계 상세 화면으로 연다(읽기 전용). 아래에 원본 견적서 미리보기와 변환 경고를 붙인다.
  수정 · 복사 · 차수 추가 · PDF · Excel 은 없고, 관리자에게 "구성 다시 변환" 이 있다. 구성을 옮기기 전(블록 없음)에는 예전 상세 화면.
- 일괄 프로그램 `apps/quote/tools/migrate/convert-imported.js`(`--dry-run` · `--limit` · `--ids` · `--force` · `--numbers`). 결과는 `reports/*.jsonl`.

### 3. 전자구매 Public Cloud 가격정책

- 구글 시트(12/18 수정본)와 등록값을 항목별로 대조 — 기본요금 · 설치비 · 구간 · 옵션 · 기타가 모두 같았다.
- **V45** 모듈 이름 Easy → Poa(Poa Sourcing™ · Contract™ · Ordering™ · EV™ · Budget™ · QM™ · Inventory™). 정책 v1.3. 브랜드 `EasyPro™` 와 저장된 견적은 그대로.
- **V46** Sourcing 사용자 수 구간을 30명까지(31~40 · 41~50명 삭제). 정책 v1.4. S2C · S2P(1~50명) · 건수 구간 · P2P 발주 구간은 그대로.
- **V47** 템플릿 `EPRO_SAAS` 에서 독립인프라 · Poa-BiA · 커스터마이징을 기본 품목에서 뺐다(구성 질문의 부가 항목이 기본 해제).
- S2P 는 S2C 금액 + P2P(발주 월 건수) 금액 합산 — 바꾸지 않았다(사용자 확인).

### 4. 견적 화면

- **가격정책 > 가격 탭**: 구간표를 화면 폭에 맞춰 나란히, 값이 있는 표를 앞에. S2C 를 보면 Sourcing 사용자 수 구간과 P2P 발주 건수 구간이 같이 보인다. P2P 는 발주 건수 구간만.
- **구성 질문(전자구매)**: 요금 기준을 "소싱"(인원/건수 선택 + 숫자)과 "발주"(기준 선택 + 건수)로 나눠 위에서 넣는다. 아래 서비스 이용료 행은 기준을 글자로만 보인다.
  경비정산 · 전자인장은 예전 요금 기준 칸 그대로(경비정산은 사용자 수 · 카드 건수 중 낮은 요금).
- **부가 항목 · 내부 연계**: 체크 칸을 칩 모양으로, 늘 둘째 줄에 반씩.
- **결재요청 상세내용**: 견적공수 = 개발인건비 공수 + 단위가 M/M 인 품목 수량(퍼블릭 클라우드의 커스터마이징 · 내부시스템 연계가 빠져 늘 '초과'로 나오던 오류). 왼쪽 여러 줄 입력칸은 세로로만 늘어난다.
- **견적서 양식**(미리보기 · PDF 공용): 화면에서 A4 폭 종이 모양, 테두리는 내용이 짧아도 A4 한 장(272mm), 발주 건수는 수량 칸 둘째 줄, 그때 머리글은 "수량".
  실제 PDF 로 확인했다(2쪽, 빈 쪽 없음).

### 5. 저장소 정리

- `platform/restructure` 를 `main` 에 머지(빨리 감기) 후 푸시. 브랜치 `platform/restructure` · `refactor/restructure` · `appmod/...` 와 임시 보관 1개 삭제 — 모두 `main` 에 포함된 것을 확인하고 지웠다.
- 루트의 옛 폴더 삭제: `quote/` · `quote_automation/` · `blog-automation/` · `node_modules/` · `.github/`(appmod 도구 잔재). 블로그 `.env` 는 `apps/blog/web-console/` 로 옮겼다.
- **Node 견적앱 삭제 + `/quote` 를 Java 로(J9 전환)**:
  픽스처 → `apps/quote/src/test/fixtures`, 문서 → `apps/quote/docs`, 도메인 규칙 → `apps/quote/CLAUDE.md`, 참고 견적서 → `apps/quote/docs/reference-quotes`, `.env` → `apps/quote/.env`.
  Java 주소 `/quote2` → `/quote`(context-path · WAR 이름 · 화면 BASE), `ports.json` · 게이트웨이는 견적 항목 하나.
  Node 구현에 기대던 도구 6개(`compare-engines` · `compare-queries` · `extract-quote-fixtures` · `check/verify` · `db/initdb` · `db/forceseed`) 삭제.
- 이력 문서 `HANDOFF_J5-J9.md` · `PLATFORM_전환안내.md` 삭제.

### 검증 결과

| 대상 | 결과 |
|---|---|
| Java 전체 테스트(`mvnw test`) | 79건 통과. 실측 견적 회귀 20종은 옮긴 픽스처로 통과(기대값 변경 없음) |
| 게이트웨이 | 5건 통과 |
| 견적 화면 계산(`src/test/js`) | 16건 통과 |
| AI 엔진(`uv run pytest`) | 19건 통과 |
| 일괄 변환 도구 테스트 | 3건 통과 |
| 화면 | 게이트웨이 `/quote/` 로 로그인 · 목록 · 상세 확인. S2P 견적 미리보기와 PDF 확인 |

---

## 개발 DB(`test_01`)에 직접 적용한 변경

개발 DB 는 공용이다. Flyway 는 dev 에서 꺼져 있어 아래는 수동으로 적용했다(반영 파일과 같은 내용).

| 변경 | 내용 |
|---|---|
| V45 | `sq_price_items` 전자구매 SaaS 모듈 이름 8건 Easy → Poa, 정책 버전 v1.3 추가 |
| V46 | Sourcing 사용자 수 구간 2건(31~40 · 41~50명) 삭제, 품목 비고 수정, 정책 버전 v1.4 추가 |
| V47 | 템플릿 `EPRO_SAAS` 기본 품목 3건 삭제(`PRO_SAAS_INFRA_S2C` · `PRO_SAAS_BIA` · `PRO_SAAS_CUSTOM`) |
| 가져온 견적 변환 | 견적 168 · 174 · 175 · 176 에 블록 · 품목 저장, 머리의 절사 단위 · 특별할인 · 메모 갱신 |

가져온 견적 9건(168~176) 중 169 · 173 은 견적서가 아닌 문서라 변환되지 않고, 170 · 171 · 172 는 보관된 파일이 없다.
변경 전 값은 작업한 PC 의 임시 폴더에만 저장했다(다른 PC 에는 없다).

---

## 다른 PC 에서 이어서 할 때

1. `git pull origin main` (브랜치는 `main` 하나).
2. `.env` 세 개를 제자리에 둔다. 예전 위치 `apps/quote-legacy/.env` 를 쓰던 PC 는 `apps/quote/.env` 로 옮기고, 남은 `apps/quote-legacy` 폴더는 지운다.
3. `apps/quote/tools` · `apps/blog/web-console` 에서 `npm install`, `platform/ai-engine` 에서 `uv sync`.
4. `.\dev.ps1` → http://localhost:8080/ (견적은 `/quote/`).
