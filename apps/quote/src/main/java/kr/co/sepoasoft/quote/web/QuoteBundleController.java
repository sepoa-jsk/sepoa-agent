package kr.co.sepoasoft.quote.web;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import kr.co.sepoasoft.quote.web.advice.ApiException;
import kr.co.sepoasoft.quote.web.auth.Access;
import kr.co.sepoasoft.quote.web.auth.Access.Level;
import kr.co.sepoasoft.quote.web.support.Rows;

/** {@code /api/quotes/{id}/bundle} — 복수안 묶음 조회 · 저장 · 합본 PDF. 규칙은 {@link QuoteBundle} */
@RestController
@RequestMapping("/api/quotes/{id}/bundle")
@Access(Level.LOGIN)
public class QuoteBundleController {

    private final QuoteBundle bundle;
    private final Rows db;

    public QuoteBundleController(QuoteBundle bundle, Rows db) {
        this.bundle = bundle;
        this.db = db;
    }

    /** 묶음의 안 목록. 묶이지 않은 견적이면 자기 하나만 */
    @GetMapping
    public Map<String, Object> get(@PathVariable long id) {
        List<Map<String, Object>> quotes = bundle.members(id);
        if (quotes.isEmpty()) throw ApiException.notFound();
        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < quotes.size(); i++) {
            Map<String, Object> q = quotes.get(i);
            Map<String, Object> m = new LinkedHashMap<>();
            for (String k : List.of("id", "quote_no", "revision", "customer_name", "quote_type", "deployment", "solution",
                    "onetime_total", "monthly_total", "status")) m.put(k, q.get(k));
            m.put("label", QuoteBundle.label(i, q));
            m.put("sealed", Rows.truthy(q.get("seal_no")) || Rows.truthy(q.get("seal_link")));
            out.add(m);
        }
        return Map.of("members", out);
    }

    /** 본문 {ids:[…]} — 안 순서. 두 건보다 적으면 묶음을 푼다 */
    @PutMapping
    public Map<String, Object> save(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body) {
        bundle.save(id, idsOf(body));
        return get(id);
    }

    /** 본문 {ids:[…]} — 묶을 수 있는지만 본다. 안 되면 저장할 때와 같은 오류를 준다 */
    @PostMapping("/check")
    public Map<String, Object> check(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body) {
        bundle.validate(id, new ArrayList<>(new java.util.LinkedHashSet<>(idsOf(body))));
        return Map.of("ok", true);
    }

    private static List<Long> idsOf(Map<String, Object> body) {
        if (body == null || !(body.get("ids") instanceof List<?> raw)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING", "복수안으로 구성할 견적을 선택하세요.");
        }
        List<Long> ids = new ArrayList<>();
        for (Object o : raw) {
            if (!(o instanceof Number n)) throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_VALUE", "견적 번호가 올바르지 않습니다.");
            ids.add(n.longValue());
        }
        return ids;
    }

    /** 합본 PDF — 미리보기와 내려받기가 같은 파일을 쓴다 */
    @GetMapping("/pdf")
    public ResponseEntity<byte[]> pdf(@PathVariable long id) {
        List<Map<String, Object>> quotes = bundle.members(id);
        if (quotes.isEmpty()) throw ApiException.notFound();
        byte[] body = bundle.render(quotes);
        String name = QuoteBundle.fileBase(quotes) + ".pdf";
        String ascii = String.valueOf(quotes.get(0).get("quote_no")).replaceAll("[^A-Za-z0-9_.-]", "") + ".pdf";
        return ResponseEntity.ok()
                .header("Content-Type", "application/pdf")
                .header("Content-Disposition", "attachment; filename=\"" + ascii + "\"; filename*=UTF-8''"
                        + java.net.URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20"))
                .body(body);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> sealDetail(Rows db, Map<String, Object> q) {
        return db.safeJson(q.get("seal_detail")) instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    /** 결재 한 건에 실을 통합 상세의견이 지금 묶음 · 지금 금액으로 저장돼 있지 않으면 그 사유. 문제없으면 null */
    static String detailProblem(Rows db, List<Map<String, Object>> quotes) {
        List<String> ids = quotes.stream().map(q -> String.valueOf(q.get("id"))).toList();
        Object first = sealDetail(db, quotes.get(0)).get("detail");
        for (Map<String, Object> q : quotes) {
            Map<String, Object> d = sealDetail(db, q);
            List<String> saved = d.get("bundle") instanceof List<?> l ? l.stream().map(String::valueOf).toList() : List.of();
            if (!Rows.truthy(d.get("detail")) || !ids.equals(saved) || !d.get("detail").equals(first)) {
                return q.get("quote_no") + ": 통합 상세의견이 저장되지 않았습니다";
            }
            if (!(d.get("amounts") instanceof Map<?, ?> a) || !same(a.get("onetime"), q.get("onetime_total")) || !same(a.get("monthly"), q.get("monthly_total"))) {
                return q.get("quote_no") + ": 상세의견을 저장한 뒤 견적 금액이 바뀌었습니다";
            }
        }
        return null;
    }

    private static boolean same(Object a, Object b) {
        try {
            return new java.math.BigDecimal(String.valueOf(a)).compareTo(new java.math.BigDecimal(String.valueOf(b))) == 0;
        } catch (NumberFormatException e) {
            return false;
        }
    }
}
