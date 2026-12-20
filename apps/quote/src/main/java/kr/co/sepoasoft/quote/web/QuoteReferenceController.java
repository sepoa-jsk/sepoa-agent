package kr.co.sepoasoft.quote.web;

import java.io.IOException;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import jakarta.servlet.http.HttpServletRequest;
import kr.co.sepoasoft.quote.web.advice.ApiException;
import kr.co.sepoasoft.quote.web.auth.Access;
import kr.co.sepoasoft.quote.web.auth.Access.Level;
import kr.co.sepoasoft.quote.web.auth.AccessInterceptor;
import kr.co.sepoasoft.quote.web.auth.SessionUser;

/**
 * 시스템에 없는 견적서 파일 읽기(2026-12-21 사용자 요청).
 *
 * <p>유지보수 견적을 만들 때 원 견적이 이 시스템에 없고 파일(PDF)로만 있는 경우, 파일을 올리면 견적 종류(구축 / 전년도 유지보수) ·
 * 고객 · 견적번호 · 견적일 · 솔루션 공급가 · 연 유지보수 금액을 뽑아 돌려준다. 화면이 그 값을 '유지보수 기준' 칸에 채운다.
 * 읽기만 한다 — 파일도 뽑은 값도 저장하지 않는다(파일을 견적에 붙이는 것은 화면이 첨부파일로 따로 올린다).
 * 값은 AI 가 읽은 것이라 화면에서 사람이 확인한다.
 */
@RestController
public class QuoteReferenceController {

    private final ImportedQuoteConverter converter;

    public QuoteReferenceController(ImportedQuoteConverter converter) {
        this.converter = converter;
    }

    @PostMapping("/api/quotes/extract-file")
    @Access(Level.LOGIN)
    public Map<String, Object> extract(@RequestParam(required = false) MultipartFile file, HttpServletRequest req) throws Exception {
        if (file == null || file.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "NO_FILE", "견적서 파일을 선택하세요.");
        byte[] data;
        try {
            data = file.getBytes();
        } catch (IOException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FILE", "파일을 읽을 수 없습니다.");
        }
        SessionUser user = AccessInterceptor.currentUser(req);
        return converter.extractFile(data, file.getOriginalFilename(), user == null ? "" : user.email());
    }
}
