"""Alibaba Cloud Model Studio (Qwen) integration."""

from __future__ import annotations

import base64
import hashlib
import json
from typing import Any, Dict, List, Optional

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.app.config import Settings
from backend.app.errors import ConfigurationError, InvalidProviderResponse, ProviderError
from backend.app.models import (
    AnalysisResponse,
    AnalyzeRequest,
    BilingualCard,
    BilingualText,
    ExtractedTerm,
    TranscriptionResponse,
)


class _QwenConcept(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    canonical_term: str = Field(min_length=1, max_length=120)
    term_zh: str = Field(min_length=1, max_length=120)
    term_en: str = Field(min_length=1, max_length=120)
    category: str = Field(min_length=1, max_length=80)
    source_quote: str = Field(min_length=1, max_length=500)
    importance: float = Field(ge=0, le=1)
    definition_zh: str = Field(min_length=1, max_length=2_000)
    definition_en: str = Field(min_length=1, max_length=2_000)
    relevance_zh: str = Field(min_length=1, max_length=2_000)
    relevance_en: str = Field(min_length=1, max_length=2_000)
    analogy_zh: str = Field(min_length=1, max_length=2_000)
    analogy_en: str = Field(min_length=1, max_length=2_000)
    tags: List[str] = Field(default_factory=list, max_length=8)


class _QwenAnalysis(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: List[_QwenConcept]


class QwenProvider:
    """HTTP client for Qwen chat completions and native audio recognition."""

    name = "qwen"

    def __init__(
        self,
        settings: Settings,
        *,
        http_client: Optional[httpx.AsyncClient] = None,
    ) -> None:
        self._settings = settings
        self._owns_client = http_client is None
        self._client = http_client or httpx.AsyncClient(
            base_url=settings.base_url,
            timeout=settings.request_timeout_seconds,
        )

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    async def _post_json(self, endpoint: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not self._settings.api_key:
            raise ConfigurationError()

        try:
            response = await self._client.post(
                endpoint,
                headers={
                    "Authorization": f"Bearer {self._settings.api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
        except httpx.TimeoutException as exc:
            raise ProviderError("Qwen timed out before completing the request.") from exc
        except httpx.HTTPError as exc:
            raise ProviderError("Lumi could not reach Qwen.") from exc

        if not response.is_success:
            # Do not return the upstream body: provider errors may contain request
            # details that are inappropriate for a browser response or a log.
            request_id = response.headers.get("x-request-id")
            suffix = f" (request {request_id})" if request_id else ""
            raise ProviderError(f"Qwen returned HTTP {response.status_code}{suffix}.")

        try:
            value = response.json()
        except (ValueError, json.JSONDecodeError) as exc:
            raise InvalidProviderResponse() from exc
        if not isinstance(value, dict):
            raise InvalidProviderResponse()
        return value

    async def transcribe(
        self,
        audio: bytes,
        *,
        media_type: str,
        language: Optional[str] = None,
        context: Optional[str] = None,
    ) -> TranscriptionResponse:
        if self._settings.asr_model in {
            "qwen-audio-3.0-asr-flash",
            "qwen-audio-3.1-asr-flash",
        }:
            return await self._transcribe_native(audio, media_type, language, context)

        data_uri = "data:{};base64,{}".format(
            media_type,
            base64.b64encode(audio).decode("ascii"),
        )
        messages: List[Dict[str, Any]] = []
        if context:
            messages.append({"role": "system", "content": context})
        messages.append(
            {
                "role": "user",
                "content": [
                    {
                        "type": "input_audio",
                        "input_audio": {"data": data_uri},
                    }
                ],
            }
        )
        asr_options: Dict[str, Any] = {"enable_itn": True}
        if language:
            asr_options["language"] = language

        data = await self._post_json(
            "/chat/completions",
            {
                "model": self._settings.asr_model,
                "messages": messages,
                "stream": False,
                "asr_options": asr_options,
            }
        )
        try:
            message = data["choices"][0]["message"]
            transcript = message["content"].strip()
            annotations = message.get("annotations") or []
            audio_info = next(
                (item for item in annotations if item.get("type") == "audio_info"),
                {},
            )
            duration = (data.get("usage") or {}).get("seconds")
            if not transcript:
                raise KeyError("empty transcript")
        except (KeyError, IndexError, AttributeError, TypeError) as exc:
            raise InvalidProviderResponse() from exc

        return TranscriptionResponse(
            transcript=transcript,
            detected_language=audio_info.get("language"),
            emotion=audio_info.get("emotion"),
            duration_seconds=duration,
            model=self._settings.asr_model,
        )

    async def _transcribe_native(
        self,
        audio: bytes,
        media_type: str,
        language: Optional[str],
        context: Optional[str],
    ) -> TranscriptionResponse:
        # Normalize MIME aliases and supply the matching format to DashScope.
        media_type = {
            "audio/mp3": "audio/mpeg",
            "audio/x-wav": "audio/wav",
            "audio/x-m4a": "audio/m4a",
        }.get(media_type, media_type)
        audio_format = "mp3" if media_type == "audio/mpeg" else media_type.split("/", 1)[1]
        data_uri = f"data:{media_type};base64,{base64.b64encode(audio).decode('ascii')}"
        messages: List[Dict[str, Any]] = []
        if context:
            # DashScope accepts up to five user context messages of 400 characters.
            for start in range(0, min(len(context), 2_000), 400):
                messages.append({
                    "role": "user",
                    "content": [{"type": "input_text", "text": context[start:start + 400]}],
                })
        messages.append({
            "role": "user",
            "content": [{"type": "input_audio", "input_audio": {"data": data_uri}}],
        })
        parameters: Dict[str, Any] = {"format": audio_format}
        if language:
            parameters["language_hints"] = [language]

        endpoint = httpx.URL(self._settings.base_url).copy_with(
            path="/api/v1/services/aigc/multimodal-generation/generation",
            query=None,
            fragment=None,
        )
        data = await self._post_json(str(endpoint), {
            "model": self._settings.asr_model,
            "input": {"messages": messages},
            "parameters": parameters,
        })
        try:
            transcript = data["output"]["text"].strip()
            if not transcript:
                raise ValueError("empty transcript")
            return TranscriptionResponse(
                transcript=transcript,
                duration_seconds=(data.get("usage") or {}).get("duration"),
                model=self._settings.asr_model,
            )
        except (KeyError, AttributeError, TypeError, ValueError, ValidationError) as exc:
            raise InvalidProviderResponse() from exc

    async def analyze(self, request: AnalyzeRequest) -> AnalysisResponse:
        system_prompt = (
            "You extract genuinely difficult technical terms from a live talk and teach "
            "them to a listener from the requested academic major. Return one valid JSON "
            "object only. Use concise, natural Chinese and English. Every source_quote "
            "must be copied verbatim from the transcript. Do not invent facts. The JSON "
            "shape is {\"items\": [{\"canonical_term\": str, \"term_zh\": str, "
            "\"term_en\": str, \"category\": str, \"source_quote\": str, "
            "\"importance\": number from 0 to 1, \"definition_zh\": str, "
            "\"definition_en\": str, \"relevance_zh\": str, \"relevance_en\": str, "
            "\"analogy_zh\": str, \"analogy_en\": str, \"tags\": [str]}]}. "
            "The relevance fields must connect the concept to the listener's major. "
            "Return fewer items rather than padding with ordinary words."
        )
        user_prompt = (
            f"Listener major: {request.listener_major}\n"
            f"Maximum terms: {request.max_terms}\n"
            "Transcript:\n"
            f"{request.transcript}"
        )
        data = await self._post_json(
            "/chat/completions",
            {
                "model": self._settings.text_model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "response_format": {"type": "json_object"},
                "temperature": 0.2,
            }
        )
        try:
            content = data["choices"][0]["message"]["content"]
            parsed = _QwenAnalysis.model_validate_json(content)
        except (KeyError, IndexError, TypeError, ValidationError, ValueError) as exc:
            raise InvalidProviderResponse() from exc

        terms: List[ExtractedTerm] = []
        cards: List[BilingualCard] = []
        seen = set()
        normalized_transcript = " ".join(request.transcript.split())
        for item in parsed.items[: request.max_terms]:
            normalized = item.canonical_term.casefold()
            if normalized in seen:
                continue
            if " ".join(item.source_quote.split()) not in normalized_transcript:
                raise InvalidProviderResponse()
            seen.add(normalized)
            digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:10]
            term_id = f"term-{digest}"
            terms.append(
                ExtractedTerm(
                    id=term_id,
                    canonical=item.canonical_term,
                    name=BilingualText(zh=item.term_zh, en=item.term_en),
                    category=item.category,
                    source_quote=item.source_quote,
                    importance=item.importance,
                )
            )
            cards.append(
                BilingualCard(
                    id=f"card-{digest}",
                    term_id=term_id,
                    title=BilingualText(zh=item.term_zh, en=item.term_en),
                    definition=BilingualText(
                        zh=item.definition_zh,
                        en=item.definition_en,
                    ),
                    relevance=BilingualText(
                        zh=item.relevance_zh,
                        en=item.relevance_en,
                    ),
                    analogy=BilingualText(zh=item.analogy_zh, en=item.analogy_en),
                    tags=item.tags,
                )
            )

        return AnalysisResponse(
            listener_major=request.listener_major,
            terms=terms,
            cards=cards,
            model=self._settings.text_model,
        )
