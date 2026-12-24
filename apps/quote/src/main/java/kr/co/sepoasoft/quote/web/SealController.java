package kr.co.sepoasoft.quote.web;

import java.io.ByteArrayOutputStream;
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
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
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
import kr.co.sepoasoft.quote.web.support.Rows;

/**
 * {@code POST /api/quotes/{id}/seal} — 결재요청 창 [전송](2026-11-18 사용자 요청).
 * 전자인장 솔루션 날인요청 인터페이스(날인요청_인터페이스명세서 ver1.1 · ExternalReqSeal/doCreate)로 보내고,
 * 돌려받은 ACCESS_LINK 를 화면에 넘긴다 — 화면은 그 주소로 인장시스템 신청 화면을 연다.
 *
 * <p>multipart/form-data: REQ_SEAL_INFO(JSON, 명세 ver1.4) · seal_001…(견적서 PDF, 표지 포함 — 복수안이면 안마다 하나) · attach_001…(견적 첨부파일).
 * 화면 값 → 인터페이스 코드: 인감구분 사용인감 U / 법인인감 C · 전자 ELEC / 실물 REAL ·
 * 날인용도 → 용도관리번호(명세서 '용도' 시트) · 인감명 → 인감 관리 번호.
 * 주소 · 회사코드는 설정으로(SEAL_API_URL — 기본은 개발 서버). 요청자 ID 는 SEAL_USER_ID 가 있으면 그 값, 없으면 메일 주소 @ 앞.
 */
@RestController
@RequestMapping("/api/quotes/{id}/seal")
@Access(Level.LOGIN)
public class SealController {

    static final Map<String, String> APPLY_TYPE = Map.of("사용인감", "U", "법인인감", "C");
    static final Map<String, String> RE_FLAG = Map.of("전자", "ELEC", "실물", "REAL");
    static final Map<String, String> SEAL_NO = Map.of("사용인감", "SLM231116000001", "법인인감", "SLM231115000001", "직인", "SLM231115000002");
    static final Map<String, String> USE_NO = Map.ofEntries(
            Map.entry("신청서", "UM250213000001"), Map.entry("준공서류", "UM250213000004"), Map.entry("입찰서류", "UM250213000005"),
            Map.entry("서약서", "UM250213000006"), Map.entry("작업계획서", "UM250502000001"), Map.entry("품의서", "UM251019000001"),
            Map.entry("통장발행 및 출금", "YD23032200012"), Map.entry("은행거래 관련 서류", "YD23032200013"), Map.entry("계약서", "YD23032200018"),
            Map.entry("사용인감계", "YD23032200029"), Map.entry("기타", "YD2311160001"), Map.entry("견적서", "YD2502100001"));

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(SealController.class);

    private final QuoteLoader loader;
    private final QuoteHtml html;
    private final QuoteBundle bundle; // 복수안 묶음(V48) — 묶인 안을 결재 한 건으로 보낸다(견적서 PDF 는 안마다 따로)
    private final Rows db;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final String url;
    private final String houseCode;
    private final String companyCode;
    private final String userId;
    private final String posUnit; // 자동 날인 위치 단위 — percent(기본, 명세 ver1.4: 쪽 대비 %) · px(PDF 좌표)
    private final float sealSize; // 인감 크기(pt) — 좌상단 자리를 잴 때 쓴다
    private final boolean sealObj; // 날인요청 형식 — 기본 ver1.4(SEAL 묶음 · 자동 날인 위치 배열). SEAL_FORMAT=1.0 이면 예전(인감 번호만)

    public SealController(QuoteLoader loader, QuoteHtml html, QuoteBundle bundle, Rows db, JdbcTemplate jdbc, ObjectMapper json,
            @Value("${SEAL_API_URL:https://sepoa-seal-sp.sepoa.co.kr/SepoaAPI/ExternalReqSeal/doCreate}") String url,
            @Value("${SEAL_HOUSE_CODE:024}") String houseCode,
            @Value("${SEAL_COMPANY_CODE:1000}") String companyCode,
            @Value("${SEAL_USER_ID:}") String userId,
            @Value("${SEAL_FORMAT:1.4}") String format,
            @Value("${SEAL_POS_UNIT:percent}") String posUnit,
            @Value("${SEAL_SIZE:40}") float sealSize) {
        this.posUnit = posUnit.trim();
        this.sealSize = sealSize;
        this.sealObj = !"1.0".equals(format.trim());
        this.loader = loader;
        this.html = html;
        this.bundle = bundle;
        this.db = db;
        this.jdbc = jdbc;
        this.json = json;
        this.url = url;
        this.houseCode = houseCode;
        this.companyCode = companyCode;
        this.userId = userId;
    }

