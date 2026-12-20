# apps/quote (견적 Java) — 문서 안내

> 2026-12-21 Node 견적앱(`apps/quote-legacy`)을 지우고 `/quote` 주소를 이 Java 앱으로 넘겼다(J9 전환).
> 그때 견적 문서 정본을 `apps/quote-legacy/docs/` 에서 이 폴더로 옮겼다.
> 아래 문서 본문과 PROGRESS.md 의 과거 기록에는 옛 경로(`quote/`, `quote_automation/`, `apps/quote-legacy/`)와
> Node 명령(`npm test` 등)이 그대로 남아 있다. 기록으로 읽고, 현재 경로는 이 표를 따른다.

| 문서 | 경로 | 내용 |
|---|---|---|
| 견적 도메인 규칙 | `../CLAUDE.md` | 계산 규약 · 회귀 방어선 · 금지 규약. Node 시절 문서라 경로는 옛 것이다 |
| Java 이식 실행계획 | `WBS-java.md` | J0~J14 단계와 DoD |
| 개편 설계 | `WBS.md` | 설계·요구사항. J10~J14 가 참조하는 구 STEP 4~8 설계 |
| 진행 상태 | `PROGRESS.md` | 진행표 · 반출 목록 · 환경변수 매핑표 · 이슈 로그 · 결정 기록 |
| 발견 결함 이력 | `LESSONS.md` | Node 개발 중 결함과 성격. Java 에서 반복하지 않기 위한 문서 |
| API 명세 | `API-spec.md` | 오류 응답 형태 · 오류 코드 문구 |
| 엔진 계약 | `ENGINE-CONTRACT.md` | 계산 엔진 입출력 계약 |
| UI 정본 | `ui-mockup.html` | 화면 구조·간격·컴포넌트 기준(`:root` 토큰) |
| 기준선 | `baseline-pdf/` · `baseline-schema.sql` · `baseline-rowcount.md` | 실측 회귀 방어선과 이식 시작 시점의 스키마 · 행수 |
| 참고 견적서 | `reference-quotes/` | 실측 견적서 원본 PDF(전자인장 5종 · 무전표 · 전자구매). 회귀 테스트 숫자의 근거 |
| 옛 기록 | `archive/` | Node 시절 계획서 · 프롬프트 · 마이그레이션 이력(`node-migrations.md`) |

실측 픽스처 정본은 `../src/test/fixtures/` 다(Maven 이 테스트 리소스로 복사한다).

---

## 이 프로젝트

| 항목 | 값 |
|---|---|
| Spring Boot | 3.5.x (pom 에 직접 고정) |
| Java | 17 |
| 빌드 | Maven Wrapper — `./mvnw`. Maven 별도 설치 불필요 |
| 패키징 | `war`, `finalName=quote` → 외부 Tomcat 에서 `/quote` |

### 기동

```bash
cd apps/quote
./mvnw spring-boot:run              # 내장 Tomcat, dev 프로파일
curl http://localhost:3200/quote/api/health
```

접속 정보는 `application-*.yml` 에 없다. dev 프로파일이 `apps/quote/.env` 를 properties 로
읽고, 없으면 OS 환경변수를 쓴다(`.env.example` 참고). 매핑 근거는 `PROGRESS.md` 의 환경변수 표다.

### 빌드와 WAR 검증

```bash
./mvnw clean package
jar tf target/quote.war | grep 'WEB-INF/lib/tomcat-embed'   # 결과가 없어야 정상
```

**`tomcat-embed-*` 가 WAR 안에 들어가면 외부 Tomcat 에서 뜨지 않는다.**
`spring-boot-starter-tomcat` 의 `provided` 스코프가 풀린 것이므로 `pom.xml` 을 확인한다.
WAR 는 정상 생성되고 오류도 없이 배포만 실패하는 유형이라, 빌드마다 이 확인을 거친다.

---

## 운영 배포 전 확인이 필요한 것 (미확인)

| 항목 | 왜 필요한가 |
|---|---|
| 사내 Jenkins 의 Tomcat 배포 방식 | Manager API / SCP+webapps / SSH+restart 중 무엇인지에 따라 `Jenkinsfile` 이 달라진다 |
| 서버 앞단 httpd·nginx 유무 | 있으면 `forward-headers-strategy` 외에 프록시 경로·헤더 설정이 추가로 필요하다 |
| 외부 Tomcat 버전 | Boot 3.5 는 Tomcat 10.1(Jakarta EE 9+) 기준이다. Tomcat 9 이면 `javax.*` 문제로 뜨지 않는다 |
| 운영의 Node 앱(`/quote`, 3100) 중지와 주소 전환 | 저장소에서는 Node 앱을 지웠다. 운영 서버에서 Node 프로세스를 내리고 `/quote` 를 `quote.war` 로 바꾸는 작업은 따로 해야 한다 |

검증은 내장 Tomcat 으로만 했다. **외부 Tomcat WAR 배포 검증은 아직 하지 않았다.**
