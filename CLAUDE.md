# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 이 저장소

세포아소프트 사내 업무 플랫폼. **업무 시스템은 Java(Spring Boot), AI 판단·생성은 Python AI 엔진**으로 나누고, 업무가 늘 때마다 `apps/` 에 하나씩 더한다.

> 상위 폴더 `D:\Project\CLAUDE.md` (동희산업 DevSRM)는 **다른 프로젝트 규칙**이다. 품번·목표가·목업 규칙 등은 이 저장소에 적용하지 않는다.

**작업을 시작할 때 `docs/PROGRESS.md` 를 먼저 읽는다.** 지금 상태 · 최근에 한 일 · 열려 있는 일이 거기에 있다. 작업을 마치면 그 문서의 "현재 상태" · "열려 있는 일"을 고치고 한 일을 날짜 구획으로 덧붙인다. 확인하지 못한 것은 "확인 못 함"으로 적는다.

정본 문서 — 구조를 바꾸는 작업 전에 먼저 읽는다.

| 문서 | 내용 |
|---|---|
| `docs/PROGRESS.md` | **작업 기록.** 현재 상태 · 열려 있는 일 · 날짜별 작업 내용 · 개발 DB 에 직접 적용한 변경. 매 작업의 시작과 끝에 본다 |
| `docs/ARCHITECTURE.md` | 전체 구조, Java/Python 경계 규칙, 스택 표준, 결정 기록. 구조 결정은 이 문서를 먼저 고친다 |
| `docs/STANDARDS.md` | 업무 앱 계약(경로·health·인증 헤더·DB·오류 형식), 새 업무 추가 절차 |
| `docs/ROADMAP.md` | 단계별 계획 (기반 → 견적 → 블로그 → 일일업무 → 공통 인증) |
| `platform/ports.json` | 업무 목록·포트·경로·기동 명령의 **단일 출처**. 게이트웨이와 `dev.ps1` 이 이 파일만 읽는다 |
| `apps/quote/CLAUDE.md` | 견적 도메인 규칙(계산 규약·회귀 방어선·금지 규약). 견적 작업 시 필수. Node 앱 시절에 쓴 문서라 Node 경로(`src/…`, `npm test`)가 남아 있다 — 규칙만 따른다 |
| `apps/quote/docs/` | 견적 WBS(`WBS-java.md`)·`PROGRESS.md`·`LESSONS.md`·`API-spec.md`·UI 정본(`ui-mockup.html`)·참고 견적서(`reference-quotes/`) |
| `apps/blog/backend/CLAUDE.md` | 블로그 하네스 규칙 |

위 문서 중 일부(ARCHITECTURE 6장, `apps/quote/docs/` 의 WBS · PROGRESS)는 2026-10 시점 기록이라 Java 이식 진행 상태가 실제 코드보다 뒤처져 있다. 현재 상태는 `git log` 와 코드로 확인한다.

## 구성 요소

```
브라우저 → platform/gateway :8080 (경로 프록시, 의존성 0, Node 내장 http)
             ├ /quote   → apps/quote        :3200  Spring Boot, context-path /quote
             └ /blog    → apps/blog/web-console :4317  Node 콘솔 → `claude -p` 로 apps/blog/backend 하네스 실행
           Java 업무 앱 → platform/ai-engine :8100 (FastAPI, X-Internal-Token, 게이트웨이 비노출) → Anthropic
공용 MariaDB — 테이블 접두어: sq_ 견적 · bl_ 블로그 · dw_ 일일업무 · pf_ 플랫폼 공통
```

경계 규칙 (어기면 Python 쪽에 업무 시스템이 다시 자란다):

