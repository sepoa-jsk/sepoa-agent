package kr.co.sepoasoft.quote.web;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.http.HttpServletRequest;
import kr.co.sepoasoft.quote.web.advice.ApiException;
import kr.co.sepoasoft.quote.web.auth.Access;
import kr.co.sepoasoft.quote.web.auth.Access.Level;
import kr.co.sepoasoft.quote.web.auth.AccessInterceptor;
import kr.co.sepoasoft.quote.web.auth.SessionUser;
import kr.co.sepoasoft.quote.web.support.Rows;

/**
 * 내부 AI 엔진(platform/ai-engine) 호출. 브라우저는 AI 엔진을 직접 부르지 않는다(엔진은 게이트웨이에 노출하지 않는다).
 * <ul>
 * <li>{@code POST /api/quotes/{id}/seal/ai-review} — [AI점검] 검토 의견(작업 {@code quote.review_report}, 2026-12-14)</li>
 * <li>{@code POST /api/quotes/{id}/seal/ai-verify} — 결재요청 전 AI 검증(작업 {@code quote.verify_checks}, 2026-12-16).
 *     기준정보 'AI 검증 항목'(sq_ai_checks, V42)의 사용 중 항목 · 프롬프트로 보고내역을 항목별로 판정한다</li>
 * <li>{@code POST /api/ai-checks/test} — 관리 화면에서 고친 프롬프트를 저장 전에 견적 하나로 시험(관리자)</li>
 * </ul>
 * 아무것도 저장하지 않는다. 사용량(토큰)은 로그로 남긴다.
 */
