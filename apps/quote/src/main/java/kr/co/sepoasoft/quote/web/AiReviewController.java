package kr.co.sepoasoft.quote.web;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.http.HttpServletRequest;
import kr.co.sepoasoft.quote.web.advice.ApiException;
import kr.co.sepoasoft.quote.web.auth.Access;
import kr.co.sepoasoft.quote.web.auth.Access.Level;
import kr.co.sepoasoft.quote.web.auth.AccessInterceptor;
import kr.co.sepoasoft.quote.web.auth.SessionUser;

/**
 * [AI점검](2026-12-14 사용자 요청) — 상세설명 팝업이 규칙으로 판정한 자가점검 결과와 결재 상신용 보고내역을
 * 내부 AI 엔진(platform/ai-engine, 작업 {@code quote.review_report})에 넘겨 결재권자 관점의 검토 의견을 받는다.
 * 브라우저는 AI 엔진을 직접 부르지 않는다(엔진은 게이트웨이에 노출하지 않는다). 아무것도 저장하지 않는다.
 */
@RestController
@RequestMapping("/api/quotes/{id}/seal")
@Access(Level.LOGIN)
public class AiReviewController {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AiReviewController.class);

    private final ObjectMapper json;
    private final String engineUrl;
    private final String token;

    public AiReviewController(ObjectMapper json,
            @Value("${AI_ENGINE_URL:http://127.0.0.1:8100}") String engineUrl,
            @Value("${AI_ENGINE_TOKEN:}") String token) {
        this.json = json;
        this.engineUrl = engineUrl.replaceAll("/+$", "");
        this.token = token;
    }

    /** 본문 {report: 평문 보고내역, checks: [{title, ok, level, detail}]} → {opinion, model, stub} */
    @PostMapping("/ai-review")
    public Map<String, Object> review(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest req) {
        Map<String, Object> b = body == null ? Map.of() : body;
        String report = b.get("report") == null ? "" : String.valueOf(b.get("report")).trim();
        if (report.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "NO_REPORT", "보고내역이 비어 있습니다.");
        if (token.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_NOT_CONFIGURED",
                    "AI 엔진 설정(AI_ENGINE_TOKEN)이 없어 AI 의견을 받을 수 없습니다.");
        }
        SessionUser user = AccessInterceptor.currentUser(req);
        String requestId = "quote-" + id + "-" + UUID.randomUUID().toString().substring(0, 8);
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("report", report.length() > 20000 ? report.substring(0, 20000) : report);
        input.put("checks", b.get("checks") instanceof List<?> l ? l : List.of());
        Map<String, Object> payload = Map.of("input", input,
                "context", Map.of("app", "quote", "user", user == null || user.email() == null ? "" : user.email()));

        try {
            // HTTP/1.1 고정 — JDK 기본(HTTP/2 h2c 업그레이드)은 uvicorn 이 본문을 받지 못한다(422/502)
            HttpResponse<String> r = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(5)).build().send(
                    HttpRequest.newBuilder(URI.create(engineUrl + "/v1/tasks/quote.review_report"))
                            .timeout(Duration.ofSeconds(90))
                            .header("Content-Type", "application/json")
                            .header("X-Internal-Token", token)
                            .header("X-Request-Id", requestId)
                            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload), StandardCharsets.UTF_8))
                            .build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (r.statusCode() / 100 != 2) {
                JsonNode err;
                try { err = json.readTree(r.body() == null || r.body().isEmpty() ? "{}" : r.body()); } catch (Exception pe) { err = json.createObjectNode(); }
                final JsonNode res = err;
                log.warn("ai-review failed quote={} req={} http={} body={}", id, requestId, r.statusCode(), r.body());
                throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_HTTP",
                        "AI 엔진이 오류를 돌려주었습니다 (HTTP " + r.statusCode() + ")" + (res.hasNonNull("message") ? ": " + res.get("message").asText() : "."));
            }
            JsonNode res = json.readTree(r.body() == null || r.body().isEmpty() ? "{}" : r.body());
            JsonNode out = res.path("output");
            JsonNode usage = res.path("usage");
            // 비용(토큰)은 호출한 앱이 남긴다(ai-engine README) — 아직 표가 없어 로그로 남긴다
            log.info("ai-review quote={} req={} model={} in={} out={} ms={}", id, requestId, usage.path("model").asText(),
                    usage.path("inputTokens").asInt(), usage.path("outputTokens").asInt(), res.path("durationMs").asInt());
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("opinion", out.path("opinion").asText(""));
            o.put("stub", out.path("stub").asBoolean(false));
            o.put("model", usage.path("model").asText(""));
            return o;
        } catch (ApiException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_CONNECT", "AI 엔진에 연결하지 못했습니다.");
        } catch (Exception e) {
            log.warn("ai-review connect failed quote={} url={}", id, engineUrl, e);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_CONNECT",
                    "AI 엔진(" + engineUrl + ")에 연결하지 못했습니다. AI 엔진이 실행 중인지 확인하세요.");
        }
    }
}
