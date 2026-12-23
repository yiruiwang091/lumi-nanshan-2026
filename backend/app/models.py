"""Public API models shared by the routes and AI providers."""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class BilingualText(StrictModel):
    zh: str = Field(min_length=1, max_length=2_000)
    en: str = Field(min_length=1, max_length=2_000)


class ExtractedTerm(StrictModel):
    id: str = Field(pattern=r"^term-[a-f0-9]{10}$")
    canonical: str = Field(min_length=1, max_length=120)
    name: BilingualText
    category: str = Field(min_length=1, max_length=80)
    source_quote: str = Field(min_length=1, max_length=500)
    importance: float = Field(ge=0, le=1)


class BilingualCard(StrictModel):
    id: str = Field(pattern=r"^card-[a-f0-9]{10}$")
    term_id: str = Field(pattern=r"^term-[a-f0-9]{10}$")
    title: BilingualText
    definition: BilingualText
    relevance: BilingualText
    analogy: BilingualText
    tags: List[str] = Field(default_factory=list, max_length=8)


class AnalyzeRequest(StrictModel):
    transcript: str = Field(min_length=1, max_length=60_000)
    listener_major: str = Field(min_length=1, max_length=100)
    max_terms: int = Field(default=5, ge=1, le=8)


class AnalysisResponse(StrictModel):
    listener_major: str
    terms: List[ExtractedTerm]
    cards: List[BilingualCard]
    model: str


class TranscriptionResponse(StrictModel):
    transcript: str
    detected_language: Optional[str] = None
    emotion: Optional[str] = None
    duration_seconds: Optional[float] = Field(default=None, ge=0)
    model: str


class ProcessResponse(StrictModel):
    transcription: TranscriptionResponse
    analysis: AnalysisResponse


class HealthResponse(StrictModel):
    status: str
    provider: str
    qwen_configured: bool
    demo_mode: bool