    @PostMapping
    public Map<String, Object> send(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body, HttpServletRequest req) {
        Map<String, Object> b = body == null ? Map.of() : body;
        log.info("seal request quote={} kind={} medium={} use={} seal={}", id, b.get("sealKind"), b.get("medium"), b.get("use"), b.get("docSeal"));
        Map<String, Object> q = loader.load(id);
        if (q == null) throw ApiException.notFound();

        // 이미 보낸 견적 — 새 신청을 만들지 않고 저장해 둔 신청 화면을 다시 연다(V22, 2026-11-20 사용자 요청)
        //   복수안이면 묶인 안 가운데 하나라도 보냈으면 그 화면이다
        List<Map<String, Object>> plans = bundle.members(id);
        List<Long> ids = plans.stream().map(p -> ((Number) p.get("id")).longValue()).toList();
        String saved = ids.stream().map(this::savedLink).filter(java.util.Objects::nonNull).findFirst().orElse(null);
        if (saved != null) {
            log.info("seal reopen quote={} link={}", id, saved);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("link", saved);
            out.put("reopened", true);
            return out;
        }

        String detail = str(b.get("detail"));
        if (plans.size() > 1) {
            QuoteBundle.sameCustomer(plans);
            String problem = QuoteBundleController.detailProblem(db, plans);
            if (problem != null) {
                throw new ApiException(HttpStatus.CONFLICT, "BUNDLE_DETAIL", problem + ". 결재요청 창에서 [확인 완료]를 다시 클릭하세요.");
            }
            detail = str(savedDetail(ids.get(0)).get("detail")); // 모든 안을 담은 의견 하나 — 안마다 같은 값을 저장해 둔다
        }

        String title = need(b, "title", "신청명");
        String submitTo = need(b, "submitTo", "제출처");
        String docName = need(b, "docName", "서류명");
        String apply = code(APPLY_TYPE, str(b.get("sealKind")), "인감/증명 구분", "사용인감 · 법인인감");
        String reFlag = code(RE_FLAG, str(b.get("medium")), "전자/실물 구분", "전자 · 실물");
        String useNo = code(USE_NO, str(b.get("use")), "날인용도", null);
        String sealNo = code(SEAL_NO, str(b.get("docSeal")), "인감명", "사용인감 · 법인인감 · 직인");

        var me = AccessInterceptor.currentUser(req);
        String reqUser = !userId.isBlank() ? userId
                : me == null || me.email() == null ? "" : me.email().replaceFirst("@.*$", "").toUpperCase(); // 인장시스템 ID 는 대문자(jsk → JSK, 2026-11-18 확인)
        if (reqUser.isBlank()) throw new ApiException(HttpStatus.BAD_REQUEST, "NO_USER", "요청자 ID 를 알 수 없습니다.");

        // 날인서류 — 견적서 PDF(표지 포함). 복수안이면 안마다 한 파일씩 올린다(2026-12-24 사용자 요청)
        List<String> pdfNames = plans.size() > 1 ? java.util.stream.IntStream.range(0, plans.size()).mapToObj(i -> docName(i, plans.get(i))).toList()
                : List.of(docName.toLowerCase().endsWith(".pdf") ? docName : docName + ".pdf"); // 서류명에 .pdf 가 없으면 붙인다
        List<byte[]> pdfs = plans.stream().map(bundle::renderOne).toList();

        // 첨부파일 — 견적에 올린 첨부(ATTACH). 표가 없거나 구분 칸이 없으면 있는 만큼. 복수안이면 모든 안의 첨부
        List<Map<String, Object>> files = new ArrayList<>();
        for (Long p : ids) files.addAll(attachments(p));

        Map<String, Object> info = new LinkedHashMap<>();
        info.put("HOUSE_CODE", houseCode);
        info.put("COMPANY_CODE", companyCode);
        info.put("REQUEST_USER_ID", reqUser);
        info.put("SUBJECT", title);
        info.put("APPLY_TYPE", apply);
        info.put("RE_FLAG", reFlag);
        info.put("UM_NUMBER", useNo);
        info.put("SUBMISSION_PLACE", submitTo);
        info.put("EXPLANATION", text(str(b.get("note"))));
        info.put("DETAILED_EXPLANATION", detail);
        // ver1.3~ — 인감 관리 번호는 SEAL 객체 안으로 옮겨졌다.
        //   자동 날인 위치(AUTO_SEAL_POSITION) — 견적서 PDF 의 대표이사 이름 바로 오른쪽(2026-11-20 사용자 요청).
        //   ver1.4(2026-11-22): 위치는 배열 [{PAGE, X, Y}], X · Y 는 인감 좌상단의 쪽 대비 % 좌표.
        //   하위 항목(PAGE · X · Y)은 모두 있어야 해서, 자리를 못 찾으면 위치 없이 보낸다
        List<Map<String, Object>> sealList = new ArrayList<>();
        for (int i = 0; i < pdfs.size(); i++) {
            Map<String, Object> seal = new LinkedHashMap<>();
            seal.put("SEAL_SUBJECT", pdfNames.get(i).replaceFirst("(?i)\\.pdf$", ""));
            if (sealObj) {
                Map<String, Object> sealInfo = new LinkedHashMap<>();
                sealInfo.put("SEAL_MANAGER_NUMBER", sealNo);
                Map<String, String> pos = SealPosition.find(pdfs.get(i), str(html.settings().getOrDefault("supplier_ceo", "이 희 림")), posUnit, sealSize);
                if (pos != null) sealInfo.put("AUTO_SEAL_POSITION", List.of(pos));
                log.info("seal position quote={} pos={}", ids.get(i), pos);
                seal.put("SEAL", sealInfo);
            } else {
                seal.put("SEAL_MANAGER_NUMBER", sealNo);
            }
            seal.put("FILE", Map.of("SRC_FILE_NAME", pdfNames.get(i), "FILE_KEY", key("seal", i + 1)));
            sealList.add(seal);
        }
        List<Map<String, Object>> attachMeta = new ArrayList<>();
        for (int i = 0; i < files.size(); i++) {
            attachMeta.add(Map.of("SRC_FILE_NAME", String.valueOf(files.get(i).get("file_name")), "FILE_KEY", key("attach", i + 1)));
        }
        Map<String, Object> request = new LinkedHashMap<>();
        request.put("REQ_SEAL_INFO", info);
        request.put("SEAL_LIST", sealList);
        if (!attachMeta.isEmpty()) request.put("ATTACH_FILES", attachMeta);

        Multipart mp = new Multipart();
        try {
            String reqJson = json.writeValueAsString(request);
            mp.json("REQ_SEAL_INFO", reqJson); // 파트 이름 — ver1.4 에서 request → REQ_SEAL_INFO
            // 보낸 내용 확인용(2026-11-20) — 상세설명 HTML 은 길어서 빼고 남긴다
            Map<String, Object> shown = new LinkedHashMap<>(request);
            Map<String, Object> shownInfo = new LinkedHashMap<>(info);
            shownInfo.put("DETAILED_EXPLANATION", "(" + detail.length() + "자)");
            shown.put("REQ_SEAL_INFO", shownInfo);
            log.info("seal request json quote={} {}", id, json.writeValueAsString(shown));
        } catch (Exception e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "SEAL_JSON", "날인요청 내용을 만들지 못했습니다.");
        }
        for (int i = 0; i < pdfs.size(); i++) mp.file(key("seal", i + 1), pdfNames.get(i), pdfs.get(i));
        for (int i = 0; i < files.size(); i++) {
            mp.file(key("attach", i + 1), String.valueOf(files.get(i).get("file_name")), (byte[]) files.get(i).get("data"));
        }

