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
}
