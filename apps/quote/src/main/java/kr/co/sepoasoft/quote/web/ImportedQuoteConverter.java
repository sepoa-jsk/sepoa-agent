package kr.co.sepoasoft.quote.web;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import kr.co.sepoasoft.quote.web.advice.ApiException;

/**
 * 가져온 견적(IM…)을 현재 구조(블록형)로 옮긴다(2026-12-20 사용자 요청).
 *
 * <p>인장시스템에서 가져온 견적은 머리(sq_quotes)와 날인 완료 견적서(sq_quote_files.kind = SEALED)뿐이다.
 * 보관한 견적서의 글자를 AI 엔진(quote.extract_items)이 읽어 돌려준 표를 블록(sq_quote_blocks) · 품목(sq_quote_items)으로 넣는다.
 * 화면의 '구성 변환' 과 일괄 변환 프로그램(tools/migrate/convert-imported.js)이 같은 메서드를 부른다.
 *
 * <ul>
 *   <li>한 건 = 트랜잭션 하나. AI 호출은 트랜잭션 밖에서 끝내고, 쓰기만 묶는다</li>
 *   <li>다시 돌려도 같다 — 이미 블록이 있으면 건드리지 않는다({@code force} 일 때만 지우고 다시 넣는다)</li>
 *   <li>금액은 견적서에 적힌 숫자만 옮긴다. 품목 합계 · 블록 소계 · 머리 금액이 서로 어긋나면 값을 맞추지 않고
 *       경고로 남긴다(메모의 {@code [변환 경고]} 줄) — 원본 견적서 미리보기와 견주어 사람이 확인한다</li>
 *   <li>스키마는 바꾸지 않는다</li>
 * </ul>
 */
@Component
public class ImportedQuoteConverter {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(ImportedQuoteConverter.class);
    /** 견적서에서 읽는 쪽 수 · 글자 수 — 금액 표는 대개 앞 몇 쪽에 있다. AI 엔진 입력 한도(40,000자)보다 작게 */
    static final int PAGES = 8;
    static final int MAX_CHARS = 36_000;
    static final String TAG_DONE = "[구성 변환]";
    static final String TAG_WARN = "[변환 경고]";

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final TransactionTemplate tx;
    private final String engineUrl;
    private final String engineToken;

    public ImportedQuoteConverter(JdbcTemplate jdbc, ObjectMapper json, PlatformTransactionManager txm,
            @Value("${AI_ENGINE_URL:http://127.0.0.1:8100}") String engineUrl,
            @Value("${AI_ENGINE_TOKEN:}") String engineToken) {
        this.jdbc = jdbc;
        this.json = json;
        this.tx = new TransactionTemplate(txm);
        this.engineUrl = engineUrl;
        this.engineToken = engineToken;
    }

    /** 가져온 견적 전체와 변환 상태 — 일괄 변환 프로그램이 대상을 고르는 데 쓴다 */
    public List<Map<String, Object>> targets() {
        return jdbc.queryForList("SELECT q.id, q.quote_no, q.customer_name, q.seal_no, q.onetime_total, q.monthly_total,"
                + " (SELECT COUNT(*) FROM sq_quote_files f WHERE f.quote_id = q.id AND f.kind = 'SEALED') AS files,"
                + " (SELECT COUNT(*) FROM sq_quote_blocks b WHERE b.quote_id = q.id) AS blocks"
                + " FROM sq_quotes q WHERE q.quote_no LIKE 'IM%' ORDER BY q.id");
    }

