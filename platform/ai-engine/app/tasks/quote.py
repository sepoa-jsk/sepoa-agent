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
