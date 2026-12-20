import pytest
from fastapi.testclient import TestClient

from app import tasks
from app.config import Settings
from app.main import create_app

TOKEN = "test-token"
H = {"X-Internal-Token": TOKEN}


@pytest.fixture
def client():
    tasks._REGISTRY.clear()
    return TestClient(create_app(Settings(ai_engine_token=TOKEN, llm_mode="stub", _env_file=None)))


def test_token_required_to_boot():
    tasks._REGISTRY.clear()
    with pytest.raises(RuntimeError):
        create_app(Settings(ai_engine_token="", _env_file=None))


def test_health_open_without_token(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "UP" and body["llm"]["mode"] == "stub"
    assert body["tasks"]["ready"] >= 2 and body["tasks"]["planned"] >= 1


def test_tasks_require_token(client):
    assert client.get("/v1/tasks").status_code == 401
    r = client.post("/v1/tasks/common.echo", json={"input": {"message": "x"}}, headers={"X-Internal-Token": "wrong"})
    assert r.status_code == 401 and r.json()["error"] == "Unauthorized"


def test_echo_roundtrip(client):
    r = client.post("/v1/tasks/common.echo", headers={**H, "X-Request-Id": "req-1"},
                    json={"input": {"message": "안녕"}, "context": {"app": "quote", "user": "a@sepoasoft.co.kr"}})
    assert r.status_code == 200
    body = r.json()
    assert body["output"] == {"message": "안녕", "app": "quote"}
    assert body["requestId"] == "req-1" and body["status"] == "OK"


def test_unknown_task_404(client):
    r = client.post("/v1/tasks/nope.x", headers=H, json={})
    assert r.status_code == 404 and r.json()["error"] == "UnknownTask" and r.json()["taskId"] == "nope.x"


def test_planned_task_501(client):
    r = client.post("/v1/tasks/daily_work.score_quality", headers=H, json={})
    assert r.status_code == 501 and "ROADMAP" in r.json()["message"]


def test_invalid_input_422(client):
    r = client.post("/v1/tasks/common.summarize", headers=H, json={"input": {"max_sentences": 3}})
    assert r.status_code == 422 and r.json()["error"] == "InvalidInput"


def test_summarize_stub(client):
    r = client.post("/v1/tasks/common.summarize", headers=H, json={"input": {"text": "견적 자동화는 영업팀이 쓴다."}})
    assert r.status_code == 200
    body = r.json()
    assert body["output"]["stub"] is True and body["output"]["summary"].startswith("[STUB]")
    assert body["usage"]["model"].startswith("stub:")


def test_anthropic_mode_without_key_is_explicit_error():
    tasks._REGISTRY.clear()
    c = TestClient(create_app(Settings(ai_engine_token=TOKEN, llm_mode="anthropic", anthropic_api_key="", _env_file=None)))
    r = c.post("/v1/tasks/common.summarize", headers=H, json={"input": {"text": "x"}})
    assert r.status_code == 502 and r.json()["error"] == "LlmError"


def test_task_list_shows_plan(client):
    ids = {t["id"]: t for t in client.get("/v1/tasks", headers=H).json()}
    assert ids["common.echo"]["status"] == "ready"
    assert ids["blog.write_draft"]["status"] == "planned"
    assert ids["daily_work.judge_anomaly"]["status"] == "planned"


def test_quote_review_report_stub(client):
    r = client.post("/v1/tasks/quote.review_report", headers=H, json={"input": {
        "report": "[견적서 상신 결재상세내역 보고]\n1. 기본 정보\n- 구분: 온프레미스",
        "checks": [{"title": "공수 관리 원칙 준수", "ok": False, "level": "BLOCK", "detail": "사유 없음"}]}})
    assert r.status_code == 200
    out = r.json()["output"]
    assert out["stub"] is True and out["opinion"].startswith("[STUB]")


def test_quote_review_report_needs_report(client):
    r = client.post("/v1/tasks/quote.review_report", headers=H, json={"input": {"report": ""}})
    assert r.status_code == 422


def test_quote_verify_checks_stub(client):
    r = client.post("/v1/tasks/quote.verify_checks", headers=H, json={"input": {
        "report": "[견적서 상신 결재상세내역 보고]",
        "items": [{"code": "AI_NUMBERS", "title": "손익 수치 정합성", "prompt": "숫자를 다시 계산하라", "level": "BLOCK"},
                  {"code": "AI_RISK", "title": "특이사항 위험", "prompt": "위험을 보라", "level": "WARN"}]}})
    assert r.status_code == 200
    out = r.json()["output"]
    assert out["stub"] is True
    assert [x["code"] for x in out["results"]] == ["AI_NUMBERS", "AI_RISK"]
    assert all(x["ok"] and x["judged"] for x in out["results"])


def test_quote_verify_checks_needs_items(client):
    r = client.post("/v1/tasks/quote.verify_checks", headers=H, json={"input": {"report": "x", "items": []}})
    assert r.status_code == 422


def test_quote_verify_parse_missing_item_is_fail():
    from app.tasks.quote import _parse_results
    got = _parse_results('설명 {"results":[{"code":"A","ok":true,"reason":"맞음"},{"code":"B","ok":"yes"}]} 끝')
    assert got["A"] == {"ok": True, "reason": "맞음"}
    assert got["B"]["ok"] is False  # true 가 아니면 부적합
    assert _parse_results("JSON 아님") == {}


def test_cli_parse_success_and_errors():
    import json

    import pytest

    from app.llm import LlmError, _parse_cli
    ok = json.dumps({"type": "result", "is_error": False, "result": "적합",
                     "usage": {"input_tokens": 10, "cache_read_input_tokens": 5, "output_tokens": 3},
                     "modelUsage": {"claude-sonnet-5-5": {}}})
    r = _parse_cli(ok, "", 0, "claude-sonnet-5-5")
    assert (r.text, r.model, r.input_tokens, r.output_tokens, r.stub) == ("적합", "cli:claude-sonnet-5-5", 15, 3, False)
    expired = json.dumps({"is_error": True, "api_error_status": 401, "result": "Failed to authenticate."})
    with pytest.raises(LlmError, match="/login"):
        _parse_cli(expired, "", 0, "m")
    with pytest.raises(LlmError, match="CLI 오류"):
        _parse_cli("", "boom", 1, "m")


def test_cli_mode_missing_executable():
    import pytest

    from app.config import Settings
    from app.llm import LlmError, complete
    s = Settings(ai_engine_token="t", llm_mode="cli", claude_cli="no-such-claude-cli-xyz")
    with pytest.raises(LlmError, match="찾지 못했습니다"):
        complete(s, system="s", prompt="p")


def test_extract_items_stub_returns_empty_blocks(client):
    r = client.post("/v1/tasks/quote.extract_items", headers=H, json={"input": {"text": "견적서 글자"}})
    assert r.status_code == 200
    out = r.json()["output"]
    assert out["stub"] is True and out["parsed"] is False and out["blocks"] == []
    # 머리 항목 · 견적 종류 · 유지보수 금액은 읽지 못하면 비어 있다(지어내지 않는다)
    assert out["quote_no"] == "" and out["quote_date"] == "" and out["purpose"] == ""
    assert out["quote_kind"] == "" and out["maint_annual_amount"] == 0 and out["maint_from"] == "" and out["maint_to"] == ""


def test_ymd_accepts_korean_and_dotted_dates_only():
    from app.tasks.quote import _ymd

    assert _ymd("2026년 12월 20일") == "2026-12-20"
    assert _ymd("2026.2.3") == "2026-02-03"
    assert _ymd("2026-12-20") == "2026-12-20"
    assert _ymd("견적일로부터 30일") == ""
    assert _ymd("2026-13-40") == ""   # 달력에 없는 날짜는 버린다
    assert _ymd(None) == ""


def test_normalize_blocks_drops_unknown_and_keeps_document_numbers():
    from app.tasks.quote import normalize_blocks

    blocks = normalize_blocks([
        {"block_code": "service", "title": "월 이용료", "subtotal": "1,200,000",
         "items": [{"name": "기본 서비스", "qty": "2", "proposed_price": "600,000원", "amount": 1200000},
                   {"name": "", "amount": 5},                      # 이름 없는 줄은 버린다
                   {"name": "별도협의", "qty": 0, "amount": "-"}]},  # 읽지 못한 금액은 0 — 만들지 않는다
        {"block_code": "UNKNOWN", "items": [{"name": "x"}]},        # 모르는 블록 코드는 버린다
        "not-a-block",
    ])
    assert [b["block_code"] for b in blocks] == ["SERVICE"]
    b = blocks[0]
    assert b["recurring"] is True and b["subtotal"] == 1_200_000
    assert [i["name"] for i in b["items"]] == ["기본 서비스", "별도협의"]
    assert b["items"][0] == {"category": "", "name": "기본 서비스", "spec": "", "qty": 2.0, "unit": "",
                             "base_price": 0, "proposed_price": 600_000, "amount": 1_200_000}
    # 수량도 금액도 없는 줄 — 없던 수량 1 을 만들지 않는다
    assert b["items"][1]["qty"] == 0.0 and b["items"][1]["amount"] == 0