    /**
     * 한 건 변환. 돌려주는 값: {quoteId, quoteNo, action(CONVERTED · SAME), message, blocks, items, onetime, monthly, warnings[], model}.
     * 변환할 수 없는 건(견적서 없음 · 글자 없음 · 표를 읽지 못함)은 {@link ApiException} — 일괄 프로그램이 사유를 기록한다.
     */
    public Map<String, Object> convert(long quoteId, boolean force, String userEmail) throws Exception {
        List<Map<String, Object>> qs = jdbc.queryForList("SELECT quote_no, customer_name, memo, deployment, onetime_total, monthly_total FROM sq_quotes WHERE id = ?", quoteId);
        if (qs.isEmpty()) throw ApiException.notFound();
        Map<String, Object> q = qs.get(0);
        String quoteNo = String.valueOf(q.get("quote_no"));
        if (!quoteNo.startsWith("IM")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "NOT_IMPORTED", "인장시스템에서 가져온 견적만 변환할 수 있습니다.");
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("quoteId", quoteId);
        r.put("quoteNo", quoteNo);
        Integer have = jdbc.queryForObject("SELECT COUNT(*) FROM sq_quote_blocks WHERE quote_id = ?", Integer.class, quoteId);
        if (have != null && have > 0 && !force) {
            r.put("action", "SAME");
            r.put("message", "이미 변환한 견적입니다");
            r.put("blocks", have);
            return r;
        }
        List<Map<String, Object>> files = jdbc.queryForList("SELECT file_name, data FROM sq_quote_files WHERE quote_id = ? AND kind = 'SEALED' ORDER BY id LIMIT 1", quoteId);
        if (files.isEmpty()) throw new ApiException(HttpStatus.CONFLICT, "NO_FILE", "보관된 견적서가 없습니다.");
        String fileName = String.valueOf(files.get(0).get("file_name"));
        String text = SealSyncController.pdfText((byte[]) files.get(0).get("data"), PAGES, MAX_CHARS);
        if (text.isBlank()) throw new ApiException(HttpStatus.CONFLICT, "NO_TEXT", "견적서에서 글자를 읽지 못했습니다(스캔본이거나 PDF 가 아닙니다).");

        String memo = q.get("memo") == null ? "" : String.valueOf(q.get("memo"));
        java.util.regex.Matcher pm = java.util.regex.Pattern.compile("\\[견적용도\\]\\s*(.+)").matcher(memo);
        JsonNode node = callEngine(Map.of(
                "input", Map.of("text", text, "subject", pm.find() ? pm.group(1).trim() : "", "file_name", fileName),
                "context", Map.of("app", "quote", "user", userEmail == null ? "" : userEmail)));
        JsonNode out = node.path("output");
        if (!out.path("parsed").asBoolean(false)) throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_PARSE", "AI 가 견적서에서 항목을 읽지 못했습니다.");

        Plan plan = plan(out, num(q.get("onetime_total")), num(q.get("monthly_total")));
        if (plan.blocks.isEmpty()) throw new ApiException(HttpStatus.CONFLICT, "NO_ITEMS", "견적서에서 견적 구성 표를 읽지 못했습니다.");
        String model = node.path("usage").path("model").asText("");

        String customer = out.path("customer").asText("").trim();
        String solution = out.path("solution").asText("");
        String deployment = SealSyncController.DEPLOYMENT.getOrDefault(out.path("deployment").asText(""), "");
        Object curDep = q.get("deployment");
        if (deployment.isEmpty() && curDep != null) deployment = String.valueOf(curDep); // 앞서 채운 값은 지우지 않는다
        if (solution.isEmpty()) {
            List<String> cur = jdbc.queryForList("SELECT solution FROM sq_quote_sections WHERE quote_id = ? ORDER BY sort, id LIMIT 1", String.class, quoteId);
            if (!cur.isEmpty() && cur.get(0) != null) solution = cur.get(0);
        }
        if (solution.isEmpty()) plan.warnings.add("솔루션을 읽지 못했습니다");
        if (deployment.isEmpty()) plan.warnings.add("구축형태를 읽지 못했습니다");

        final String sol = solution, dep = deployment;
        final String newMemo = withTags(memo, LocalDate.now() + " · AI 가 원본 견적서에서 읽은 구성" + (model.isEmpty() ? "" : " · " + model), plan.warnings);
        Object curName = q.get("customer_name");
        final boolean setCustomer = (curName == null || String.valueOf(curName).isBlank()) && !customer.isEmpty();
        tx.executeWithoutResult(st -> write(quoteId, plan, sol, dep, newMemo, setCustomer ? customer : null));

        int items = plan.blocks.stream().mapToInt(b -> b.items.size()).sum();
        r.put("action", "CONVERTED");
        r.put("message", plan.warnings.isEmpty() ? "현재 구조로 옮겼습니다" : "옮겼습니다 — 확인할 점 " + plan.warnings.size() + "건");
        r.put("blocks", plan.blocks.size());
        r.put("items", items);
        r.put("solution", sol);
        r.put("deployment", dep);
        r.put("onetime", plan.onetime);
        r.put("monthly", plan.monthly);
        r.put("warnings", plan.warnings);
        r.put("model", model);
        log.info("imported quote converted quote={} blocks={} items={} onetime={} monthly={} warnings={}", quoteId, plan.blocks.size(), items, plan.onetime, plan.monthly, plan.warnings.size());
        return r;
    }

