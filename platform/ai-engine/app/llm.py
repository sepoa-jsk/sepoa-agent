"""LLM 호출 계층. 모든 작업은 이 모듈을 통해서만 모델을 부른다.

- stub 모드: API 키 없이 고정 형식의 응답을 돌려준다. 개발·테스트·Java 연동 확인용.
- anthropic 모드: Anthropic Messages API 호출.
- cli 모드(테스트 기간): API 키 없이 이 PC 에 로그인된 Claude Code CLI 를 `claude -p` 로 부른다.
  도구 · MCP · 세션 저장 없이 한 번 답만 받는다. 로그인은 사람이 `claude` 에서 /login 으로 한다.

사용량(토큰)은 항상 돌려준다. 업무 앱이 비용을 기록할 수 있게 하기 위함이다.
"""

from __future__ import annotations

from dataclasses import dataclass

from .config import Settings


@dataclass
class LlmResult:
    text: str
    model: str
    input_tokens: int
    output_tokens: int
    stub: bool


class LlmError(RuntimeError):
    """모델 호출 실패. 조용히 빈 문자열을 돌려주지 않고 예외로 올린다."""


def complete(settings: Settings, *, system: str, prompt: str, model: str | None = None,
             max_tokens: int | None = None) -> LlmResult:
    model = model or settings.ai_model
    max_tokens = max_tokens or settings.ai_max_tokens

    if settings.llm_mode == "stub":
        head = prompt.strip().replace("\n", " ")[:80]
        return LlmResult(text=f"[STUB] {head}", model=f"stub:{model}",
                         input_tokens=len(prompt) // 4, output_tokens=0, stub=True)

    if settings.llm_mode == "cli":
        return _complete_cli(settings, system=system, prompt=prompt, model=model)

    if not settings.anthropic_api_key:
        raise LlmError("LLM_MODE=anthropic 인데 ANTHROPIC_API_KEY 가 비어 있습니다")

    import anthropic  # 지연 import — stub 모드에서는 SDK 초기화 비용을 쓰지 않는다

    client = anthropic.Anthropic(api_key=settings.anthropic_api_key)
    try:
        msg = client.messages.create(
            model=model, max_tokens=max_tokens, system=system,
            messages=[{"role": "user", "content": prompt}],
        )
    except anthropic.APIError as e:  # pragma: no cover — 실제 API 오류 경로
        raise LlmError(f"Anthropic API 오류: {e}") from e

    text = "".join(b.text for b in msg.content if getattr(b, "type", "") == "text")
    return LlmResult(text=text, model=msg.model, input_tokens=msg.usage.input_tokens,
                     output_tokens=msg.usage.output_tokens, stub=False)


def _complete_cli(settings: Settings, *, system: str, prompt: str, model: str) -> LlmResult:
    """`claude -p --output-format json` — 프롬프트는 표준입력으로 넘긴다(명령줄 길이 제한 · 따옴표 문제 없음).
    작업 폴더는 빈 임시 폴더라 레포의 CLAUDE.md 를 읽지 않는다. max_tokens 는 CLI 에 없어 쓰지 않는다."""
    import shutil
    import subprocess
    import tempfile

    exe = shutil.which(settings.claude_cli) or settings.claude_cli
    cmd = [exe, "-p", "--output-format", "json", "--tools", "", "--strict-mcp-config",
           "--no-session-persistence", "--system-prompt", system, "--model", model]
    try:
        with tempfile.TemporaryDirectory(prefix="ai-engine-cli-") as cwd:
            p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding="utf-8",
                               cwd=cwd, timeout=settings.claude_cli_timeout)
    except FileNotFoundError as e:
        raise LlmError(f"Claude CLI({settings.claude_cli})를 찾지 못했습니다") from e
    except subprocess.TimeoutExpired as e:
        raise LlmError(f"Claude CLI 가 {settings.claude_cli_timeout}초 안에 답하지 않았습니다") from e
    return _parse_cli(p.stdout, p.stderr, p.returncode, model)


def _parse_cli(stdout: str, stderr: str, code: int, model: str) -> LlmResult:
    import json

    try:
        data = json.loads(stdout.strip().splitlines()[-1]) if stdout.strip() else {}
    except ValueError:
        data = {}
    if not data or data.get("is_error") or code != 0:
        msg = str(data.get("result") or stderr or stdout or f"종료 코드 {code}").strip()[:300]
        if "authenticate" in msg.lower() or data.get("api_error_status") == 401:
            msg += " — 이 PC 에서 `claude` 를 실행해 /login 으로 다시 로그인하세요"
        raise LlmError(f"Claude CLI 오류: {msg}")
    usage = data.get("usage") or {}
    used = next(iter((data.get("modelUsage") or {}).keys()), "") or model
    return LlmResult(text=str(data.get("result") or ""), model=f"cli:{used}",
                     input_tokens=int(usage.get("input_tokens") or 0) + int(usage.get("cache_read_input_tokens") or 0)
                     + int(usage.get("cache_creation_input_tokens") or 0),
                     output_tokens=int(usage.get("output_tokens") or 0), stub=False)
