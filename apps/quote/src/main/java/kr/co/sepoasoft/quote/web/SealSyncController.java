package kr.co.sepoasoft.quote.web;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.http.HttpServletRequest;
import kr.co.sepoasoft.quote.web.advice.ApiException;
import kr.co.sepoasoft.quote.web.auth.Access;
import kr.co.sepoasoft.quote.web.auth.Access.Level;
import kr.co.sepoasoft.quote.web.auth.AccessInterceptor;
import kr.co.sepoasoft.quote.web.auth.AuthSettings;
import kr.co.sepoasoft.quote.web.auth.SessionUser;

/**
 * 전자인장시스템 데이터 가져오기 — 견적자동화 오픈 전 1회성 동기화(2026-12-19 사용자 요청).
 *
 * <p>인장시스템에는 목록 조회가 없다(명세 ver1.4: 날인요청 · 파일다운로드 · 상세조회 3종, 번호도 연속되지 않는다).
 * 그래서 날인신청번호(SM…)를 받아 한 건씩 상세조회(doDetail) · 파일다운로드(doDownload)로 가져온다.
 * <ul>
 *   <li>견적자동화에서 보낸 건(sq_quotes.seal_no 가 같은 견적) — 결재상태만 맞춘다. 완료(C)면 견적 상태를 발송으로, 날인 완료본을 첨부(SEALED)로 둔다</li>
 *   <li>인장시스템에만 있는 건 — 완료(C)인 것만 견적 목록에 '가져온 견적'으로 만든다(견적번호 IM + 날인신청번호 숫자, 금액 없음)</li>
 * </ul>
 * <p>고객사 — 상세조회는 사용처(제출처)를 주지 않는다. 통합관리대장의 사용처를 번호와 함께 받으면({customers:{번호:사용처}})
 * 가져온 견적의 고객사로 넣고, 고객사 마스터에 없으면 등록한다.
 * <p>금액 · 솔루션 · 구축형태 — 인장시스템은 주지 않는다. 보관한 날인 완료 견적서(PDF)의 글자를 AI 엔진(quote.extract_quote)이 읽어
 * 가져온 견적(IM…)의 빈 칸을 채운다({@code POST /fill/{quoteId}}). 한 건에 십몇 초 걸려 화면이 한 건씩 부른다.
 * 다시 돌려도 같은 결과다 — 이미 있는 번호는 새로 만들지 않고 상태 · 파일만 채운다. 스키마는 바꾸지 않는다.
 */
@RestController
@RequestMapping("/api/seal-sync")
@Access(Level.ADMIN)
public class SealSyncController {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(SealSyncController.class);
    /** 한 번 호출에 받는 번호 수 — 화면이 이만큼씩 나눠 부른다(진행 표시 · 요청 시간 제한) */
    static final int MAX_PER_CALL = 10;

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final String base; // …/SepoaAPI/ExternalReqSeal
    private final String engineUrl;
    private final String engineToken;
    private final ImportedQuoteConverter converter;
    private final AuthSettings auth;

    public SealSyncController(JdbcTemplate jdbc, ObjectMapper json, ImportedQuoteConverter converter, AuthSettings auth,
            @Value("${SEAL_API_URL:https://sepoa-seal-sp.sepoa.co.kr/SepoaAPI/ExternalReqSeal/doCreate}") String url,
            @Value("${AI_ENGINE_URL:http://127.0.0.1:8100}") String engineUrl,
            @Value("${AI_ENGINE_TOKEN:}") String engineToken) {
        this.engineUrl = engineUrl;
        this.engineToken = engineToken;
        this.converter = converter;
        this.auth = auth;
        this.jdbc = jdbc;
        this.json = json;
        this.base = url.replaceFirst("/doCreate$", "");
    }

