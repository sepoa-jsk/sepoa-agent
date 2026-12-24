package kr.co.sepoasoft.quote.web;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.multipdf.PDFMergerUtility;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import kr.co.sepoasoft.quote.web.advice.ApiException;
import kr.co.sepoasoft.quote.web.support.Rows;

/**
 * 복수안 견적 묶음(V48, 2026-12-22 사용자 요청) — 견적은 안마다 따로 만들고, 묶은 안을 결재 한 건으로 올린다.
 * 인장시스템에는 안마다 견적서 PDF 를 따로 올리고(2026-12-24 사용자 요청), 미리보기 · 내려받기 · 메일은 한 파일로 합친다.
 * 견적 금액은 합산하지 않는다(안끼리는 택일이다).
 */
@Component
public class QuoteBundle {

    /** 한 묶음의 안 수 한도 */
    static final int MAX = 5;

    private static final Map<String, String> DEP = Map.of("ONPREM_LUMP", "온프레미스 일시불", "ONPREM_INSTALL", "온프레미스 분납",
            "ONPREM", "온프레미스", "SAAS", "퍼블릭 클라우드", "PCLOUD", "프라이빗 클라우드");

    private final Rows db;
    private final QuoteLoader loader;
    private final QuoteHtml html;
    private final QuotePdf pdf;

    public QuoteBundle(Rows db, QuoteLoader loader, QuoteHtml html, QuotePdf pdf) {
        this.db = db;
        this.loader = loader;
        this.html = html;
        this.pdf = pdf;
    }

    // 묶음 칸(V48)이 있는지 — 한 번 있으면 기억한다(없을 때는 매번 다시 본다: 적용하면 재시작 없이 켜진다)
    private volatile boolean ready;

    boolean ready() {
        if (ready) return true;
        Map<String, Object> r = db.first("SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE()"
                + " AND table_name = 'sq_quotes' AND column_name = 'bundle_no'");
        return ready = r != null && r.get("n") instanceof Number n && n.longValue() > 0;
    }

    /** 이 견적이 든 묶음의 견적 id — 안 순서. 묶이지 않았으면 자기 하나, 없는 견적이면 빈 목록 */
    List<Long> memberIds(long id) {
        if (!ready()) return db.first("SELECT id FROM sq_quotes WHERE id = ?", id) == null ? List.of() : List.of(id);
        Map<String, Object> q = db.first("SELECT id, bundle_id FROM sq_quotes WHERE id = ?", id);
        if (q == null) return List.of();
        if (q.get("bundle_id") == null) return List.of(id);
        return db.query("SELECT id FROM sq_quotes WHERE bundle_id = ? ORDER BY bundle_no, id", q.get("bundle_id"))
                .stream().map(r -> ((Number) r.get("id")).longValue()).toList();
    }

    /** 묶음의 견적 전체(구성 포함) — 안 순서 */
    List<Map<String, Object>> members(long id) {
        return memberIds(id).stream().map(m -> loader.load(m)).filter(Objects::nonNull).toList();
    }

    /** '1안 온프레미스 일시불' */
    static String label(int index, Map<String, Object> q) {
        String dep = DEP.getOrDefault(String.valueOf(q.get("deployment")), "");
        if ("MAINT".equals(q.get("quote_type"))) dep = "유지보수";
        return (index + 1) + "안" + (dep.isEmpty() ? "" : " " + dep);
    }

    /** 묶음을 {@code ids} 순서대로 다시 정한다. 두 건보다 적으면 묶음을 푼다. {@code id} 는 화면이 열고 있는 견적 */
    @Transactional
    public void save(long id, List<Long> ids) {
        List<Long> after = new ArrayList<>(new LinkedHashSet<>(ids));
        List<Long> before = validate(id, after);
        db.update("UPDATE sq_quotes SET bundle_id = NULL, bundle_no = NULL WHERE id IN (" + Rows.placeholders(before.size()) + ")", before.toArray());
        if (after.size() < 2) return;
        for (int i = 0; i < after.size(); i++) {
            db.update("UPDATE sq_quotes SET bundle_id = ?, bundle_no = ? WHERE id = ?", after.get(0), i + 1, after.get(i));
        }
    }

