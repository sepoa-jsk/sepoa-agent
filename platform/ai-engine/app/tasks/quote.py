"""견적 업무 — 견적앱(apps/quote)이 부르는 작업."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

from .. import llm
from ..config import Settings
from . import Task, TaskResult, register


class CheckResult(BaseModel):
    title: str = Field(..., max_length=200)
    ok: bool
    level: str = Field("BLOCK", max_length=10)  # BLOCK 차단 / WARN 경고
    detail: str = Field("", max_length=500)


class ReviewReportInput(BaseModel):
    #: 결재 상신용 보고내역(평문). 인장시스템 상세설명으로 넘어가는 글
    report: str = Field(..., min_length=1, max_length=20_000)
    #: 견적앱이 규칙으로 판정한 자가점검 결과
    checks: list[CheckResult] = Field(default_factory=list, max_length=30)


SYSTEM = (
    "너는 세포아소프트 견적 결재 검토자다. 영업담당자가 올린 '견적서 상신 결재상세내역 보고'를 읽고, "
    "결재권자가 수익성 확보 관점에서 반려하거나 되물을 만한 점을 짚는다. "
    "규칙 판정은 이미 시스템이 했다. 너는 수치 사이의 모순, 근거가 약한 설명, 공수·원가 산정의 위험, "
    "특이사항에서 놓친 확인 사항을 본다. 보고내역에 없는 사실은 지어내지 않는다. "
    "한국어로, 개조식(- 로 시작하는 줄) 3~6줄, 줄마다 한 문장. 문제가 없으면 '- 특이 위험 없음' 한 줄과 확인한 근거 한 줄만 쓴다."
)


def _review(inp: ReviewReportInput, ctx: dict[str, Any], settings: Settings) -> TaskResult:
    checks = "\n".join(
        f"- [{'통과' if c.ok else ('실패' if c.level == 'BLOCK' else '경고')}] {c.title}{f' — {c.detail}' if c.detail else ''}"
        for c in inp.checks
    ) or "- (없음)"
    prompt = f"## 시스템 자가점검 결과\n{checks}\n\n## 결재 상신용 보고내역\n{inp.report}\n\n위 보고내역을 검토한 의견을 써라."
    r = llm.complete(settings, system=SYSTEM, prompt=prompt, model=ctx.get("options", {}).get("model"), max_tokens=800)
    return TaskResult(output={"opinion": r.text.strip(), "stub": r.stub}, model=r.model,
                      input_tokens=r.input_tokens, output_tokens=r.output_tokens)


register(Task(id="quote.review_report", app="quote",
              description="견적 결재 상신 보고내역 검토 의견 (LLM) — 자가점검 결과와 보고내역을 읽고 결재권자 관점의 위험을 짚는다",
              input_model=ReviewReportInput, handler=_review, tags=["quote"]))


# ── 결재요청 전 AI 검증(2026-12-16) ─────────────────────────────────────────────
# 견적앱 기준정보 'AI 검증 항목'(sq_ai_checks)에서 정의한 항목 · 프롬프트로 보고내역을 검증한다.
# 항목마다 적합/부적합과 사유를 돌려준다. 모델 응답이 JSON 이 아니거나 항목이 빠지면 그 항목은 부적합(판정 불가)으로 둔다
#   — 검증을 건너뛰지 못하게(견적앱은 이 결과로 결재요청을 막는다).


class VerifyItem(BaseModel):
    code: str = Field(..., max_length=40)
    title: str = Field(..., max_length=200)
    prompt: str = Field(..., min_length=1, max_length=4000)
    level: str = Field("BLOCK", max_length=10)


class VerifyInput(BaseModel):
    report: str = Field(..., min_length=1, max_length=20_000)
    rule_checks: list[CheckResult] = Field(default_factory=list, max_length=30)
    items: list[VerifyItem] = Field(..., min_length=1, max_length=20)


VERIFY_SYSTEM = (
    "너는 세포아소프트 견적 결재 검증자다. 영업담당자가 올린 '견적서 상신 결재상세내역 보고'를 검증 항목마다 판단한다. "
    "각 항목의 판단 기준(프롬프트)만 따른다. 보고내역에 없는 사실은 지어내지 않는다. "
    "출력은 JSON 하나만 쓴다(설명 · 코드블록 없이): "
    '{"results":[{"code":"항목 코드","ok":true|false,"reason":"한국어 한두 문장 — 부적합이면 무엇을 고쳐야 하는지"}]}. '
    "모든 항목 코드에 대해 결과를 하나씩 쓴다."
)


def _parse_results(text: str) -> dict[str, dict[str, Any]]:
    import json
    import re

    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        return {}
    try:
        data = json.loads(m.group(0))
    except ValueError:
        return {}
    out: dict[str, dict[str, Any]] = {}
    for r in data.get("results", []) if isinstance(data, dict) else []:
        if isinstance(r, dict) and r.get("code"):
            out[str(r["code"])] = {"ok": r.get("ok") is True, "reason": str(r.get("reason") or "").strip()}
    return out


def _verify(inp: VerifyInput, ctx: dict[str, Any], settings: Settings) -> TaskResult:
    rules = "\n".join(
        f"- [{'통과' if c.ok else ('실패' if c.level == 'BLOCK' else '경고')}] {c.title}{f' — {c.detail}' if c.detail else ''}"
        for c in inp.rule_checks
    ) or "- (없음)"
    items = "\n\n".join(f"### {it.code} — {it.title}\n{it.prompt}" for it in inp.items)
    prompt = (f"## 시스템 규칙 판정(참고)\n{rules}\n\n## 검증 항목\n{items}\n\n"
              f"## 결재 상신용 보고내역\n{inp.report}\n\n위 검증 항목 각각에 대해 JSON 으로 판정하라.")
    r = llm.complete(settings, system=VERIFY_SYSTEM, prompt=prompt, model=ctx.get("options", {}).get("model"), max_tokens=1500)
    if r.stub:
        got = {it.code: {"ok": True, "reason": "[STUB] 시험 모드 — 실제 판정이 아닙니다."} for it in inp.items}
    else:
        got = _parse_results(r.text)
    results = []
    for it in inp.items:
        g = got.get(it.code)
        results.append({"code": it.code, "title": it.title, "level": it.level,
                        "ok": bool(g and g["ok"]),
                        "reason": (g["reason"] if g else "AI 응답에서 이 항목의 판정을 찾지 못했습니다(판정 불가)."),
                        "judged": g is not None})
    return TaskResult(output={"results": results, "stub": r.stub}, model=r.model,
                      input_tokens=r.input_tokens, output_tokens=r.output_tokens)


register(Task(id="quote.verify_checks", app="quote",
              description="결재요청 전 AI 검증 (LLM) — 견적앱이 정의한 검증 항목 · 프롬프트로 보고내역을 항목별 적합/부적합 판정",
              input_model=VerifyInput, handler=_verify, tags=["quote"]))


# ── 예전 견적서에서 견적 항목 뽑기(2026-12-20) ──────────────────────────────────
# 전자인장시스템에서 가져온 날인 완료 견적서(PDF 글자)를 읽어 고객사 · 솔루션 · 구축형태 · 금액을 돌려준다.
# 시스템 프롬프트는 CLI 모드에서 명령줄 인자로 넘어간다 — Windows cmd 가 해석하는 세로줄 글자를 쓰지 않는다.
# 견적앱의 '인장 동기화'가 가져온 견적(IM…)의 빈 칸을 채우는 데 쓴다. 글에 없는 값은 빈 값 · 0 으로 둔다(지어내지 않는다).


class ExtractQuoteInput(BaseModel):
    #: 견적서 PDF 에서 뽑은 글자(앞 몇 쪽)
    text: str = Field(..., min_length=1, max_length=30_000)
    #: 인장시스템 신청명 · 파일 이름 — 고객사 · 솔루션을 짐작하는 보조 단서
    subject: str = Field("", max_length=300)
    file_name: str = Field("", max_length=300)


EXTRACT_SYSTEM = (
    "너는 세포아소프트 견적서를 읽어 항목을 뽑는 도구다. 견적서 글자(PDF 에서 뽑아 줄 순서가 흐트러져 있다)를 읽고 JSON 하나만 출력한다"
    "(설명 · 코드블록 없이): "
    '{"customer":"고객사명","solution":"코드","deployment":"코드",'
    '"onetime_amount":0,"monthly_amount":0,"purpose":"견적용도 한 줄"}. '
    "solution 코드는 EXPENSE, PROCURE, SEAL 중 하나이고 deployment 코드는 ONPREM, SAAS, PCLOUD 중 하나다(모르면 빈 문자열). "
    "규칙 — customer: 수신처(고객사) 이름만. 세포아소프트 · 담당 영업사원 이름은 고객사가 아니다. "
    "solution: 경비관리 · 무전표 · e-Accounting · Expense 는 EXPENSE, 전자구매 · SRM · 구매 · Sourcing · Ordering 은 PROCURE, "
    "전자인장 · 인장관리 · 전자계약 은 SEAL. "
    "deployment: 클라우드서비스 · SaaS · 월 사용료 중심이면 SAAS, 고객 전용 프라이빗 클라우드로 전체를 구성하면 PCLOUD, "
    "구축형 · 온프레미스 · 라이선스 일시불이면 ONPREM. "
    "onetime_amount: 부가세 별도 일시불 합계(셋업비 · 구축비 · 라이선스 · 개발비)를 원 단위 정수로. "
    "monthly_amount: 부가세 별도 월 사용료 합계를 원 단위 정수로. "
    "견적서 머리의 큰 금액(₩ 로 시작)을 우선한다. 글에서 확인할 수 없는 값은 빈 문자열 또는 0 으로 둔다."
)


def _extract_quote(inp: ExtractQuoteInput, ctx: dict[str, Any], settings: Settings) -> TaskResult:
    import json
    import re

    prompt = f"## 신청명\n{inp.subject or '-'}\n\n## 파일 이름\n{inp.file_name or '-'}\n\n## 견적서 글자\n{inp.text}\n\n위 견적서의 항목을 JSON 으로 뽑아라."
    r = llm.complete(settings, system=EXTRACT_SYSTEM, prompt=prompt, model=ctx.get("options", {}).get("model"), max_tokens=500)
    data: dict[str, Any] = {}
    if not r.stub:
        m = re.search(r"\{.*\}", r.text, re.S)
        if m:
            try:
                got = json.loads(m.group(0))
                data = got if isinstance(got, dict) else {}
            except ValueError:
                data = {}

    def money(v: Any) -> int:
        try:
            n = int(float(str(v).replace(",", "").strip() or 0))
        except ValueError:
            return 0
        return n if n > 0 else 0

    solution = str(data.get("solution") or "").strip().upper()
    deployment = str(data.get("deployment") or "").strip().upper()
    out = {
        "customer": str(data.get("customer") or "").strip()[:150],
        "solution": solution if solution in ("EXPENSE", "PROCURE", "SEAL") else "",
        "deployment": deployment if deployment in ("ONPREM", "SAAS", "PCLOUD") else "",
        "onetime_amount": money(data.get("onetime_amount")),
        "monthly_amount": money(data.get("monthly_amount")),
        "purpose": str(data.get("purpose") or "").strip()[:200],
        "parsed": bool(data),
        "stub": r.stub,
    }
    return TaskResult(output=out, model=r.model, input_tokens=r.input_tokens, output_tokens=r.output_tokens)


register(Task(id="quote.extract_quote", app="quote",
              description="예전 견적서 글자에서 고객사 · 솔루션 · 구축형태 · 금액 뽑기 (LLM) — 인장시스템에서 가져온 견적의 빈 칸을 채운다",
              input_model=ExtractQuoteInput, handler=_extract_quote, tags=["quote"]))