    private void write(long quoteId, Plan plan, String solution, String deployment, String memo, String customer) {
        // 견적 화면(단계 화면)은 줄 금액의 합 → 특별DC → 절사로 최종금액을 다시 셈한다. 원본의 최종금액이 그대로 나오도록
        //   절사는 끄고(round_unit 0), 줄 합과 최종금액이 다르면 그 차이를 특별DC '최종금액 지정'(TARGET)으로 적는다
        long oneRows = plan.blocks.stream().filter(b -> !b.recurring).flatMap(b -> b.items.stream()).mapToLong(Item::amount).sum();
        long monRows = plan.blocks.stream().filter(b -> b.recurring).flatMap(b -> b.items.stream()).mapToLong(Item::amount).sum();
        boolean oneDc = oneRows != plan.onetime, monDc = monRows != plan.monthly;
        jdbc.update("UPDATE sq_quotes SET deployment = ?, supply_amount = ?, discount_amount = ?, onetime_total = ?, vat_amount = ?, total_amount = ?,"
                + " monthly_total = ?, memo = ?, round_unit = 0, discount_type = ?, discount_value = ?, monthly_discount_type = ?, monthly_discount_value = ?"
                + " WHERE id = ?",
                deployment.isEmpty() ? null : deployment, plan.onetimeSub > 0 ? plan.onetimeSub : plan.onetime, Math.max(0, plan.onetimeSub - plan.onetime),
                plan.onetime, Math.round(plan.onetime * 0.1), plan.onetime + Math.round(plan.onetime * 0.1), plan.monthly, memo,
                oneDc ? "TARGET" : null, oneDc ? plan.onetime : 0, monDc ? "TARGET" : null, monDc ? plan.monthly : 0, quoteId);
        if (customer != null) jdbc.update("UPDATE sq_quotes SET customer_name = ? WHERE id = ?", customer, quoteId);
        // QuoteWriter.persistQuoteBlocks 와 같은 순서 — 블록 · 섹션을 지우고 우산 섹션 하나 아래에 다시 넣는다
        jdbc.update("DELETE FROM sq_quote_blocks WHERE quote_id = ?", quoteId);
        jdbc.update("DELETE FROM sq_quote_sections WHERE quote_id = ?", quoteId);
        jdbc.update("INSERT INTO sq_quote_sections (quote_id, solution, deployment, subtotal, sort) VALUES (?, ?, ?, ?, 0)",
                quoteId, solution, deployment, plan.onetimeSub + plan.monthlySub);
        long sectionId = jdbc.queryForObject("SELECT id FROM sq_quote_sections WHERE quote_id = ? ORDER BY id DESC LIMIT 1", Long.class, quoteId);
        for (int bi = 0; bi < plan.blocks.size(); bi++) {
            Block b = plan.blocks.get(bi);
            jdbc.update("INSERT INTO sq_quote_blocks (quote_id, section_id, block_code, title, subtotal, recurring, sort) VALUES (?,?,?,?,?,?,?)",
                    quoteId, sectionId, b.code, b.title, b.subtotal, b.recurring ? 1 : 0, bi);
            long blockId = jdbc.queryForObject("SELECT id FROM sq_quote_blocks WHERE quote_id = ? AND sort = ? ORDER BY id DESC LIMIT 1", Long.class, quoteId, bi);
            for (int i = 0; i < b.items.size(); i++) {
                Item it = b.items.get(i);
                jdbc.update("INSERT INTO sq_quote_items (section_id, block_id, block_code, category, name, spec, qty, unit, months,"
                        + " unit_price, base_price, proposed_price, amount, sort) VALUES (?,?,?,?,?,?,?,?,1,?,?,?,?,?)",
                        sectionId, blockId, b.code, it.category.isEmpty() ? null : it.category, it.name, it.spec.isEmpty() ? null : it.spec,
                        it.qty, it.unit.isEmpty() ? null : it.unit, it.proposed, it.base > 0 ? it.base : null, it.proposed, it.amount, i);
            }
        }
    }