@RestController
@Access(Level.LOGIN)
public class AiReviewController {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AiReviewController.class);

    private final ObjectMapper json;
    private final Rows db;
    private final String engineUrl;
    private final String token;

    public AiReviewController(ObjectMapper json, Rows db,
            @Value("${AI_ENGINE_URL:http://127.0.0.1:8100}") String engineUrl,
            @Value("${AI_ENGINE_TOKEN:}") String token) {
        this.json = json;
        this.db = db;
        this.engineUrl = engineUrl.replaceAll("/+$", "");
        this.token = token;
    }

    /** 본문 {report: 평문 보고내역, checks: [{title, ok, level, detail}]} → {opinion, model, stub} */
    @PostMapping("/api/quotes/{id}/seal/ai-review")
    public Map<String, Object> review(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest req) {
        Map<String, Object> b = body == null ? Map.of() : body;
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("report", report(b.get("report")));
        input.put("checks", b.get("checks") instanceof List<?> l ? l : List.of());
        JsonNode[] res = call("quote.review_report", input, "quote-" + id, req);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("opinion", res[0].path("opinion").asText(""));
        o.put("stub", res[0].path("stub").asBoolean(false));
        o.put("model", res[1].path("model").asText(""));
        return o;
    }

    /**
     * 결재요청 전 AI 검증 — 본문 {report, checks(규칙 판정), ids(복수안이면 묶을 견적)} → {results: [{code, title, level, ok, reason, judged}], stub, model}.
     * 사용 중인 항목 중 공통(solution 비움)과 이 견적 솔루션 항목만 쓴다. 항목이 없으면 results 는 빈 목록.
     */
    @PostMapping("/api/quotes/{id}/seal/ai-verify")
    public Map<String, Object> verify(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest req) {
        Map<String, Object> b = body == null ? Map.of() : body;
        if (db.first("SELECT id FROM sq_quotes WHERE id = ?", id) == null) throw ApiException.notFound();
        // 솔루션은 견적 섹션에 있다(한 견적에 여러 솔루션이면 그 솔루션 항목 모두)
        //   두 표의 정렬 규칙(collation)이 달라 SQL 로 비교하지 않고 여기서 거른다
        java.util.Set<String> sols = new java.util.HashSet<>();
        //   복수안은 ids(묶을 견적 전체)의 솔루션을 모두 본다 — 통합 상세의견 하나를 한 번에 검증한다
        List<Object> ids = new ArrayList<>(List.of(id));
        if (b.get("ids") instanceof List<?> l) for (Object o : l) if (o instanceof Number n) ids.add(n.longValue());
        for (Map<String, Object> s : db.query("SELECT DISTINCT solution FROM sq_quote_sections WHERE quote_id IN (" + kr.co.sepoasoft.quote.web.support.Rows.placeholders(ids.size()) + ")", ids.toArray())) {
            if (s.get("solution") != null) sols.add(String.valueOf(s.get("solution")));
        }
        List<Map<String, Object>> items = new ArrayList<>();
        for (Map<String, Object> r : db.query("SELECT code, title, prompt, level, solution FROM sq_ai_checks WHERE active = 1 ORDER BY sort, id")) {
            String sol = r.get("solution") == null ? "" : String.valueOf(r.get("solution")).trim();
            if (sol.isEmpty() || sols.contains(sol)) items.add(item(r));
        }
        return verifyWith(id, report(b.get("report")), b.get("checks"), items, req);
    }

    /** 관리 화면 [시험 실행] — 본문 {quoteId, items: [{code, title, prompt, level}]}. 보고내역은 그 견적에 저장된 상세설명 */
    @PostMapping("/api/ai-checks/test")
    @Access(Level.ADMIN)
    public Map<String, Object> test(@RequestBody(required = false) Map<String, Object> body, HttpServletRequest req) {
        Map<String, Object> b = body == null ? Map.of() : body;
        long id;
        try { id = Long.parseLong(String.valueOf(b.get("quoteId")).trim()); }
        catch (NumberFormatException e) { throw new ApiException(HttpStatus.BAD_REQUEST, "NO_QUOTE", "시험할 견적 번호(ID)를 입력하세요."); }
        Map<String, Object> q = db.first("SELECT id, quote_no, seal_detail FROM sq_quotes WHERE id = ?", id);
        if (q == null) throw new ApiException(HttpStatus.NOT_FOUND, "NO_QUOTE", "견적을 찾지 못했습니다: " + id);
        String detail = "";
        try {
            Object s = q.get("seal_detail");
            if (s != null && String.valueOf(s).trim().startsWith("{")) detail = String.valueOf(json.readTree(String.valueOf(s)).path("detail").asText(""));
            else if (s != null) detail = String.valueOf(s);
        } catch (Exception e) { /* 읽을 수 없는 값 */ }
        String text = htmlToText(detail);
        if (text.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "NO_REPORT",
                    "이 견적에는 저장된 상세설명(보고내역)이 없습니다. 견적의 [상세설명]에서 먼저 저장하세요.");
        }
        List<Map<String, Object>> items = new ArrayList<>();
        if (b.get("items") instanceof List<?> l) for (Object o : l) if (o instanceof Map<?, ?> m) {
            @SuppressWarnings("unchecked") Map<String, Object> mm = (Map<String, Object>) m;
            items.add(item(mm));
        }
        if (items.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "NO_ITEMS", "시험할 항목이 없습니다.");
        Map<String, Object> out = verifyWith(id, text, List.of(), items, req);
        out.put("quoteNo", q.get("quote_no"));
        out.put("report", text);
        return out;
    }

    private Map<String, Object> verifyWith(long id, String report, Object ruleChecks, List<Map<String, Object>> items,
            HttpServletRequest req) {
        Map<String, Object> o = new LinkedHashMap<>();
        if (items.isEmpty()) {
            o.put("results", List.of());
            o.put("stub", false);
            o.put("model", "");
            return o;
        }
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("report", report);
        input.put("rule_checks", ruleChecks instanceof List<?> l ? l : List.of());
        input.put("items", items);
        JsonNode[] res = call("quote.verify_checks", input, "quote-" + id, req);
        o.put("results", json.convertValue(res[0].path("results"), List.class));
        o.put("stub", res[0].path("stub").asBoolean(false));
        o.put("model", res[1].path("model").asText(""));
        return o;
    }

    private static Map<String, Object> item(Map<String, Object> r) {
        Map<String, Object> it = new LinkedHashMap<>();
        it.put("code", String.valueOf(r.get("code") == null ? "" : r.get("code")).trim());
        it.put("title", String.valueOf(r.get("title") == null ? "" : r.get("title")).trim());
        it.put("prompt", String.valueOf(r.get("prompt") == null ? "" : r.get("prompt")).trim());
        it.put("level", "WARN".equals(r.get("level")) ? "WARN" : "BLOCK");
        if (((String) it.get("code")).isEmpty() || ((String) it.get("prompt")).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_ITEM", "검증 항목의 코드 · 프롬프트는 비울 수 없습니다.");
        }
        return it;
    }

    private static String report(Object v) {
        String r = v == null ? "" : String.valueOf(v).trim();
        if (r.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "NO_REPORT", "보고내역이 비어 있습니다.");
        return r.length() > 20000 ? r.substring(0, 20000) : r;
    }

    /** 상세설명 HTML → 평문(줄 단위) */
    static String htmlToText(String html) {
        String s = html == null ? "" : html;
        s = s.replaceAll("(?i)<br\\s*/?>", "\n").replaceAll("(?i)</(div|p|li|tr|h\\d)>", "\n").replaceAll("<[^>]+>", "");
        s = s.replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'").replace("&amp;", "&");
        StringBuilder out = new StringBuilder();
        for (String line : s.split("\n")) if (!line.isBlank()) out.append(line.trim()).append('\n');
        return out.toString().trim();
    }

    /** AI 엔진 작업 호출 → [output, usage]. 실패는 502(연결 · 엔진 오류) / 503(설정 없음) */
    private JsonNode[] call(String task, Map<String, Object> input, String tag, HttpServletRequest req) {
        if (token.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_NOT_CONFIGURED",
                    "AI 엔진 설정(AI_ENGINE_TOKEN)이 없어 AI 검증을 할 수 없습니다.");
        }
        SessionUser user = AccessInterceptor.currentUser(req);
        String requestId = tag + "-" + UUID.randomUUID().toString().substring(0, 8);
        Map<String, Object> payload = Map.of("input", input,
                "context", Map.of("app", "quote", "user", user == null || user.email() == null ? "" : user.email()));
        try {
            // HTTP/1.1 고정 — JDK 기본(HTTP/2 h2c 업그레이드)은 uvicorn 이 본문을 받지 못한다(422/502)
            HttpResponse<String> r = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(5)).build().send(
                    HttpRequest.newBuilder(URI.create(engineUrl + "/v1/tasks/" + task))
                            .timeout(Duration.ofSeconds(120))
                            .header("Content-Type", "application/json")
                            .header("X-Internal-Token", token)
                            .header("X-Request-Id", requestId)
                            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload), StandardCharsets.UTF_8))
                            .build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (r.statusCode() / 100 != 2) {
                log.warn("ai {} failed req={} http={} body={}", task, requestId, r.statusCode(), r.body());
                JsonNode err;
                try { err = json.readTree(r.body() == null || r.body().isEmpty() ? "{}" : r.body()); } catch (Exception pe) { err = json.createObjectNode(); }
                throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_HTTP",
                        "AI 엔진이 오류를 돌려주었습니다 (HTTP " + r.statusCode() + ")" + (err.hasNonNull("message") ? ": " + err.get("message").asText() : "."));
            }
            JsonNode res = json.readTree(r.body() == null || r.body().isEmpty() ? "{}" : r.body());
            JsonNode usage = res.path("usage");
            // 비용(토큰)은 호출한 앱이 남긴다(ai-engine README) — 아직 표가 없어 로그로 남긴다
            log.info("ai {} req={} model={} in={} out={} ms={}", task, requestId, usage.path("model").asText(),
                    usage.path("inputTokens").asInt(), usage.path("outputTokens").asInt(), res.path("durationMs").asInt());
            return new JsonNode[] { res.path("output"), usage };
        } catch (ApiException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_CONNECT", "AI 엔진에 연결하지 못했습니다.");
        } catch (Exception e) {
            log.warn("ai {} connect failed url={}", task, engineUrl, e);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_CONNECT",
                    "AI 엔진(" + engineUrl + ")에 연결하지 못했습니다. AI 엔진이 실행 중인지 확인하세요.");
        }
    }
}
