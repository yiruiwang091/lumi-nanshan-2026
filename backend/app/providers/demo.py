"""Deterministic provider for frontend integration without cloud credentials."""

from __future__ import annotations

import hashlib
from typing import List, Optional

from backend.app.models import (
    AnalysisResponse,
    AnalyzeRequest,
    BilingualCard,
    BilingualText,
    ExtractedTerm,
    TranscriptionResponse,
)


DEMO_TRANSCRIPT = (
    "A vector embedding maps text into a high-dimensional space where semantic "
    "similarity becomes geometric distance. A transformer then uses self-attention "
    "to decide which tokens matter to one another."
)


class DemoProvider:
    """Canned, clearly labelled behavior for local UI work and demos."""

    name = "demo"

    async def transcribe(
        self,
        audio: bytes,
        *,
        media_type: str,
        language: Optional[str] = None,
        context: Optional[str] = None,
    ) -> TranscriptionResponse:
        return TranscriptionResponse(
            transcript=DEMO_TRANSCRIPT,
            detected_language="en",
            emotion="neutral",
            duration_seconds=12,
            model="demo-asr",
        )

    async def analyze(self, request: AnalyzeRequest) -> AnalysisResponse:
        source = request.transcript.strip().splitlines()[0][:500]
        concepts = [
            {
                "canonical": "vector embedding",
                "zh": "向量嵌入",
                "en": "Vector embedding",
                "category": "machine learning",
                "definition_zh": "把文本或其他对象表示成一组数字，使相似对象在数学空间中彼此接近。",
                "definition_en": "A numeric representation that places similar objects near each other in a mathematical space.",
                "relevance_zh": f"对{request.listener_major}而言，它把难以直接计算的语义变成可比较的数据。",
                "relevance_en": f"For {request.listener_major}, it turns meaning into data that software can compare.",
                "analogy_zh": "像给每个概念一个地图坐标；意思越接近，坐标也越接近。",
                "analogy_en": "It is like giving every idea map coordinates: related ideas receive nearby locations.",
                "tags": ["AI", "representation"],
            },
            {
                "canonical": "self-attention",
                "zh": "自注意力",
                "en": "Self-attention",
                "category": "machine learning",
                "definition_zh": "一种让序列中每个位置衡量其他位置相关性的机制。",
                "definition_en": "A mechanism that lets each position in a sequence weigh the relevance of every other position.",
                "relevance_zh": f"对{request.listener_major}而言，它展示了模型如何动态选择上下文，而不是只按固定顺序处理信息。",
                "relevance_en": f"For {request.listener_major}, it shows how a model selects context dynamically instead of following only a fixed order.",
                "analogy_zh": "像讨论会中的每个人都能决定此刻最该听谁发言。",
                "analogy_en": "It is like everyone in a meeting deciding whose comment matters most at that moment.",
                "tags": ["AI", "transformer"],
            },
        ]

        terms: List[ExtractedTerm] = []
        cards: List[BilingualCard] = []
        for index, concept in enumerate(concepts[: request.max_terms]):
            digest = hashlib.sha256(concept["canonical"].encode("utf-8")).hexdigest()[:10]
            term_id = f"term-{digest}"
            terms.append(
                ExtractedTerm(
                    id=term_id,
                    canonical=concept["canonical"],
                    name=BilingualText(zh=concept["zh"], en=concept["en"]),
                    category=concept["category"],
                    source_quote=source if index == 0 else source,
                    importance=0.95 - index * 0.08,
                )
            )
            cards.append(
                BilingualCard(
                    id=f"card-{digest}",
                    term_id=term_id,
                    title=BilingualText(zh=concept["zh"], en=concept["en"]),
                    definition=BilingualText(
                        zh=concept["definition_zh"],
                        en=concept["definition_en"],
                    ),
                    relevance=BilingualText(
                        zh=concept["relevance_zh"],
                        en=concept["relevance_en"],
                    ),
                    analogy=BilingualText(
                        zh=concept["analogy_zh"],
                        en=concept["analogy_en"],
                    ),
                    tags=concept["tags"],
                )
            )
        return AnalysisResponse(
            listener_major=request.listener_major,
            terms=terms,
            cards=cards,
            model="demo-text",
        )
