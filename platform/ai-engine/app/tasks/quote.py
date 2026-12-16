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