    /** 묶을 수 있는지만 본다(바꾸지 않는다) — 목록 [결재요청]이 창을 열기 전에 쓴다. 돌려주는 값은 지금 묶음의 안 */
    @Transactional
    public List<Long> validate(long id, List<Long> after) {
        if (!ready()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "DB_NOT_READY", "DB 변경(V48 — 복수안 컬럼)이 아직 적용되지 않았습니다.");
        }
        List<Long> before = memberIds(id);
        if (before.isEmpty()) throw ApiException.notFound();
        if (after.size() > MAX) throw bad("TOO_MANY", "한 번에 " + MAX + "개 견적까지 복수안으로 구성할 수 있습니다.");

        Set<Long> all = new LinkedHashSet<>(before);
        all.addAll(after);
        Map<Long, Map<String, Object>> rows = new LinkedHashMap<>();
        for (Map<String, Object> r : db.query("SELECT id, quote_no, customer_name, revision, base_quote_id, bundle_id, seal_no, seal_link,"
                + " (SELECT COUNT(*) FROM sq_quote_blocks b WHERE b.quote_id = q.id) AS blocks"
                + " FROM sq_quotes q WHERE id IN (" + Rows.placeholders(all.size()) + ") FOR UPDATE", all.toArray())) {
            rows.put(((Number) r.get("id")).longValue(), r);
        }
        for (Map<String, Object> r : rows.values()) {
            if (Rows.truthy(r.get("seal_no")) || Rows.truthy(r.get("seal_link"))) {
                throw new ApiException(HttpStatus.CONFLICT, "SEAL_SENT", r.get("quote_no") + " 은(는) 이미 결재요청한 견적이라 복수안 구성을 변경할 수 없습니다.");
            }
        }
        if (after.size() >= 2) check(after, rows, new HashSet<>(before));
        return before;
    }

    private void check(List<Long> after, Map<Long, Map<String, Object>> rows, Set<Long> before) {
        String customer = null;
        Set<Object> bases = new HashSet<>();
        for (Long m : after) {
            Map<String, Object> r = rows.get(m);
            if (r == null) throw ApiException.notFound();
            String no = String.valueOf(r.get("quote_no"));
            if (no.startsWith("IM") || !Rows.truthy(r.get("blocks"))) throw bad("NOT_BUNDLABLE", no + " 은(는) 가져온 견적이거나 구 견적이라 복수안으로 구성할 수 없습니다.");
            String c = customerKey(r);
            if (c.isEmpty()) throw bad("NO_CUSTOMER", no + " 견적에 수신처가 없습니다.");
            if (customer == null) customer = c;
            else if (!customer.equals(c)) throw bad("CUSTOMER_MISMATCH", "수신처가 같은 견적만 복수안으로 구성할 수 있습니다: " + no);
            Object base = r.get("base_quote_id") == null ? r.get("id") : r.get("base_quote_id");
            if (!bases.add(((Number) base).longValue())) throw bad("SAME_QUOTE", "같은 견적의 다른 차수는 복수안으로 구성할 수 없습니다: " + no);
            if (!before.contains(m) && r.get("bundle_id") != null) {
                throw new ApiException(HttpStatus.CONFLICT, "IN_OTHER_BUNDLE", no + " 은(는) 이미 다른 복수안에 포함되어 있습니다. 해당 복수안을 먼저 해제하세요.");
            }
        }
    }

    /** 이 견적의 묶음 번호 — 견적을 지우기 전에 읽어 둔다 */
    Object keyOf(long id) {
        if (!ready()) return null;
        Map<String, Object> q = db.first("SELECT bundle_id FROM sq_quotes WHERE id = ?", id);
        return q == null ? null : q.get("bundle_id");
    }

    /** 안 하나를 지운 뒤 — 남은 안의 번호를 다시 매기고, 하나만 남으면 묶음을 푼다 */
    @Transactional
    public void afterDelete(Object key) {
        if (key == null) return;
        List<Map<String, Object>> left = db.query("SELECT id FROM sq_quotes WHERE bundle_id = ? ORDER BY bundle_no, id", key);
        if (left.size() == 1) {
            db.update("UPDATE sq_quotes SET bundle_id = NULL, bundle_no = NULL WHERE id = ?", left.get(0).get("id"));
            return;
        }
        for (int i = 0; i < left.size(); i++) {
            db.update("UPDATE sq_quotes SET bundle_id = ?, bundle_no = ? WHERE id = ?", left.get(0).get("id"), i + 1, left.get(i).get("id"));
        }
    }

    /** 묶은 뒤 수신처를 고쳐 서로 달라졌으면 막는다 — 다른 고객사 견적이 섞여 나가지 않게 */
    static void sameCustomer(List<Map<String, Object>> quotes) {
        Map<String, Object> first = quotes.get(0);
        for (Map<String, Object> q : quotes) {
            if (!customerKey(first).equals(customerKey(q))) {
                throw new ApiException(HttpStatus.CONFLICT, "CUSTOMER_MISMATCH", "복수안 견적의 수신처가 서로 다릅니다: " + first.get("quote_no") + " · " + q.get("quote_no"));
            }
        }
    }

    /**
     * 합본 PDF(미리보기 · 내려받기 · 메일). 표지는 1안 앞에 한 장 — 솔루션이 1안과 다른 안은 표지 제목이 달라 따로 붙인다.
     * 안마다 첫 쪽 제목 아래에 '1안 온프레미스 일시불' 을 적는다.
     */
    byte[] render(List<Map<String, Object>> quotes) {
        sameCustomer(quotes);
        Map<String, Object> first = quotes.get(0);
        List<byte[]> parts = new ArrayList<>();
        for (int i = 0; i < quotes.size(); i++) {
            Map<String, Object> q = quotes.get(i);
            Map<String, Object> labeled = new LinkedHashMap<>(q);
            if (quotes.size() > 1) labeled.put("plan_label", label(i, q));
            boolean cover = i == 0 || !Objects.equals(first.get("solution"), q.get("solution"));
            parts.add(pdf.toPdf(html.render(labeled, html.settings(), html.masters(q, null), cover)));
        }
        return merge(parts);
    }

    /** 견적 한 건의 견적서 PDF(표지 포함) — 결재에는 안마다 이 파일을 따로 올린다 */
    byte[] renderOne(Map<String, Object> q) {
        return pdf.toPdf(html.render(q, html.settings(), html.masters(q, null), true));
    }

    static byte[] merge(List<byte[]> parts) {
        if (parts.size() == 1) return parts.get(0);
        try {
            PDFMergerUtility m = new PDFMergerUtility();
            for (byte[] p : parts) m.addSource(new RandomAccessReadBuffer(p));
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            m.setDestinationStream(out);
            m.mergeDocuments(IOUtils.createMemoryOnlyStreamCache());
            return out.toByteArray();
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "PDF_MERGE", "견적서를 한 파일로 합치지 못했습니다: " + e.getMessage());
        }
    }

    /** 합본 파일 이름(확장자 없이) — 'QT…_001 외 1건_고객사' */
    static String fileBase(List<Map<String, Object>> quotes) {
        Map<String, Object> q = quotes.get(0);
        String cust = q.get("customer_name") == null ? "" : String.valueOf(q.get("customer_name")).replaceAll("[\\\\/:*?\"<>|]", "");
        return q.get("quote_no") + (quotes.size() > 1 ? " 외 " + (quotes.size() - 1) + "건" : "") + (cust.isBlank() ? "" : "_" + cust);
    }

    private static String customerKey(Map<String, Object> q) {
        return q.get("customer_name") == null ? "" : String.valueOf(q.get("customer_name")).replaceAll("\\s+", "");
    }

    private static ApiException bad(String code, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, code, message);
    }
}
