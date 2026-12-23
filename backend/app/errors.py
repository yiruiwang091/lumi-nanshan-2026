"""Safe application errors.

Messages in this module may be returned to clients. They must never contain an
API key, request headers, or raw upstream response bodies.
"""

from __future__ import annotations


class LumiError(Exception):
    """Base class for an expected, client-safe failure."""

    def __init__(self, message: str, *, status_code: int = 500) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class ConfigurationError(LumiError):
    def __init__(self) -> None:
        super().__init__(
            "Qwen is not configured. Set DASHSCOPE_API_KEY or enable LUMI_DEMO_MODE.",
            status_code=503,
        )


class ProviderError(LumiError):
    def __init__(self, message: str = "Qwen could not complete the request.") -> None:
        super().__init__(message, status_code=502)


class InvalidProviderResponse(ProviderError):
    def __init__(self) -> None:
        super().__init__("Qwen returned a response that Lumi could not validate.")


class InvalidAudio(LumiError):
    def __init__(self, message: str, *, status_code: int = 422) -> None:
        super().__init__(message, status_code=status_code)
