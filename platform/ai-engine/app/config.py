"""AI 엔진 설정 — 환경변수 또는 platform/ai-engine/.env 에서 읽는다."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # 업무 앱이 보내는 X-Internal-Token 과 비교한다. 비어 있으면 기동 시 실패한다 —
    # 토큰 없이 열린 AI 엔진은 사내망 누구나 LLM 비용을 쓰게 만든다.
    ai_engine_token: str = ""

    llm_mode: Literal["stub", "anthropic", "cli"] = "stub"
    anthropic_api_key: str = ""
    # cli 모드(테스트 기간, 2026-12-16) — API 키 없이 이 PC 에 로그인된 Claude Code CLI(`claude -p`)로 부른다
    claude_cli: str = "claude"
    claude_cli_timeout: int = 110  # 견적앱이 120초에 끊는다 — 그 전에 알맞은 오류로
    ai_model: str = "claude-sonnet-5-5"
    ai_max_tokens: int = 2048


@lru_cache
def get_settings() -> Settings:
    return Settings()
