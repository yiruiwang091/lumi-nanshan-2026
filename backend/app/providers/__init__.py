"""Speech and language model provider interfaces."""

from __future__ import annotations

from typing import Optional, Protocol

from backend.app.models import AnalysisResponse, AnalyzeRequest, TranscriptionResponse


class AIProvider(Protocol):
    name: str

    async def transcribe(
        self,
        audio: bytes,
        *,
        media_type: str,
        language: Optional[str] = None,
        context: Optional[str] = None,
    ) -> TranscriptionResponse:
        ...

    async def analyze(self, request: AnalyzeRequest) -> AnalysisResponse:
        ...
