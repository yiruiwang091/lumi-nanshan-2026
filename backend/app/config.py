"""Environment-only settings for the Lumi backend."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Optional, Tuple

from dotenv import load_dotenv


DEFAULT_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1"
DEFAULT_TEXT_MODEL = "qwen3.8-flash"
DEFAULT_ASR_MODEL = "qwen-audio-3.0-asr-flash"
DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"


def _as_bool(value: str) -> bool:
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _as_positive_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None:
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer") from exc
    if value <= 0:
        raise ValueError(f"{name} must be positive")
    return value


@dataclass(frozen=True)
class Settings:
    """Runtime configuration.

    The API key is excluded from ``repr`` so ordinary debug output cannot leak
    it. No endpoint exposes the settings object.
    """

    api_key: Optional[str] = field(default=None, repr=False)
    base_url: str = DEFAULT_BASE_URL
    text_model: str = DEFAULT_TEXT_MODEL
    asr_model: str = DEFAULT_ASR_MODEL
    streaming_asr_model: str = "fun-asr-realtime"
    request_timeout_seconds: int = 60
    # Base64 expands bytes by roughly 4/3. Seven million source bytes remains
    # below Qwen ASR's documented 10 MB encoded-input limit.
    max_audio_bytes: int = 7_000_000
    max_transcript_chars: int = 60_000
    demo_mode: bool = False
    cors_origins: Tuple[str, ...] = (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    )

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(override=False)
        origins = tuple(
            item.strip()
            for item in os.getenv("LUMI_CORS_ORIGINS", DEFAULT_CORS_ORIGINS).split(",")
            if item.strip()
        )
        return cls(
            api_key=os.getenv("DASHSCOPE_API_KEY") or None,
            base_url=os.getenv("DASHSCOPE_BASE_URL", DEFAULT_BASE_URL).rstrip("/"),
            text_model=os.getenv("DASHSCOPE_TEXT_MODEL", DEFAULT_TEXT_MODEL),
            asr_model=os.getenv("DASHSCOPE_ASR_MODEL", DEFAULT_ASR_MODEL),
            streaming_asr_model=os.getenv("DASHSCOPE_STREAMING_ASR_MODEL", "fun-asr-realtime"),
            request_timeout_seconds=_as_positive_int("LUMI_REQUEST_TIMEOUT_SECONDS", 60),
            max_audio_bytes=_as_positive_int("LUMI_MAX_AUDIO_BYTES", 7_000_000),
            max_transcript_chars=_as_positive_int("LUMI_MAX_TRANSCRIPT_CHARS", 60_000),
            demo_mode=_as_bool(os.getenv("LUMI_DEMO_MODE", "false")),
            cors_origins=origins,
        )

    @property
    def qwen_configured(self) -> bool:
        return bool(self.api_key)
