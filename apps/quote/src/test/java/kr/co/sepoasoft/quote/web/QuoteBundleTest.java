package kr.co.sepoasoft.quote.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.ObjectMapper;

import kr.co.sepoasoft.quote.web.advice.ApiException;
import kr.co.sepoasoft.quote.web.support.Rows;

/** 복수안 견적 묶음(V48) — 합치기 · 묶는 규칙 · 결재 상세설명 */
@DisplayName("복수안 견적 묶음")
class QuoteBundleTest {

    private final Rows db = mock(Rows.class);
    private final QuoteBundle bundle = new QuoteBundle(db, mock(QuoteLoader.class), mock(QuoteHtml.class), mock(QuotePdf.class));

    @BeforeEach
    void columnReady() {
        given(db.first(contains("information_schema"))).willReturn(Map.of("n", 1L));
    }

    private static byte[] pdf(int pages) throws Exception {
        try (PDDocument d = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) d.addPage(new PDPage());
            d.save(out);
            return out.toByteArray();
        }
    }

    private static Map<String, Object> row(long id, String no, String customer) {
        Map<String, Object> m = new HashMap<>();
        m.put("id", id);
        m.put("quote_no", no);
        m.put("customer_name", customer);
        m.put("blocks", 2L);
        return m;
    }

    private void rows(Map<String, Object>... rs) {
        given(db.first(contains("bundle_id FROM sq_quotes WHERE id"), any())).willReturn(rs[0]);
        given(db.query(contains("FOR UPDATE"), any(Object[].class))).willReturn(new ArrayList<>(List.of(rs)));
    }

    @Test
    @DisplayName("합본 — 쪽 수는 안별 쪽 수의 합이다")
    void merge() throws Exception {
        try (PDDocument d = Loader.loadPDF(QuoteBundle.merge(List.of(pdf(3), pdf(2), pdf(1))))) { assertThat(d.getNumberOfPages()).isEqualTo(6); }
    }

    @Test
    @DisplayName("날인 완료본(zip) — 견적번호가 든 파일을 열고, 다른 안의 파일은 열지 않는다")
    void sealedPdfOfPlan() throws Exception {
        byte[] one = pdf(1), two = pdf(2);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (var zip = new java.util.zip.ZipOutputStream(out)) {
            zip.putNextEntry(new java.util.zip.ZipEntry("quote_QT20261224_001.pdf"));
            zip.write(one);
            zip.putNextEntry(new java.util.zip.ZipEntry("quote_QT20261224_002.pdf"));
            zip.write(two);
        }
        assertThat(SealSyncController.pdfOf(out.toByteArray(), "QT20261224_001")).isEqualTo(one);
        assertThat(SealSyncController.pdfOf(out.toByteArray(), "QT20261224_002")).isEqualTo(two);
        assertThat(SealSyncController.pdfOf(out.toByteArray(), "QT20261224_003")).isNull();
        assertThat(SealSyncController.firstPdf(out.toByteArray())).isEqualTo(one);
        assertThat(SealSyncController.pdfOf(two, "QT20261224_001")).isEqualTo(two); // 예전 합본(PDF 하나)
    }

    @Test
    @DisplayName("날인서류 이름 — 어느 안인지 이름에서 보이고 견적번호가 들어간다")
    void docName() {
        assertThat(SealController.docName(1, Map.of("customer_name", "가/나", "quote_no", "QT20261224_001", "deployment", "SAAS", "solution", "PROCURE")))
                .isEqualTo("2안 퍼블릭 클라우드 견적서_가나 전자구매_QT20261224_001.pdf");
    }

    @Test
    @DisplayName("묶기 — 고른 순서대로 1안 · 2안, 묶음 번호는 1안 견적")
    @SuppressWarnings("unchecked")
    void save() {
        rows(row(10, "QT1", "솔브레인"), row(11, "QT2", "솔 브레인"));
        bundle.save(10, List.of(11L, 10L));
        verify(db).update(contains("SET bundle_id = ?, bundle_no = ?"), org.mockito.ArgumentMatchers.eq(11L), org.mockito.ArgumentMatchers.eq(1), org.mockito.ArgumentMatchers.eq(11L));
        verify(db).update(contains("SET bundle_id = ?, bundle_no = ?"), org.mockito.ArgumentMatchers.eq(11L), org.mockito.ArgumentMatchers.eq(2), org.mockito.ArgumentMatchers.eq(10L));
    }

    @Test
    @DisplayName("묶기 거절 — 수신처가 다름 · 같은 견적의 차수 · 이미 결재요청 · 다른 묶음")
    @SuppressWarnings("unchecked")
    void rejects() {
        rows(row(10, "QT1", "솔브레인"), row(11, "QT2", "창성"));
        code("CUSTOMER_MISMATCH");
        Map<String, Object> rev = row(11, "QT1-2", "솔브레인");
        rev.put("base_quote_id", 10L);
        rows(row(10, "QT1", "솔브레인"), rev);
        code("SAME_QUOTE");
        Map<String, Object> sent = row(11, "QT2", "솔브레인");
        sent.put("seal_no", "SM1");
        rows(row(10, "QT1", "솔브레인"), sent);
        code("SEAL_SENT");
        Map<String, Object> other = row(11, "QT2", "솔브레인");
        other.put("bundle_id", 99L);
        rows(row(10, "QT1", "솔브레인"), other);
        code("IN_OTHER_BUNDLE");
        verify(db, never()).update(any(), any(Object[].class));
    }

    private void code(String code) {
        assertThatThrownBy(() -> bundle.save(10, List.of(10L, 11L))).isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).error()).isEqualTo(code);
    }

    @Test
    @DisplayName("통합 상세의견 — 모든 안에 같은 의견이 지금 묶음 · 지금 금액으로 저장돼야 결재에 올린다")
    void detailProblem() {
        Rows real = new Rows(null, new ObjectMapper());
        Map<String, Object> a = row(10, "QT1", "솔브레인"), b = row(11, "QT2", "솔브레인");
        for (Map<String, Object> q : List.of(a, b)) { q.put("onetime_total", 100L); q.put("monthly_total", 0L); }
        String saved = "{\"detail\":\"x\",\"bundle\":[10,11],\"amounts\":{\"onetime\":100,\"monthly\":0}}";
        a.put("seal_detail", saved);
        assertThat(QuoteBundleController.detailProblem(real, List.of(a, b))).contains("QT2", "저장되지 않았습니다");
        b.put("seal_detail", saved);
        assertThat(QuoteBundleController.detailProblem(real, List.of(a, b))).isNull();
        assertThat(QuoteBundleController.detailProblem(real, List.of(b, a))).contains("저장되지 않았습니다"); // 안 순서가 바뀜
        b.put("seal_detail", saved.replace("\"x\"", "\"y\""));
        assertThat(QuoteBundleController.detailProblem(real, List.of(a, b))).contains("QT2", "저장되지 않았습니다");
        b.put("seal_detail", saved);
        b.put("onetime_total", 90L);
        assertThat(QuoteBundleController.detailProblem(real, List.of(a, b))).contains("QT2", "금액이 바뀌었습니다");
    }
}