    /**
     * 번호를 넣지 않고 돌릴 때의 대상 — 임시저장 · 결재 진행 건만. 완료(C) · 결재반려(R)는 뺀다(2026-12-24 사용자 요청).
     * 완료라도 아직 작성중인 견적은 한 번 더 넣는다 — 목록을 열 때 결재상태만 먼저 완료로 바뀌므로, 빼면 날인본 보관과 발송 처리를 못 한다
     */
    @GetMapping("/own")
    public Map<String, Object> own() {
        List<String> nos = jdbc.queryForList("SELECT seal_no FROM sq_quotes WHERE seal_no IS NOT NULL AND seal_no <> ''"
                + " AND (COALESCE(seal_status, '') NOT IN ('C', 'R') OR (seal_status = 'C' AND status = 'DRAFT'))"
                + " GROUP BY seal_no ORDER BY MIN(id)", String.class);
        return Map.of("numbers", nos);
    }

    // ── 일괄 프로그램도 부르는 경로 — 관리자 로그인 또는 X-API-Key(tools/migrate/convert-imported.js) ──────────
    //   운영 데이터는 건수가 많아 화면에서 한 건씩 누르지 않고 별도 프로그램이 돌린다(2026-12-20 사용자 요청).
    //   프로그램에는 로그인 세션이 없어 타시스템 연계와 같은 키로 받는다. 키가 없는 로그인 사용자는 관리자여야 한다.
    private void adminOrKey(HttpServletRequest req) {
        if (auth.matchesApiKey(req.getHeader("X-API-Key"))) return;
        SessionUser user = AccessInterceptor.currentUser(req);
        if (user == null || !user.isAdmin()) throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "관리자 권한이 필요합니다.");
    }

    /** 가져온 견적 전체와 변환 상태 → {targets:[{id, quote_no, customer_name, seal_no, files, blocks, …}]} */
    @GetMapping("/targets")
    @Access(Level.KEY_OR_LOGIN)
    public Map<String, Object> targets(HttpServletRequest req) {
        adminOrKey(req);
        return Map.of("targets", converter.targets());
    }

    /** 가져온 견적 한 건을 현재 구조(블록 · 품목)로 옮긴다. 이미 옮긴 건은 force=true 일 때만 다시 한다 */
    @PostMapping("/convert/{quoteId}")
    @Access(Level.KEY_OR_LOGIN)
    public Map<String, Object> convert(@PathVariable long quoteId, @RequestParam(defaultValue = "false") boolean force, HttpServletRequest req) throws Exception {
        adminOrKey(req);
        SessionUser user = AccessInterceptor.currentUser(req);
        return converter.convert(quoteId, force, user == null ? "batch" : user.email());
    }

    /** {numbers:[SM…], customers:{SM…: 사용처}} → {results:[{no, action, message, quoteId, quoteNo, status, statusName, file}]} */
    @PostMapping
    @Access(Level.KEY_OR_LOGIN)
    public Map<String, Object> sync(@RequestBody(required = false) Map<String, Object> body, HttpServletRequest req) {
        adminOrKey(req);
        Set<String> nos = new LinkedHashSet<>();
        Object raw = body == null ? null : body.get("numbers");
        if (raw instanceof List<?> list) for (Object o : list) addNo(nos, o);
        else addNo(nos, raw);
        if (nos.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING", "날인신청번호가 없습니다.");
        if (nos.size() > MAX_PER_CALL) throw new ApiException(HttpStatus.BAD_REQUEST, "TOO_MANY", "한 번에 " + MAX_PER_CALL + "건까지 보낼 수 있습니다.");
        SessionUser user = AccessInterceptor.currentUser(req);
        Map<String, String> customers = new LinkedHashMap<>();
        if (body.get("customers") instanceof Map<?, ?> cm) {
            for (Map.Entry<?, ?> e : cm.entrySet()) {
                String v = e.getValue() == null ? "" : String.valueOf(e.getValue()).trim();
                if (!v.isEmpty()) customers.put(String.valueOf(e.getKey()).trim().toUpperCase(), v.length() > 150 ? v.substring(0, 150) : v);
            }
        }
        List<Map<String, Object>> results = new ArrayList<>();
        for (String no : nos) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("no", no);
            try {
                one(no, r, user, customers.get(no));
            } catch (Exception e) {
                log.warn("seal sync failed no={}: {}", no, e.toString());
                r.put("action", "ERROR");
                r.put("message", e.getMessage() == null ? "가져오지 못했습니다" : e.getMessage());
            }
            results.add(r);
        }
        return Map.of("results", results);
    }

    static final Map<String, String> DEPLOYMENT = Map.of("ONPREM", "ONPREM_LUMP", "SAAS", "SAAS", "PCLOUD", "PCLOUD");

    /** 가져온 견적(IM…)의 빈 칸 채우기 — 보관한 견적서 PDF 를 AI 엔진이 읽어 고객사 · 솔루션 · 구축형태 · 금액을 넣는다 */
    @PostMapping("/fill/{quoteId}")
    public Map<String, Object> fill(@PathVariable long quoteId, HttpServletRequest req) throws Exception {
        List<Map<String, Object>> qs = jdbc.queryForList("SELECT quote_no, customer_name, memo FROM sq_quotes WHERE id = ?", quoteId);
        if (qs.isEmpty()) throw ApiException.notFound();
        Map<String, Object> q = qs.get(0);
        if (!String.valueOf(q.get("quote_no")).startsWith("IM")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "NOT_IMPORTED", "인장시스템에서 가져온 견적만 채울 수 있습니다.");
        }
        List<Map<String, Object>> files = jdbc.queryForList("SELECT file_name, data FROM sq_quote_files WHERE quote_id = ? AND kind = 'SEALED' ORDER BY id LIMIT 1", quoteId);
        if (files.isEmpty()) throw new ApiException(HttpStatus.CONFLICT, "NO_FILE", "보관된 견적서가 없습니다.");
        String fileName = String.valueOf(files.get(0).get("file_name"));
        String text = pdfText((byte[]) files.get(0).get("data"));
        if (text.isBlank()) throw new ApiException(HttpStatus.CONFLICT, "NO_TEXT", "견적서에서 글자를 읽지 못했습니다(스캔본이거나 PDF 가 아닙니다).");
        if (engineToken == null || engineToken.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_NOT_CONFIGURED", "AI 엔진 설정(AI_ENGINE_TOKEN)이 없어 견적서를 읽을 수 없습니다.");
        }
        String memo = q.get("memo") == null ? "" : String.valueOf(q.get("memo"));
        java.util.regex.Matcher pm = java.util.regex.Pattern.compile("\\[견적용도\\]\\s*(.+)").matcher(memo);
        SessionUser user = AccessInterceptor.currentUser(req);
        Map<String, Object> payload = Map.of(
                "input", Map.of("text", text, "subject", pm.find() ? pm.group(1).trim() : "", "file_name", fileName),
                "context", Map.of("app", "quote", "user", user == null || user.email() == null ? "" : user.email()));
        HttpResponse<String> res;
        try {
            // HTTP/1.1 고정 — uvicorn 은 JDK 기본(h2c 업그레이드) 요청의 본문을 받지 못한다(AiReviewController 와 같다)
            res = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(5)).build().send(
                    HttpRequest.newBuilder(URI.create(engineUrl + "/v1/tasks/quote.extract_quote")).timeout(Duration.ofSeconds(120))
                            .header("Content-Type", "application/json").header("X-Internal-Token", engineToken)
                            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload), StandardCharsets.UTF_8)).build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_CONNECT", "AI 엔진에 연결하지 못했습니다.");
        } catch (java.io.IOException e) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_CONNECT", "AI 엔진에 연결하지 못했습니다.");
        }
        JsonNode node = json.readTree(res.body() == null || res.body().isBlank() ? "{}" : res.body());
        if (res.statusCode() / 100 != 2) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_HTTP", "AI 엔진이 오류를 돌려주었습니다" + (node.hasNonNull("message") ? ": " + node.get("message").asText() : "."));
        }
        JsonNode out = node.path("output");
        if (!out.path("parsed").asBoolean(false)) throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_PARSE", "AI 가 견적서에서 항목을 읽지 못했습니다.");

        String customer = out.path("customer").asText("").trim();
        String solution = out.path("solution").asText("");
        String deployment = DEPLOYMENT.getOrDefault(out.path("deployment").asText(""), "");
        long onetime = Math.max(0, out.path("onetime_amount").asLong(0));
        long monthly = Math.max(0, out.path("monthly_amount").asLong(0));
        long vat = Math.round(onetime * 0.1);
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("quoteNo", q.get("quote_no"));
        // 고객사 — 대장의 사용처로 이미 넣었으면 그대로 둔다
        Object cur = q.get("customer_name");
        if ((cur == null || String.valueOf(cur).isBlank()) && !customer.isEmpty()) {
            jdbc.update("UPDATE sq_quotes SET customer_name = ? WHERE id = ?", customer, quoteId);
            r.put("customer", customer + (ensureCustomer(customer) ? " (고객사 신규 등록)" : ""));
        } else {
            r.put("customer", cur == null ? "" : String.valueOf(cur));
        }
        jdbc.update("UPDATE sq_quotes SET deployment = ?, supply_amount = ?, onetime_total = ?, vat_amount = ?, total_amount = ?, monthly_total = ? WHERE id = ?",
                deployment.isEmpty() ? null : deployment, onetime, onetime, vat, onetime + vat, monthly, quoteId);
        // 솔루션은 견적 구성(sq_quote_sections)의 첫 줄에서 읽는다 — 가져온 견적은 한 줄만 둔다
        if (!solution.isEmpty()) {
            jdbc.update("DELETE FROM sq_quote_sections WHERE quote_id = ?", quoteId);
            jdbc.update("INSERT INTO sq_quote_sections (quote_id, solution, deployment, subtotal, sort) VALUES (?, ?, ?, ?, 0)", quoteId, solution, deployment, onetime);
        }
        r.put("solution", solution);
        r.put("deployment", deployment);
        r.put("onetime", onetime);
        r.put("monthly", monthly);
        r.put("model", node.path("usage").path("model").asText(""));
        log.info("seal sync fill quote={} solution={} deployment={} onetime={} monthly={}", quoteId, solution, deployment, onetime, monthly);
        return r;
    }

    /** 견적서 글자 — PDF 면 앞 3쪽, zip 이면 안의 첫 PDF. 읽지 못하면 빈 문자열 */
    static String pdfText(byte[] data) {
        return pdfText(data, 3, 12_000);
    }

    /** 보관한 날인 완료본에서 PDF 하나 — PDF 면 그대로, zip 이면 안의 첫 PDF. 없으면 null */
    static byte[] firstPdf(byte[] data) {
        return pdfOf(data, null);
    }

    /**
     * 날인 완료본에서 이 견적의 PDF — zip 이면 이름에 견적번호가 든 파일(복수안은 안마다 한 파일).
     * 그런 파일이 없으면 첫 PDF. 다만 다른 견적번호(QT…)의 파일이면 남의 안을 보여 주지 않도록 null
     */
    static byte[] pdfOf(byte[] data, String quoteNo) {
        if (data == null || data.length < 5) return null;
        if (data[0] != 'P' || data[1] != 'K') return data[0] == '%' && data[1] == 'P' && data[2] == 'D' && data[3] == 'F' ? data : null;
        try (java.util.zip.ZipInputStream zin = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(data), java.nio.charset.Charset.forName("MS949"))) {
            byte[] first = null;
            for (java.util.zip.ZipEntry e = zin.getNextEntry(); e != null; e = zin.getNextEntry()) {
                if (e.isDirectory() || !e.getName().toLowerCase().endsWith(".pdf")) continue;
                if (quoteNo == null || e.getName().contains(quoteNo)) return zin.readAllBytes();
                if (first == null && !e.getName().matches(".*QT\\d{8}_\\d+.*")) first = zin.readAllBytes();
            }
            return first;
        } catch (Exception e) {
            log.warn("seal sync zip not read: {}", e.toString());
        }
        return null;
    }

    /** 견적서 글자 — 앞 {@code pages} 쪽, {@code maxChars} 자까지 */
    static String pdfText(byte[] data, int pages, int maxChars) {
        if (data == null || data.length < 5) return "";
        try {
            if (data[0] == 'P' && data[1] == 'K') {
                byte[] pdf = firstPdf(data);
                return pdf == null ? "" : pdfText(pdf, pages, maxChars);
            }
            try (org.apache.pdfbox.pdmodel.PDDocument doc = org.apache.pdfbox.Loader.loadPDF(data)) {
                org.apache.pdfbox.text.PDFTextStripper st = new org.apache.pdfbox.text.PDFTextStripper();
                st.setEndPage(pages);
                String t = st.getText(doc).trim();
                return t.length() > maxChars ? t.substring(0, maxChars) : t;
            }
        } catch (Exception e) {
            log.warn("seal sync pdf text failed: {}", e.toString());
            return "";
        }
    }

    private static void addNo(Set<String> out, Object o) {
        if (o == null) return;
        for (String s : String.valueOf(o).split("[\\s,;]+")) {
            String no = s.trim().toUpperCase();
            if (no.matches("SMR?[0-9]{6,}")) out.add(no); // SM…(신규) · SMR…(예전 번호 — 통합관리대장의 2025년 건)
        }
    }

    private void one(String no, Map<String, Object> r, SessionUser user, String customer) throws Exception {
        JsonNode doc = detail(no);
        if (doc == null) {
            r.put("action", "NOT_FOUND");
            r.put("message", "인장시스템에 없는 번호입니다");
            return;
        }
        String status = doc.path("SM_STATUS").asText("");
        r.put("status", status);
        r.put("statusName", SealController.SEAL_STATUS.getOrDefault(status, status));
        r.put("subject", doc.path("SUBJECT").asText(""));
        boolean done = "C".equals(status);

        List<Map<String, Object>> found = jdbc.queryForList("SELECT id, quote_no, status, seal_status, customer_name FROM sq_quotes WHERE seal_no = ? ORDER BY id LIMIT 1", no);
        long quoteId;
        if (!found.isEmpty()) {
            // 견적자동화에서 보낸 건(또는 앞서 가져온 건) — 결재상태만 맞춘다
            Map<String, Object> q = found.get(0);
            quoteId = ((Number) q.get("id")).longValue();
            r.put("quoteNo", q.get("quote_no"));
            boolean changed = !status.equals(String.valueOf(q.get("seal_status")));
            if (changed) jdbc.update("UPDATE sq_quotes SET seal_status = ? WHERE seal_no = ?", status, no); // 복수안은 같은 번호를 함께 쓴다
            // 날인이 끝났으면 작성중인 견적을 발송으로
            if (done && jdbc.update("UPDATE sq_quotes SET status = 'SENT' WHERE seal_no = ? AND status = 'DRAFT'", no) > 0) changed = true;
            // 가져온 견적(IM…)의 고객사가 비어 있으면 대장의 사용처로 채운다. 견적자동화에서 만든 견적의 고객사는 건드리지 않는다
            Object curName = q.get("customer_name");
            if (customer != null && String.valueOf(q.get("quote_no")).startsWith("IM") && (curName == null || String.valueOf(curName).isBlank())) {
                jdbc.update("UPDATE sq_quotes SET customer_name = ? WHERE id = ?", customer, quoteId);
                r.put("customer", customer + (ensureCustomer(customer) ? " (고객사 신규 등록)" : ""));
                changed = true;
            }
            r.put("action", changed ? "UPDATED" : "SAME");
            r.put("message", changed ? (r.containsKey("customer") ? "고객사를 입력했습니다" : "결재상태를 갱신했습니다") : "변경된 내용이 없습니다");
        } else if (!done) {
            r.put("action", "SKIPPED");
            r.put("message", "완료 건이 아니어서 가져오지 않았습니다");
            return;
        } else if (!"견적서".equals(doc.path("USE_SUBJECT").asText(""))) {
            // 견적 목록에는 견적서 날인만 가져온다(계약서 · 재직증명서 등은 견적이 아니다)
            r.put("action", "SKIPPED");
            r.put("message", "날인용도가 견적서가 아니어서 가져오지 않았습니다 (" + doc.path("USE_SUBJECT").asText("") + ")");
            return;
        } else {
            // 인장시스템에만 있는 완료 건 — 견적 목록에 '가져온 견적'으로 만든다
            String digits = no.replaceFirst("^SMR?", "");
            String quoteNo = "IM" + digits;
            String date = "20" + digits.substring(0, 2) + "-" + digits.substring(2, 4) + "-" + digits.substring(4, 6);
            String apply = doc.path("APPLY_TYPE").asText("");
            String re = doc.path("RE_FLAG").asText("");
            String memo = "[견적용도] " + doc.path("SUBJECT").asText("") + "\n[인장 가져오기] 신청자 " + doc.path("REQUEST_USER_NAME").asText("")
                    + " ( " + doc.path("REQUEST_USER_ID").asText("") + " ) · " + SealController.APPLY_NAME.getOrDefault(apply, apply)
                    + " · " + SealController.RE_NAME.getOrDefault(re, re) + " · " + doc.path("USE_SUBJECT").asText("")
                    + " · 첨부 연계번호 " + doc.path("ATTACH_NUMBER").asText("-");
            Long owner = userOf(doc.path("REQUEST_USER_ID").asText(""));
            if (owner == null && user != null) owner = user.id();
            jdbc.update("INSERT INTO sq_quotes (quote_no, quote_date, customer_name, status, memo, created_by, seal_no, seal_status) VALUES (?, ?, ?, 'SENT', ?, ?, ?, ?)",
                    quoteNo, date, customer, memo, owner, no, status);
            if (customer != null) r.put("customer", customer + (ensureCustomer(customer) ? " (고객사 신규 등록)" : ""));
            quoteId = jdbc.queryForObject("SELECT id FROM sq_quotes WHERE quote_no = ?", Long.class, quoteNo);
            r.put("quoteNo", quoteNo);
            r.put("action", "CREATED");
            r.put("message", "견적 목록에 가져왔습니다");
        }
        r.put("quoteId", quoteId);
        if (done) r.put("file", saveFile(quoteId, no, user));
    }

    /** 고객사 마스터에 없으면 등록한다(이름은 빈칸을 빼고 견준다 — 고객사 빠른 등록과 같은 규칙). 새로 등록했으면 true */
    private boolean ensureCustomer(String name) {
        try {
            Integer have = jdbc.queryForObject("SELECT COUNT(*) FROM sq_mst_customer WHERE REPLACE(name, ' ', '') = ? AND active <> 0", Integer.class, name.replace(" ", ""));
            if (have != null && have > 0) return false;
            Long max = jdbc.queryForObject("SELECT MAX(CAST(SUBSTRING(code, 2) AS UNSIGNED)) FROM sq_mst_customer WHERE code REGEXP '^C[0-9]+$'", Long.class);
            jdbc.update("INSERT INTO sq_mst_customer (code, name, note) VALUES (?, ?, ?)", String.format("C%04d", (max == null ? 0 : max) + 1), name, "전자인장시스템 통합관리대장에서 가져옴");
            return true;
        } catch (Exception e) {
            log.warn("seal sync customer not registered name={}: {}", name, e.toString());
            return false;
        }
    }

    /** 신청자 ID(메일 @ 앞) → 견적앱 사용자 */
    private Long userOf(String id) {
        if (id == null || id.isBlank()) return null;
        List<Long> ids = jdbc.queryForList("SELECT id FROM sq_users WHERE LOWER(SUBSTRING_INDEX(email, '@', 1)) = LOWER(?) ORDER BY id LIMIT 1", Long.class, id.trim());
        return ids.isEmpty() ? null : ids.get(0);
    }

    /** 날인 완료본을 견적 첨부(kind = SEALED)로 둔다. 이미 있으면 그대로. 돌려주는 값: 파일 이름 · '이미 있음' · 못 받은 사유 */
    private String saveFile(long quoteId, String no, SessionUser user) {
        try {
            Integer have = jdbc.queryForObject("SELECT COUNT(*) FROM sq_quote_files WHERE quote_id = ? AND kind = 'SEALED'", Integer.class, quoteId);
            if (have != null && have > 0) return "이미 있음";
            HttpResponse<byte[]> res = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build().send(
                    HttpRequest.newBuilder(URI.create(base + "/doDownload?smNumber=" + URLEncoder.encode(no, StandardCharsets.UTF_8)))
                            .timeout(Duration.ofSeconds(60)).GET().build(),
                    HttpResponse.BodyHandlers.ofByteArray());
            byte[] data = res.body() == null ? new byte[0] : res.body();
            String type = res.headers().firstValue("Content-Type").orElse("");
            if (res.statusCode() / 100 != 2 || data.length == 0 || type.contains("json") || data[0] == '{') return "파일을 받지 못했습니다";
            boolean zip = data.length > 1 && data[0] == 'P' && data[1] == 'K';
            // 빈 zip(끝 표시 22바이트뿐) — 인장시스템에 날인 문서가 없는 건이다. 보관하지 않는다
            if (zip && data.length <= 22) return "인장시스템에 날인 문서가 없습니다";
            String name = SealController.fileName(res.headers().firstValue("Content-Disposition").orElse(""));
            if (name.isBlank()) name = no + "_날인완료." + (zip ? "zip" : "pdf");
            jdbc.update("INSERT INTO sq_quote_files (quote_id, kind, file_name, content_type, size, data, uploaded_by) VALUES (?, 'SEALED', ?, ?, ?, ?, ?)",
                    quoteId, name, zip ? "application/zip" : "application/pdf", data.length, data, user == null ? null : user.id());
            return name;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return "파일을 받지 못했습니다";
        } catch (Exception e) {
            log.warn("seal sync file failed quote={} no={}: {}", quoteId, no, e.toString());
            return "파일을 받지 못했습니다";
        }
    }

    /** 상세조회 한 건 — 없는 번호면 null. 인장시스템에 닿지 않으면 예외 */
    private JsonNode detail(String no) throws Exception {
        HttpResponse<String> res;
        try {
            res = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build().send(
                    HttpRequest.newBuilder(URI.create(base + "/doDetail?smNumber=" + URLEncoder.encode(no, StandardCharsets.UTF_8)))
                            .timeout(Duration.ofSeconds(15)).header("Accept", "application/json").GET().build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("인장시스템에 연결하지 못했습니다");
        } catch (java.io.IOException e) {
            throw new IllegalStateException("인장시스템에 연결하지 못했습니다");
        }
        JsonNode node = json.readTree(res.body() == null || res.body().isBlank() ? "{}" : res.body());
        JsonNode doc = node.path("result").path(0);
        if (res.statusCode() / 100 != 2) throw new IllegalStateException("인장시스템 응답 오류 (" + res.statusCode() + ")");
        if (!node.path("flag").asBoolean(false) || doc.path("SM_STATUS").asText("").isBlank()) return null;
        return doc;
    }
}