- AI 엔진에는 화면·로그인·업무 테이블이 없고 DB 에 쓰지 않는다. 필요한 데이터는 요청에 담아 보낸다.
- 브라우저는 AI 엔진을 직접 부르지 않는다. 모델 호출은 AI 엔진 안에서만 한다(Java 에서 Anthropic API 직접 호출 금지).
- 업무 앱끼리 코드를 참조하지 않는다. 공유가 필요하면 `platform/` 으로 올린다. 다른 업무의 테이블에 쓰지 않는다.
- 업무 앱은 자기 경로 아래에서만 동작한다. 화면의 API·정적 자원은 상대 경로로 쓰고 `/api/...` 루트 절대경로를 하드코딩하지 않는다.
- 오류 응답은 `{ error: 영문코드, message: 한국어, requestId }`. 실패를 200 + 빈 값으로 감추지 않는다.

### apps/quote (견적 Java)

- Java 17 · Spring Boot 3.5 · Maven Wrapper · JdbcTemplate · Flyway. 패키지 `kr.co.sepoasoft.quote` — `domain/pricing`(계산 엔진) · `domain/quote` · `web`(컨트롤러, PDF·Excel·메일, 인장시스템 연계, AI 검토) · `config`.
- 화면은 `src/main/resources/static/` 의 바닐라 ES 모듈(빌드 도구 없음). 프론트만 바꿨으면 `.\mvnw.cmd -q resources:resources` 로 실행 중 서버에 반영한다.
- 접속 정보는 yml 에 없다. dev 프로파일이 `apps/quote/.env` 를 읽는다. `DB_*` 에는 기본값이 없어 값이 없으면 기동이 실패한다(의도된 동작).
- **Flyway 는 dev 에서 꺼져 있다**(`enabled: false`). 스키마 변경은 `src/main/resources/db/migration/V{n}__*.sql` 을 새 번호로 추가하고, 공유 개발 DB 에는 수동 승인 후 적용한다. 기존 파일은 수정하지 않는다.
- 실측 픽스처 정본은 `apps/quote/src/test/fixtures/` 한 곳이며 Maven 이 테스트 리소스로 복사한다.
- `apps/quote/tools/` 는 DB 점검·대조 스크립트(Node). `check/` 는 조회 전용, `db/`·`ops/` 일부는 데이터를 변경하므로 백업 후에만 실행한다.
- 코드 변경 후 커밋 전 검증은 `apps/quote/.claude/agents/quote-tester.md` 절차를 따른다. 화면 테스트 계정은 `apps/quote/.claude/test-accounts.md`, 저장이 필요하면 수신처가 `[TEST]` 로 시작하는 새 견적에서만 한다.

### platform/ai-engine

- 작업 하나 = pydantic 입력 모델 + 처리 함수. `app/tasks/<업무>.py` 에서 `register(Task(...))`, ID 는 `<업무>.<동작>`. 호출은 `POST /v1/tasks/{id}`, 목록·스키마는 `GET /v1/tasks`.
- 모델 호출은 반드시 `app/llm.py` 의 `complete()` 를 거친다. `LLM_MODE` = `stub`(고정 응답, 테스트용) / `anthropic` / `cli`(테스트 기간용, 로그인된 `claude -p` 호출).
- 사용량(토큰)은 응답으로 돌려주고, 비용 기록은 호출한 업무 앱이 자기 DB 에 남긴다.
- 호출 계약과 오류 코드는 `platform/ai-engine/README.md`.

## 명령 (Windows PowerShell)

```powershell
.\dev.ps1                      # ports.json 의 활성 업무 + AI 엔진 + 게이트웨이를 각각 새 창으로 기동 → http://localhost:8080/
.\dev.ps1 -Only quote          # 일부만 (게이트웨이는 항상 기동)
.\dev.ps1 -List                # 목록만
```

| 대상 | 실행 | 테스트 | 테스트 하나만 |
|---|---|---|---|
| `apps/quote` | `.\mvnw.cmd spring-boot:run` | `.\mvnw.cmd test` (DB 환경변수 필요) | `.\mvnw.cmd test -Dtest=MeasuredQuoteFixtureTest` |
| `apps/quote` 화면 계산 | — | `node --test "src/test/js/*.test.mjs"` | `node --test src/test/js/band.test.mjs` |
| `platform/gateway` | `node server.js` | `npm test` | — |
| `platform/ai-engine` | `uv run uvicorn app.main:app --port 8100 --reload` | `uv run pytest` | `uv run pytest -k <이름>` |
| `apps/blog/web-console` | `npm start` | — | — |

