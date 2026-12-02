package kr.co.sepoasoft.quote.web;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;

/**
 * 자동 날인 위치(인장시스템 연계 명세 ver1.3 AUTO_SEAL_POSITION) — 견적서 PDF 에서 '대 표 이 사' 칸을 찾아
 * 대표이사 이름 바로 오른쪽을 인감 자리로 돌려준다(2026-11-20 사용자 요청).
 *
 * PAGE 는 1부터. X · Y 는 쪽 왼쪽 위를 0 으로 한 인감 가운데 자리(소수 한 자리).
 *   단위(unit) — px: PDF 좌표 그대로(1px = 1pt = 1/72인치, A4 595 × 842 · 2026-11-20 사용자 요청으로 기본) /
 *                percent: 쪽 너비 · 높이 대비 백분율. 명세에 단위가 적혀 있지 않다 — 인장시스템 확인 필요.
 * 이름 글자는 PDF 에서 따로 읽히지 않을 때가 있어, 칸 이름(대 표 이 사) 글자 폭으로 이름 끝을 잰다.
 */
final class SealPosition {

    /** 이름 끝과 인감 가운데 사이(pt) — 인감 반지름 정도 + 조금 띄움 */
    static final float GAP = 18f;

    private SealPosition() {}

    static Map<String, String> find(byte[] pdf, String ceo, String unit) {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            Finder f = new Finder();
            for (int p = 1; p <= doc.getNumberOfPages() && f.page == 0; p++) {
                f.current = p;
                f.setStartPage(p);
                f.setEndPage(p);
                f.getText(doc);
            }
            if (f.page == 0) return null;
            PDRectangle box = doc.getPage(f.page - 1).getMediaBox();
            int labelChars = f.label.length();                       // '대 표 이 사' — 띄어쓰기 포함 7자
            float charW = (f.right - f.left) / Math.max(1, labelChars - 0.5f);
            float nameStart = f.right + 9f;                           // 칸 이름 끝 → 값 칸 글자 시작(견적서 머리 표 기준)
            String name = ceo == null || ceo.isBlank() ? "이희림" : ceo.trim();
            float nameEnd = nameStart + charW * name.length();
            float cx = nameEnd + GAP;
            float cy = f.top + f.height / 2f;
            Map<String, String> out = new LinkedHashMap<>();
            out.put("PAGE", String.valueOf(f.page));
            boolean pct = "percent".equalsIgnoreCase(unit);
            out.put("X", String.format(Locale.ROOT, "%.1f", pct ? cx / box.getWidth() * 100f : cx));
            out.put("Y", String.format(Locale.ROOT, "%.1f", pct ? cy / box.getHeight() * 100f : cy));
            return out;
        } catch (Exception e) {
            return null;
        }
    }

    private static final class Finder extends PDFTextStripper {
        int current;
        int page;
        String label;
        float left, right, top, height;

        Finder() throws java.io.IOException { super(); }

        @Override
        protected void writeString(String text, List<TextPosition> ps) {
            if (page != 0 || ps.isEmpty()) return;
            if (!text.replace(" ", "").equals("대표이사")) return;
            TextPosition a = ps.get(0), z = ps.get(ps.size() - 1);
            page = current;
            label = text;
            left = a.getXDirAdj();
            right = z.getXDirAdj() + z.getWidthDirAdj();
            height = a.getHeightDir();
            top = a.getYDirAdj() - height; // getYDirAdj 는 글자 바닥선
        }
    }
}