        String res;
        try {
            HttpResponse<String> r = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build().send(
                    HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(60))
                            .header("Content-Type", "multipart/form-data; boundary=" + mp.boundary)
                            .header("Accept", "application/json")
                            .POST(HttpRequest.BodyPublishers.ofByteArray(mp.finish())).build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            String rb = r.body() == null ? "" : r.body();
            log.info("seal response quote={} http={} body={}", id, r.statusCode(), rb.length() > 500 ? rb.substring(0, 500) : rb);
            if (r.statusCode() / 100 != 2) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "SEAL_HTTP", "인장시스템이 오류를 돌려주었습니다 (HTTP " + r.statusCode() + ").");
            }
            res = r.body();
        } catch (ApiException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "SEAL_CONNECT", "인장시스템에 연결하지 못했습니다.");
        } catch (Exception e) {
            log.warn("seal connect failed quote={} url={}", id, url, e);
            // 연결 실패는 메시지가 비어(null) 오는 경우가 많다 — 원인을 찾아 알아볼 수 있게 알린다
            Throwable c = e;
            while (c.getCause() != null && c.getCause() != c) c = c.getCause();
            String why = c instanceof java.nio.channels.UnresolvedAddressException || c instanceof java.net.UnknownHostException
                    ? "인장시스템 주소(" + URI.create(url).getHost() + ")를 찾지 못했습니다. 네트워크 · VPN 연결을 확인하세요."
                    : e instanceof java.net.http.HttpTimeoutException ? "인장시스템이 응답하지 않습니다."
                    : "인장시스템에 연결하지 못했습니다" + (c.getMessage() == null ? "." : ": " + c.getMessage());
            throw new ApiException(HttpStatus.BAD_GATEWAY, "SEAL_CONNECT", why);
        }

        JsonNode node;
        try {
            node = json.readTree(res);
        } catch (Exception e) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "SEAL_RESPONSE", "인장시스템 응답을 읽지 못했습니다.");
        }
        // ver1.4 — result 가 배열 [{DOC_NUMBER, ACCESS_LINK}], message 는 맨 위. 예전(객체)도 읽는다
        JsonNode result = node.path("result");
        if (result.isArray()) result = result.path(0);
        String link = result.path("ACCESS_LINK").asText("");
        String message = result.path("message").asText(node.path("message").asText("")); // 실패 응답은 message 가 맨 위에 온다
        if (!"true".equalsIgnoreCase(node.path("flag").asText()) || link.isBlank()) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "SEAL_FAILED", "인장시스템이 날인요청을 받지 않았습니다" + (message.isBlank() ? "." : ": " + message));
        }
        // ver1.3 — 생성된 날인 신청 번호. 명세는 result.DOC_NUMBER 이지만 개발 서버가 다른 이름 · 자리로 줄 수도 있어 함께 찾는다
        String docNo = "";
        for (JsonNode n : List.of(result.path("DOC_NUMBER"), result.path("SM_NUMBER"), node.path("DOC_NUMBER"), node.path("SM_NUMBER"))) {
            if (!n.asText("").isBlank()) { docNo = n.asText(); break; }
        }
        log.info("seal request ok quote={} no={} link={}", id, docNo, link);
        try {
            for (Long p : ids) jdbc.update("UPDATE sq_quotes SET seal_link = ? WHERE id = ?", link, p); // 묶인 안 모두 같은 신청
        } catch (Exception e) {
            log.warn("seal link not saved quote={} (V22 칸 확인): {}", id, e.getMessage()); // 칸이 없어도 신청 화면은 연다
        }
        if (!docNo.isBlank()) {
            try {
                for (Long p : ids) jdbc.update("UPDATE sq_quotes SET seal_no = ? WHERE id = ?", docNo, p);
            } catch (Exception e) {
                log.warn("seal no not saved quote={} no={} (V23 칸 확인): {}", id, docNo, e.getMessage());
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("link", link);
        out.put("no", docNo);
        out.put("message", message);
        out.put("attachments", files.size());
        return out;
    }

    static final Map<String, String> SOLUTION_NAME = Map.of("PROCURE", "전자구매", "SEAL", "전자인장", "EXPENSE", "경비관리");

    // 복수안 날인서류 이름 — '1안 온프레미스 일시불 견적서_고객사 전자구매_QT….pdf'. 이름만 보고 어느 안인지 알 수 있게 안 이름을 앞에 둔다(2026-12-24).
    //   견적번호는 날인 완료본(zip)에서 안별 파일을 찾는 데 쓴다(SealSyncController.pdfOf). 한 건짜리 이름은 화면(seal-report.js docName)이 같은 모양으로 만든다
    static String docName(int index, Map<String, Object> q) {
        String about = (str(q.get("customer_name")) + " " + SOLUTION_NAME.getOrDefault(str(q.get("solution")), "")).trim();
        return (QuoteBundle.label(index, q) + " 견적서_" + about + "_" + q.get("quote_no") + ".pdf").replaceAll("[\\\\/:*?\"<>|]", "");
    }

    // 상세설명 — [상세설명] 팝업에서 고쳐 저장한 값(V21 sq_quotes.seal_detail, 2026-11-20 사용자 요청). 칸이 없는 DB 면 빈 값.
    //   JSON 으로 담는다: detail(상세설명 HTML) · sealKind(인감/증명 구분) · docSeal(인감명) · medium(전자/실물) · cost(투입형태 · 공수)
    //   예전에 HTML 만 담긴 값은 detail 로 읽는다
    static final List<String> DETAIL_KEYS = List.of("detail", "sealKind", "docSeal", "medium", "cost",
            "amounts", "bundle"); // 저장할 때의 견적 금액 · 묶인 견적 id(안 순서) — 결재에 올리기 전에 지금 견적 · 지금 묶음과 맞는지 본다

    @GetMapping("/detail")
    public Map<String, Object> detail(@PathVariable long id) {
        return savedDetail(id);
    }

    @PutMapping("/detail")
    public Map<String, Object> saveDetail(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body) {
        if (loader.load(id) == null) throw ApiException.notFound();
        Map<String, Object> keep = new LinkedHashMap<>();
        if (body != null) for (String k : DETAIL_KEYS) if (body.get(k) != null) keep.put(k, body.get(k));
        if (keep.containsKey("sealKind")) code(APPLY_TYPE, str(keep.get("sealKind")), "인감/증명 구분", "사용인감 · 법인인감");
        if (keep.containsKey("docSeal")) code(SEAL_NO, str(keep.get("docSeal")), "인감명", "사용인감 · 법인인감 · 직인");
        if (keep.containsKey("medium")) code(RE_FLAG, str(keep.get("medium")), "전자/실물 구분", "전자 · 실물");
        try {
            jdbc.update("UPDATE sq_quotes SET seal_detail = ? WHERE id = ?", keep.isEmpty() ? null : json.writeValueAsString(keep), id);
        } catch (Exception e) {
            log.warn("seal detail save failed quote={}: {}", id, e.getMessage());
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "SEAL_DETAIL", "상세설명을 저장하지 못했습니다. DB 에 상세설명 칸(V21)이 있는지 확인하세요.");
        }
        return keep;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> savedDetail(long id) {
        Map<String, Object> out = new LinkedHashMap<>();
        try {
            String s = jdbc.queryForObject("SELECT seal_detail FROM sq_quotes WHERE id = ?", String.class, id);
            if (s == null || s.isBlank()) return out;
            if (s.trim().startsWith("{")) return json.readValue(s, LinkedHashMap.class);
            out.put("detail", s);
        } catch (Exception e) {
            // 칸이 없는 DB(V21 전) · 없는 견적 · 읽을 수 없는 값 — 저장한 것 없이
        }
        return out;
    }

    // 결재상태 — 인장시스템 날인요청 상세조회(doDetail?smNumber=, 명세 ver1.3)의 SM_STATUS(2026-11-20 사용자 요청: 견적현황에 보인다).
    //   읽은 값은 seal_status(V24)에 남겨, 인장시스템에 닿지 않을 때는 마지막으로 읽은 값을 돌려준다
    static final Map<String, String> SEAL_STATUS = Map.ofEntries(
            Map.entry("T", "임시저장"), Map.entry("I", "결재요청"), Map.entry("R", "결재반려"), Map.entry("CW", "전자날인 대기"),
            Map.entry("CP", "전자날인 처리중"), Map.entry("CF", "전자날인 실패"), Map.entry("SCF", "계약 생성 실패"), Map.entry("C", "완료"),
            Map.entry("DW", "검수요청"), Map.entry("DR", "검수반려"), Map.entry("DC", "검수완료"));

    @GetMapping("/status")
    public Map<String, Object> status(@PathVariable long id) {
        Map<String, Object> out = new LinkedHashMap<>();
        String no = savedColumn(id, "seal_no");
        if (no == null) return out;
        JsonNode doc = fetchDetail(id, no);
        String code = doc != null ? doc.path("SM_STATUS").asText("") : savedColumn(id, "seal_status");
        out.put("no", no);
        out.put("status", code);
        out.put("name", code == null ? null : SEAL_STATUS.getOrDefault(code, code));
        return out;
    }

    // 날인요청 상세조회(doDetail, 명세 ver1.4 '날인요청 상세조회', 2026-12-02 사용자 요청) — 견적 상세 화면의 인장시스템 결재 칸.
    //   인장시스템에 닿지 않으면 저장해 둔 번호 · 상태만 돌려준다(live = false)
    static final Map<String, String> APPLY_NAME = Map.of("U", "사용인감날인신청", "C", "법인인감날인신청");
    static final Map<String, String> RE_NAME = Map.of("ELEC", "전자", "REAL", "실물");

    @GetMapping("/info")
    public Map<String, Object> info(@PathVariable long id) {
        Map<String, Object> out = new LinkedHashMap<>();
        String no = savedColumn(id, "seal_no");
        if (no == null) return out;
        JsonNode doc = fetchDetail(id, no);
        String code = doc != null ? doc.path("SM_STATUS").asText("") : savedColumn(id, "seal_status");
        out.put("no", no);
        out.put("status", code);
        out.put("name", code == null ? null : SEAL_STATUS.getOrDefault(code, code));
        out.put("live", doc != null);
        if (doc != null) {
            out.put("subject", doc.path("SUBJECT").asText(""));
            out.put("requester", doc.path("REQUEST_USER_NAME").asText(""));
            out.put("requesterId", doc.path("REQUEST_USER_ID").asText(""));
            String apply = doc.path("APPLY_TYPE").asText("");
            out.put("applyType", APPLY_NAME.getOrDefault(apply, apply));
            String re = doc.path("RE_FLAG").asText("");
            out.put("medium", RE_NAME.getOrDefault(re, re));
            out.put("use", doc.path("USE_SUBJECT").asText(""));
            out.put("attachNo", doc.path("ATTACH_NUMBER").asText(""));
        }
        out.put("downloadable", "C".equals(code)); // 명세: 날인이 완료된 문서만 내려받을 수 있다
        return out;
    }

    // 원본 견적서 미리보기(2026-12-20 사용자 요청) — 보관한 날인 완료본(sq_quote_files.kind = SEALED)을 브라우저가 바로 그리게 준다.
    //   내려받기(/download)와 달리 inline 이고, zip 으로 보관된 건은 안의 첫 PDF 를 꺼내 준다. 인장시스템에는 묻지 않는다.
    @GetMapping("/original")
    public ResponseEntity<byte[]> original(@PathVariable long id) {
        List<Map<String, Object>> kept = jdbc.queryForList(
                "SELECT file_name, data FROM sq_quote_files WHERE kind = 'SEALED' AND (quote_id = ?"
                        + " OR quote_id IN (SELECT id FROM sq_quotes WHERE seal_no = ?)) ORDER BY id DESC LIMIT 1", id, savedColumn(id, "seal_no")); // 복수안은 완료본을 한 견적에만 보관한다
        if (kept.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NO_ORIGINAL", "보관된 원본 견적서가 없습니다.");
        byte[] pdf = SealSyncController.pdfOf((byte[]) kept.get(0).get("data"), savedColumn(id, "quote_no"));
        if (pdf == null) throw new ApiException(HttpStatus.NOT_FOUND, "NO_ORIGINAL_PDF", "보관된 파일에서 이 견적의 PDF 를 찾지 못했습니다. 날인문서 내려받기로 확인하세요.");
        String name = String.valueOf(kept.get(0).get("file_name")).replaceFirst("(?i)\\.zip$", ".pdf");
        return ResponseEntity.ok()
                .header("Content-Type", "application/pdf")
                .header("Cache-Control", "private, max-age=300")
                .header("Content-Disposition", "inline; filename=\"original.pdf\"; filename*=UTF-8''"
                        + java.net.URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20"))
                .body(pdf);
    }

    // 날인 완료 문서 내려받기(doDownload, 명세 ver1.4 '파일다운로드', 2026-12-02 사용자 요청).
    //   성공은 파일 그대로(1개 pdf · 2개 이상 zip), 실패는 JSON {flag:false, message}
    @GetMapping("/download")
    public ResponseEntity<byte[]> download(@PathVariable long id) {
        String no = savedColumn(id, "seal_no");
        if (no == null) throw new ApiException(HttpStatus.NOT_FOUND, "SEAL_NONE", "결재요청을 보낸 기록이 없습니다.");
        // 보관해 둔 날인 완료본(인장 동기화가 넣은 sq_quote_files.kind = SEALED)이 있으면 그것을 준다(2026-12-20 사용자 요청)
        //   — 인장시스템에 닿지 않아도 받을 수 있다. 없으면 아래에서 인장시스템에 묻는다
        try {
            List<Map<String, Object>> kept = jdbc.queryForList(
                    "SELECT file_name, content_type, data FROM sq_quote_files WHERE quote_id IN (SELECT id FROM sq_quotes WHERE seal_no = ?) AND kind = 'SEALED' ORDER BY id DESC LIMIT 1", no); // 복수안은 완료본을 한 견적에만 보관한다
            if (!kept.isEmpty() && kept.get(0).get("data") instanceof byte[] data && data.length > 0) {
                String keptName = String.valueOf(kept.get(0).get("file_name"));
                boolean keptZip = data.length > 1 && data[0] == 'P' && data[1] == 'K';
                log.info("seal download quote={} no={} from kept file bytes={}", id, no, data.length);
                return ResponseEntity.ok()
                        .header("Content-Type", keptZip ? "application/zip" : "application/pdf")
                        .header("X-Seal-Source", "kept")
                        .header("Content-Disposition", "attachment; filename=\"" + no.replaceAll("[^A-Za-z0-9_.-]", "") + (keptZip ? ".zip" : ".pdf")
                                + "\"; filename*=UTF-8''" + java.net.URLEncoder.encode(keptName, StandardCharsets.UTF_8).replace("+", "%20"))
                        .body(data);
            }
        } catch (Exception e) {
            log.warn("seal kept file not read quote={}: {}", id, e.getMessage()); // 칸이 없는 DB 등 — 인장시스템에서 받는다
        }
        String dlUrl =url.replaceFirst("/doCreate$", "/doDownload") + "?smNumber=" + java.net.URLEncoder.encode(no, StandardCharsets.UTF_8);
        HttpResponse<byte[]> r;
        try {
            r = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build().send(
                    HttpRequest.newBuilder(URI.create(dlUrl)).timeout(Duration.ofSeconds(60)).GET().build(),
                    HttpResponse.BodyHandlers.ofByteArray());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "SEAL_CONNECT", "인장시스템에 연결하지 못했습니다.");
        } catch (Exception e) {
            log.warn("seal download failed quote={} no={}: {}", id, no, e.toString());
            throw new ApiException(HttpStatus.BAD_GATEWAY, "SEAL_CONNECT", e instanceof java.net.http.HttpTimeoutException
                    ? "인장시스템이 응답하지 않습니다." : "인장시스템에 연결하지 못했습니다.");
        }
        byte[] body = r.body() == null ? new byte[0] : r.body();
        String type = r.headers().firstValue("Content-Type").orElse("");
        boolean isJson = type.contains("json") || (body.length > 0 && body[0] == '{');
        log.info("seal download quote={} no={} http={} type={} bytes={}", id, no, r.statusCode(), type, body.length);
        if (r.statusCode() / 100 != 2 || isJson || body.length == 0) {
            String msg = "";
            try {
                msg = json.readTree(new String(body, StandardCharsets.UTF_8)).path("message").asText("");
            } catch (Exception e) {
                // 메시지 없는 실패
            }
            // 개발 서버는 날인이 끝나지 않은 문서에 빈 응답(200, 0바이트)을 준다(2026-12-02 SM261202000003 로 확인)
            if (msg.isBlank() && body.length == 0) msg = "날인이 완료된 문서만 받을 수 있습니다";
            throw new ApiException(HttpStatus.CONFLICT, "SEAL_DOWNLOAD", "날인 문서를 받지 못했습니다" + (msg.isBlank() ? "." : ": " + msg));
        }
        boolean zip = body.length > 1 && body[0] == 'P' && body[1] == 'K';
        String ext = zip ? "zip" : "pdf";
        String name = fileName(r.headers().firstValue("Content-Disposition").orElse(""));
        if (name.isBlank()) {
            Map<String, Object> q = loader.load(id);
            String qno = q == null ? no : String.valueOf(q.get("quote_no"));
            name = qno + "_날인완료." + ext;
        }
        String encoded = java.net.URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20");
        String ascii = no.replaceAll("[^A-Za-z0-9_.-]", "") + "." + ext;
        return ResponseEntity.ok()
                .header("Content-Type", zip ? "application/zip" : "application/pdf")
                .header("Content-Disposition", "attachment; filename=\"" + ascii + "\"; filename*=UTF-8''" + encoded)
                .body(body);
    }

    // 인장시스템이 준 파일 이름(Content-Disposition) — filename*=UTF-8'' 이 있으면 그것, 없으면 filename="…"
    static String fileName(String cd) {
        var m = java.util.regex.Pattern.compile("filename\\*=(?:UTF-8|utf-8)''([^;]+)").matcher(cd);
        if (m.find()) return java.net.URLDecoder.decode(m.group(1).trim(), StandardCharsets.UTF_8);
        m = java.util.regex.Pattern.compile("filename=\"?([^\";]+)\"?").matcher(cd);
        if (m.find()) {
            String raw = m.group(1).trim();
            // 서버가 UTF-8 이름을 그대로 실어 보내면 ISO-8859-1 로 읽혀 깨진다 — 되돌린다
            String fixed = new String(raw.getBytes(StandardCharsets.ISO_8859_1), StandardCharsets.UTF_8);
            return fixed.contains("�") ? raw : java.net.URLDecoder.decode(fixed.replace("+", "%2B"), StandardCharsets.UTF_8);
        }
        return "";
    }

    // 상세조회 한 건 — result[0](ver1.4) · result.document(예전). 상태가 바뀌었으면 seal_status(V24)에 남긴다. 못 읽으면 null
    private JsonNode fetchDetail(long id, String no) {
        String detailUrl = url.replaceFirst("/doCreate$", "/doDetail") + "?smNumber=" + java.net.URLEncoder.encode(no, StandardCharsets.UTF_8);
        try {
            HttpResponse<String> r = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build().send(
                    HttpRequest.newBuilder(URI.create(detailUrl)).timeout(Duration.ofSeconds(10)).header("Accept", "application/json").GET().build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            JsonNode node = json.readTree(r.body() == null ? "" : r.body());
            JsonNode res = node.path("result");
            JsonNode doc = res.isArray() ? res.path(0) : res.path("document");
            String now = doc.path("SM_STATUS").asText("");
            if (r.statusCode() / 100 != 2 || !"true".equalsIgnoreCase(node.path("flag").asText()) || now.isBlank()) {
                log.warn("seal detail quote={} no={} http={} body={}", id, no, r.statusCode(), r.body() == null ? "" : r.body().substring(0, Math.min(300, r.body().length())));
                return null;
            }
            if (!now.equals(savedColumn(id, "seal_status"))) {
                try {
                    jdbc.update("UPDATE sq_quotes SET seal_status = ? WHERE seal_no = ?", now, no); // 복수안은 같은 번호를 함께 쓴다
                } catch (Exception e) {
                    log.warn("seal status not saved quote={} (V24 칸 확인): {}", id, e.getMessage());
                }
            }
            return doc;
        } catch (Exception e) {
            log.warn("seal detail failed quote={} no={}: {}", id, no, e.toString());
            return null;
        }
    }

    private String savedColumn(long id, String col) {
        try {
            String s = jdbc.queryForObject("SELECT " + col + " FROM sq_quotes WHERE id = ?", String.class, id);
            return s == null || s.isBlank() ? null : s;
        } catch (Exception e) {
            return null; // 칸이 없는 DB · 없는 견적
        }
    }

    // 저장한 신청 화면 주소 — 없거나 칸이 없는 DB(V22 전)면 null
    private String savedLink(long id) {
        try {
            String s = jdbc.queryForObject("SELECT seal_link FROM sq_quotes WHERE id = ?", String.class, id);
            return s == null || s.isBlank() ? null : s;
        } catch (Exception e) {
            return null;
        }
    }

    private List<Map<String, Object>> attachments(long id) {
        try {
            Integer kind = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()"
                    + " AND table_name = 'sq_quote_files' AND column_name = 'kind'", Integer.class);
            return kind != null && kind > 0
                    ? jdbc.queryForList("SELECT file_name, data FROM sq_quote_files WHERE quote_id = ? AND kind = 'ATTACH' ORDER BY id", id)
                    : jdbc.queryForList("SELECT file_name, data FROM sq_quote_files WHERE quote_id = ? ORDER BY id", id);
        } catch (RuntimeException e) {
            return List.of(); // 첨부 표가 없는 DB(V17 전)
        }
    }

    private static String key(String prefix, int n) {
        return String.format("%s_%03d", prefix, n);
    }

    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static String need(Map<String, Object> b, String k, String label) {
        String v = str(b.get(k));
        if (v.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "REQUIRED", label + "을(를) 입력하세요.");
        return v;
    }

    private static String code(Map<String, String> map, String v, String label, String allowed) {
        String c = map.get(v);
        if (c == null) throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_VALUE", label + "을(를) 목록에서 선택하세요" + (allowed == null ? "." : " (" + allowed + ")."));
        return c;
    }

    // 비고 — 에디터 HTML 을 글자로(문단 · 줄바꿈은 줄로)
    static String text(String html) {
        return html.replaceAll("(?i)<br\\s*/?>|</p>|</li>", "\n").replaceAll("<[^>]+>", "")
                .replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&amp;", "&")
                .replaceAll("\n{2,}", "\n").trim();
    }

    /** multipart/form-data 본문 — JSON 파트 하나 + 파일 파트들 */
    static final class Multipart {
        final String boundary = "----SealBoundary" + UUID.randomUUID().toString().replace("-", "");
        private final ByteArrayOutputStream out = new ByteArrayOutputStream();

        void json(String name, String value) {
            head("Content-Disposition: form-data; name=\"" + name + "\"\r\nContent-Type: application/json"); // 인장시스템은 charset 이 붙으면 JSON 을 못 읽는다(2026-11-18 확인) — 내용은 UTF-8 그대로
            out.writeBytes(value.getBytes(StandardCharsets.UTF_8));
            out.writeBytes("\r\n".getBytes(StandardCharsets.UTF_8));
        }

        void file(String name, String fileName, byte[] data) {
            String safe = fileName.replace("\"", "_").replaceAll("[\r\n]", "");
            head("Content-Disposition: form-data; name=\"" + name + "\"; filename=\"" + safe + "\"\r\nContent-Type: application/octet-stream");
            out.writeBytes(data == null ? new byte[0] : data);
            out.writeBytes("\r\n".getBytes(StandardCharsets.UTF_8));
        }

        byte[] finish() {
            out.writeBytes(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
            return out.toByteArray();
        }

        private void head(String headers) {
            out.writeBytes(("--" + boundary + "\r\n" + headers + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        }
    }
}
