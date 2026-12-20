package kr.co.sepoasoft.quote.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** 가져온 견적 변환의 금액 규칙 — DB · AI 없이 {@link ImportedQuoteConverter#plan} 만 본다 */
class ImportedQuoteConverterTest {

    private static JsonNode json(String s) throws Exception {
        return new ObjectMapper().readTree(s.replace('\'', '"'));
    }

    @Test
    void 일시불과_월을_나누고_견적서_금액을_그대로_쓴다() throws Exception {
        ImportedQuoteConverter.Plan p = ImportedQuoteConverter.plan(json("{'onetime_amount':100000000,'monthly_amount':1275000,'blocks':["
                + "{'block_code':'SETUP','title':'셋업비용','subtotal':104400000,'items':["
                + "{'name':'초기 구축','qty':1,'proposed_price':104400000,'amount':104400000}]},"
                + "{'block_code':'SERVICE','title':'','subtotal':0,'items':["
                + "{'name':'월 이용료','qty':3,'proposed_price':425000,'amount':0}]}]}"), 0, 0);
        assertEquals(2, p.blocks.size());
        assertEquals(104_400_000, p.onetimeSub);
        assertEquals(1_275_000, p.monthlySub);         // 줄 금액이 비면 단가 × 수량
        assertEquals(100_000_000, p.onetime);          // 최종금액은 견적서 값(할인 · 절사 뒤)
        assertEquals(1_275_000, p.monthly);
        assertTrue(p.blocks.get(1).recurring);
        assertEquals("서비스 이용료(월)", p.blocks.get(1).title); // 제목이 없으면 블록 정의의 이름
        assertTrue(p.warnings.isEmpty(), p.warnings.toString());
    }

    @Test
    void 어긋나는_금액은_맞추지_않고_경고로_남긴다() throws Exception {
        ImportedQuoteConverter.Plan p = ImportedQuoteConverter.plan(json("{'onetime_amount':90000000,'monthly_amount':0,'blocks':["
                + "{'block_code':'SOLUTION','title':'솔루션 견적','subtotal':50000000,'items':["
                + "{'name':'A','qty':1,'proposed_price':30000000,'amount':30000000}]},"
                + "{'block_code':'ETC','items':[{'name':'모르는 블록','amount':1}]}]}"), 0, 0);
        assertEquals(1, p.blocks.size());
        assertEquals(50_000_000, p.blocks.get(0).subtotal);   // 견적서 소계를 그대로
        assertEquals(30_000_000, p.blocks.get(0).items.get(0).amount());
        assertEquals(90_000_000, p.onetime);
        assertEquals(2, p.warnings.size(), p.warnings.toString()); // 품목 합계 ≠ 소계, 최종금액 > 소계 합
    }

    @Test
    void 견적서에_금액이_없으면_앞서_채운_머리_금액을_쓴다() throws Exception {
        ImportedQuoteConverter.Plan p = ImportedQuoteConverter.plan(json("{'blocks':[{'block_code':'LABOR','items':["
                + "{'name':'PM (특급)','qty':2.5,'unit':'MM','proposed_price':10000000}]}]}"), 20_000_000, 0);
        assertEquals(25_000_000, p.onetimeSub);
        assertEquals(20_000_000, p.onetime);
        assertEquals(0, p.monthly);
    }

    @Test
    void 메모의_변환_표시는_다시_돌려도_한_번만_남는다() {
        String once = ImportedQuoteConverter.withTags("[견적용도] 구축 견적\n[인장 가져오기] 신청자 홍길동", "2026-12-20 · AI", List.of("a", "b"));
        String twice = ImportedQuoteConverter.withTags(once, "2026-12-21 · AI", List.of());
        assertTrue(once.endsWith("[변환 경고] a / b"));
        assertEquals("[견적용도] 구축 견적\n[인장 가져오기] 신청자 홍길동\n[구성 변환] 2026-12-21 · AI", twice);
        assertFalse(twice.contains("[변환 경고]"));
    }

    // ── 시스템에 없는 견적서 파일의 참고 값(reference) ──────────────────────────

    @Test
    @SuppressWarnings("unchecked")
    void 구축_견적서는_솔루션_표의_금액을_공급가로_돌려준다() throws Exception {
        java.util.Map<String, Object> r = ImportedQuoteConverter.reference(json("{'quote_kind':'BUILD','customer':'가나다','quote_no':'QT20250101_001',"
                + "'quote_date':'2025-01-15','purpose':'전자인장 구축 견적','onetime_amount':80000000,'blocks':["
                + "{'block_code':'SOLUTION','title':'솔루션 견적','subtotal':70000000,'items':["
                + "{'name':'Poa Seal','qty':1,'proposed_price':50000000,'amount':50000000},"
                + "{'name':'Poa Contract','qty':1,'proposed_price':20000000,'amount':20000000}]},"
                + "{'block_code':'LABOR','title':'개발인건비','subtotal':36600000,'items':["
                + "{'name':'PM','qty':2,'unit':'MM','proposed_price':18300000,'amount':36600000}]}]}"));
        assertEquals("BUILD", r.get("kind"));
        assertEquals(70_000_000L, r.get("solutionSupply"));
        assertEquals(0L, r.get("maintAnnual"));          // 구축 견적에는 유지보수 금액을 만들지 않는다
        assertEquals("QT20250101_001", r.get("quoteNo"));
        assertEquals("2025-01-15", r.get("quoteDate"));
        assertEquals(2, ((List<Object>) r.get("blocks")).size());
    }

    @Test
    void 유지보수_표만_있으면_유지보수_견적으로_보고_월_금액에_12를_곱한다() throws Exception {
        // AI 가 종류를 비워 보내도 표 구성으로 가린다
        java.util.Map<String, Object> r = ImportedQuoteConverter.reference(json("{'quote_kind':'','monthly_amount':700000,"
                + "'maint_from':'2025-03-01','maint_to':'2026-02-28','blocks':["
                + "{'block_code':'MAINT','title':'유지보수','subtotal':700000,'items':["
                + "{'name':'솔루션유지보수','qty':1,'proposed_price':700000,'amount':700000}]}]}"));
        assertEquals("MAINT", r.get("kind"));
        assertEquals(8_400_000L, r.get("maintAnnual"));
        assertEquals("MONTHLY_X12", r.get("annualBasis"));
        assertEquals(0L, r.get("solutionSupply"));
        assertEquals("2026-02-28", r.get("maintTo"));
    }

    @Test
    void 견적서에_연_유지보수_금액이_적혀_있으면_그_값을_쓴다() throws Exception {
        java.util.Map<String, Object> r = ImportedQuoteConverter.reference(json("{'quote_kind':'MAINT','maint_annual_amount':9000000,'monthly_amount':700000,"
                + "'blocks':[{'block_code':'MAINT','title':'유지보수','subtotal':700000,'items':["
                + "{'name':'솔루션유지보수','qty':1,'proposed_price':700000,'amount':700000}]}]}"));
        assertEquals(9_000_000L, r.get("maintAnnual"));
        assertEquals("DOC", r.get("annualBasis"));
        assertEquals(700_000L, r.get("monthly"));        // 월 금액이 따로 적혀 있으면 그대로 둔다
    }

    @Test
    void 연_금액_표를_월_금액으로_보여_주지_않는다() throws Exception {
        // 실측 '전자인장_유지보수.pdf' 모양 — 표 금액이 연 7,425,000 이고 AI 가 연 금액으로 읽었다
        java.util.Map<String, Object> r = ImportedQuoteConverter.reference(json("{'quote_kind':'MAINT','maint_annual_amount':7425000,'blocks':["
                + "{'block_code':'MAINT','title':'유상 유지보수 견적','subtotal':7425000,'items':["
                + "{'name':'솔루션 유지보수','qty':1,'proposed_price':7425000,'amount':7425000}]}]}"));
        assertEquals(7_425_000L, r.get("maintAnnual"));
        assertEquals("DOC", r.get("annualBasis"));
        assertEquals(0L, r.get("monthly"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void 솔루션_표가_있으면_AI_가_유지보수라_해도_구축으로_본다() throws Exception {
        // 구축 견적서에 솔루션유지보수 줄이 같이 있는 경우 — 표 구성이 우선이고, 판단을 바꿨다는 것을 알린다
        java.util.Map<String, Object> r = ImportedQuoteConverter.reference(json("{'quote_kind':'MAINT','onetime_amount':50000000,'monthly_amount':500000,'blocks':["
                + "{'block_code':'SOLUTION','title':'솔루션 견적','subtotal':50000000,'items':["
                + "{'name':'Poa Seal','qty':1,'proposed_price':50000000,'amount':50000000}]},"
                + "{'block_code':'MAINT','title':'유지보수','subtotal':500000,'items':["
                + "{'name':'솔루션유지보수','qty':1,'proposed_price':500000,'amount':500000}]}]}"));
        assertEquals("BUILD", r.get("kind"));
        assertEquals(50_000_000L, r.get("solutionSupply"));
        assertEquals(0L, r.get("maintAnnual"));
        assertTrue(((List<String>) r.get("warnings")).stream().anyMatch(w -> w.contains("견적 종류를 표 구성으로 판단")));
    }

    @Test
    @SuppressWarnings("unchecked")
    void 금액을_읽지_못하면_지어내지_않고_알린다() throws Exception {
        java.util.Map<String, Object> r = ImportedQuoteConverter.reference(json("{'quote_kind':'MAINT','blocks':[]}"));
        assertEquals("MAINT", r.get("kind"));
        assertEquals(0L, r.get("maintAnnual"));
        assertEquals("", r.get("annualBasis"));
        assertTrue(((List<String>) r.get("warnings")).stream().anyMatch(w -> w.contains("유지보수 금액을 읽지 못했습니다")));
    }
}