최초 준비: `apps/quote/tools`, `apps/blog/web-console` 에서 `npm install`, `platform/ai-engine` 에서 `uv sync; copy .env.example .env`. JDK 는 17.

- 개발 DB(`devmariadb.sepoa.co.kr`)는 사내망 주소다. 사내망·VPN 밖에서는 견적 서버(3200)가 뜨기는 하지만 `/api/health` 가 `db: DOWN`(500)이고, DB 가 필요한 테스트(`mvnw test`, `tools/ops/dbdump.test.js`)는 접속 시간 초과로 실패한다. 코드 결함으로 오인하지 않는다.
- 저장소 폴더를 다른 드라이브로 복사했으면 `platform/ai-engine` 에서 `uv sync --reinstall` 을 한 번 돌린다. `.venv` 의 실행 파일이 옛 경로를 기억해 `uv trampoline failed` 로 죽는다.
- `apps/quote/.claude/launch.json` 과 `quote-tester.md` 의 경로는 `E:\Project\...` 로 고정돼 있다. 다른 위치의 체크아웃에서는 그대로 쓰지 못한다.

## 반드시 지킬 것

- **실측 견적 회귀 테스트(픽스처 20종)는 깨뜨리지 않는다. 통과시키려고 기대값을 고치지 않는다.** 숫자가 달라지면 원본 PDF 와 대조하고 확인을 받는다.
- 견적 계산 순서는 고정: 블록 소계 합 → 특별DC → 십만단위 절사 → VAT 별도. 일시불과 월(recurring)은 분리하고 월 금액은 절사하지 않는다.
- 저장된 견적은 스냅샷이다. 임금단가·가격정책이 바뀌어도 기존 견적 값이 변하면 안 된다.
- 개발 DB(`test_01`)는 Node 앱과 공유한다. 조건 없는 `UPDATE`·`DELETE`, 자동 마이그레이션 실행 금지.
- JDK 업그레이드 도구(appmod)는 실행하지 않는다 — 미커밋 파일 소실 사고 전례가 있다.
- 화면: SingleSuite 토큰(Primary `#0747A6`, Pretendard 13px, Lucide 16px, radius 3px, ERP 고밀도). 정본은 `apps/quote/docs/ui-mockup.html` 의 `:root`. 금액에 `₩` 기호 금지(단위는 컬럼 헤더), 그리드 내 이모지 금지, Excel 내보내기 버튼 금지, 배지형 건수 표시 금지.
- 새 업무 추가는 `docs/STANDARDS.md` 6장 절차 — `apps/quote` 를 템플릿으로 복사하고 `ports.json`·포트표·README 를 함께 갱신한다.

## 커밋

- 이모지 금지, 한글 본문. 이동(rename)과 로직 수정을 같은 커밋에 섞지 않는다.
- `docs/STANDARDS.md` 는 `feat(quote): ...` 형식을 규정하지만, 최근 이력은 `견적앱: ...` · `AI 엔진: ...` 처럼 영역 이름을 앞에 두고 ` · ` 로 항목을 잇는 형식을 쓴다. 최근 이력의 형식을 따른다.
- 저장소가 public 이다(견적 정가·고객사 실명 포함). 요청 없이는 push 하지 않는다.

## 루트의 옛 폴더

`quote/`, `quote_automation/`, `blog-automation/` 은 플랫폼 재구성(`apps/` 이동) 전 경로에 남은 미추적 잔재(`.env`, `node_modules`, `target` 등)다. 코드 정본은 `apps/` 아래이며 이 폴더들에서 작업하지 않는다.