    // ── 저장할 모양 만들기(순수 계산 — DB · AI 를 부르지 않는다) ─────────────────

    record Item(String category, String name, String spec, double qty, String unit, long base, long proposed, long amount) { }

    static final class Block {
        String code;
        String title;
        boolean recurring;
        long subtotal;
        final List<Item> items = new ArrayList<>();
    }

    static final class Plan {
        final List<Block> blocks = new ArrayList<>();
        final List<String> warnings = new ArrayList<>();
        long onetimeSub;
        long monthlySub;
        long onetime;
        long monthly;
    }

    static final Map<String, String> BLOCK_NAME = Map.of("SOLUTION", "솔루션 견적", "SETUP", "셋업비용", "LICENSE", "라이선스비용",
            "LABOR", "시스템 구축 견적(개발인건비)", "SERVICE", "서비스 이용료(월)", "MAINT", "유지보수", "DATASVC", "데이터서비스 월사용료");

    /** 월 단위 블록 — sq_blocks.recurring 과 같다 */
    static final java.util.Set<String> RECURRING = java.util.Set.of("SERVICE", "MAINT", "DATASVC");

    /**
     * AI 엔진 출력 → 저장할 블록 · 금액. {@code curOnetime} · {@code curMonthly} 는 견적 머리에 이미 있는 금액(앞서 '채우기' 로 넣은 값).
     *
     * <p>금액 규칙 — 줄 금액이 비었고 단가가 있으면 단가 × 수량. 블록 소계는 견적서의 소계가 있으면 그 값, 없으면 줄 금액의 합.
     * 최종 금액은 견적서의 금액, 없으면 머리의 금액, 그것도 없으면 소계의 합. 어긋나는 곳은 warnings 에 적는다.
     */
    static Plan plan(JsonNode out, long curOnetime, long curMonthly) {
        Plan p = new Plan();
        for (JsonNode bn : out.path("blocks")) {
            String code = bn.path("block_code").asText("");
            if (!BLOCK_NAME.containsKey(code)) continue;
            Block b = new Block();
            b.code = code;
            String title = bn.path("title").asText("").trim();
            b.title = title.isEmpty() ? BLOCK_NAME.get(code) : title;
            b.recurring = RECURRING.contains(code);
            long sum = 0;
            for (JsonNode in : bn.path("items")) {
                String name = in.path("name").asText("").trim();
                if (name.isEmpty()) continue;
                double qty = Math.max(0, in.path("qty").asDouble(0));
                long proposed = Math.max(0, in.path("proposed_price").asLong(0));
                long amount = Math.max(0, in.path("amount").asLong(0));
                // 수량이 빈 줄("-") — 금액이 있으면 1, 금액도 없으면 0 으로 둔다(없던 수량을 만들지 않는다)
                if (qty <= 0) qty = proposed > 0 || amount > 0 ? 1 : 0;
                if (amount == 0 && proposed > 0) amount = Math.round(proposed * qty);
                if (proposed == 0 && amount > 0 && qty > 0) proposed = Math.round(amount / qty);
                b.items.add(new Item(in.path("category").asText("").trim(), name, in.path("spec").asText("").trim(), qty,
                        in.path("unit").asText("").trim(), Math.max(0, in.path("base_price").asLong(0)), proposed, amount));
                sum += amount;
            }
            long stated = Math.max(0, bn.path("subtotal").asLong(0));
            b.subtotal = stated > 0 ? stated : sum;
            if (b.items.isEmpty() && b.subtotal == 0) continue; // 줄도 금액도 없는 표
            if (stated > 0 && sum != stated) p.warnings.add(b.title + " — 품목 합계 " + won(sum) + " 이 견적서 소계 " + won(stated) + " 와 다릅니다");
            if (b.recurring) p.monthlySub += b.subtotal;
            else p.onetimeSub += b.subtotal;
            p.blocks.add(b);
        }
        long docOnetime = Math.max(0, out.path("onetime_amount").asLong(0));
        long docMonthly = Math.max(0, out.path("monthly_amount").asLong(0));
        p.onetime = docOnetime > 0 ? docOnetime : curOnetime > 0 ? curOnetime : p.onetimeSub;
        p.monthly = docMonthly > 0 ? docMonthly : curMonthly > 0 ? curMonthly : p.monthlySub;
        if (p.onetime > p.onetimeSub) p.warnings.add("일시불 최종금액 " + won(p.onetime) + " 이 블록 소계 합 " + won(p.onetimeSub) + " 보다 큽니다 — 읽지 못한 표가 있을 수 있습니다");
        if (p.monthly > p.monthlySub) p.warnings.add("월 금액 " + won(p.monthly) + " 이 월 블록 소계 합 " + won(p.monthlySub) + " 보다 큽니다 — 읽지 못한 표가 있을 수 있습니다");
        return p;
    }

    /** 메모의 변환 표시 줄을 새로 쓴다 — 앞선 변환의 줄은 지우고 맨 끝에 붙인다. 경고는 한 줄에 ' / ' 로 잇는다 */
    static String withTags(String memo, String done, List<String> warnings) {
        StringBuilder sb = new StringBuilder();
        for (String line : (memo == null ? "" : memo).split("\n")) {
            if (line.startsWith(TAG_DONE) || line.startsWith(TAG_WARN) || line.isBlank()) continue;
            sb.append(line.stripTrailing()).append('\n');
        }
        sb.append(TAG_DONE).append(' ').append(done);
        if (!warnings.isEmpty()) sb.append('\n').append(TAG_WARN).append(' ').append(String.join(" / ", warnings));
        return sb.toString();
    }

    private static String won(long v) {
        return String.format("%,d", v);
    }

    private static long num(Object v) {
        return v instanceof Number n ? n.longValue() : 0;
    }

    private JsonNode callEngine(Map<String, Object> payload) throws Exception {
        if (engineToken == null || engineToken.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_NOT_CONFIGURED", "AI 엔진 설정(AI_ENGINE_TOKEN)이 없어 견적서를 읽을 수 없습니다.");
        }
        HttpResponse<String> res;
        try {
            // HTTP/1.1 고정 — uvicorn 은 JDK 기본(h2c 업그레이드) 요청의 본문을 받지 못한다(AiReviewController 와 같다)
            res = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(5)).build().send(
                    HttpRequest.newBuilder(URI.create(engineUrl + "/v1/tasks/quote.extract_items")).timeout(Duration.ofSeconds(120))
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
        return node;
    }
}
