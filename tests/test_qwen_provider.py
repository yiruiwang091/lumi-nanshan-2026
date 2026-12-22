import asyncio
import json

import httpx
import pytest

from backend.app.config import Settings
from backend.app.errors import ConfigurationError, ProviderError
from backend.app.models import AnalyzeRequest
from backend.app.providers.qwen import QwenProvider


def test_transcribe_uses_data_uri_and_parses_audio_metadata() -> None:
    async def run() -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            assert request.headers["authorization"] == "Bearer test-key"
            payload = json.loads(request.content)
            audio_data = payload["messages"][0]["content"][0]["input_audio"]["data"]
            assert audio_data.startswith("data:audio/wav;base64,")
            assert payload["asr_options"] == {"enable_itn": True, "language": "zh"}
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": "这是转写结果。",
                                "annotations": [
                                    {
                                        "type": "audio_info",
                                        "language": "zh",
                                        "emotion": "neutral",
                                    }
                                ],
                            }
                        }
                    ],
                    "usage": {"seconds": 2},
                },
            )

        async with httpx.AsyncClient(
            base_url="https://qwen.test/v1",
            transport=httpx.MockTransport(handler),
        ) as client:
            provider = QwenProvider(
                Settings(api_key="test-key", asr_model="qwen3-asr-flash"),
                http_client=client,
            )
            result = await provider.transcribe(
                b"RIFF-test-audio",
                media_type="audio/wav",
                language="zh",
            )

        assert result.transcript == "这是转写结果。"
        assert result.detected_language == "zh"
        assert result.duration_seconds == 2

    asyncio.run(run())


def test_qwen_audio_uses_native_dashscope_api() -> None:
    async def run() -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            assert request.url.path == "/api/v1/services/aigc/multimodal-generation/generation"
            assert request.headers["authorization"] == "Bearer test-key"
            payload = json.loads(request.content)
            assert payload["model"] == "qwen-audio-3.0-asr-flash"
            assert payload["parameters"] == {"format": "wav", "language_hints": ["en"]}
            messages = payload["input"]["messages"]
            assert messages[0]["content"] == [{"type": "input_text", "text": "self-attention"}]
            assert messages[-1]["content"][0]["input_audio"]["data"].startswith("data:audio/wav;base64,")
            return httpx.Response(200, json={
                "output": {"text": "Transformers use self-attention."},
                "usage": {"duration": 3},
            })

        settings = Settings(api_key="test-key", asr_model="qwen-audio-3.0-asr-flash")
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler),
        ) as client:
            result = await QwenProvider(settings, http_client=client).transcribe(
                b"RIFF-test-audio", media_type="audio/x-wav", language="en", context="self-attention",
            )

        assert result.transcript == "Transformers use self-attention."
        assert result.duration_seconds == 3
        assert result.detected_language is None
        assert result.model == "qwen-audio-3.0-asr-flash"

    asyncio.run(run())


def test_analyze_validates_json_and_creates_stable_join_ids() -> None:
    async def run() -> None:
        concept = {
            "canonical_term": "self-attention",
            "term_zh": "自注意力",
            "term_en": "Self-attention",
            "category": "machine learning",
            "source_quote": "Transformers use self-attention.",
            "importance": 0.94,
            "definition_zh": "序列内位置相互计算相关性的机制。",
            "definition_en": "A mechanism for positions in a sequence to weigh one another.",
            "relevance_zh": "它把上下文依赖变成可计算的权重。",
            "relevance_en": "It turns contextual dependence into computable weights.",
            "analogy_zh": "像会议中决定此刻该听谁。",
            "analogy_en": "Like deciding whom to listen to in a meeting.",
            "tags": ["AI", "transformer"],
        }

        def handler(request: httpx.Request) -> httpx.Response:
            payload = json.loads(request.content)
            assert payload["response_format"] == {"type": "json_object"}
            assert "computer science" in payload["messages"][1]["content"]
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps({"items": [concept, concept]})
                            }
                        }
                    ]
                },
            )

        async with httpx.AsyncClient(
            base_url="https://qwen.test/v1",
            transport=httpx.MockTransport(handler),
        ) as client:
            provider = QwenProvider(Settings(api_key="test-key"), http_client=client)
            result = await provider.analyze(
                AnalyzeRequest(
                    transcript="Transformers use self-attention.",
                    listener_major="computer science",
                    max_terms=5,
                )
            )

        assert len(result.terms) == 1
        assert len(result.cards) == 1
        assert result.cards[0].term_id == result.terms[0].id
        assert result.cards[0].id.removeprefix("card-") == result.terms[0].id.removeprefix("term-")

    asyncio.run(run())


def test_missing_key_fails_before_network_call() -> None:
    async def run() -> None:
        provider = QwenProvider(Settings(api_key=None))
        try:
            with pytest.raises(ConfigurationError):
                await provider.analyze(
                    AnalyzeRequest(
                        transcript="A technical transcript.",
                        listener_major="design",
                    )
                )
        finally:
            await provider.aclose()

    asyncio.run(run())


def test_upstream_error_does_not_expose_key_or_body() -> None:
    async def run() -> str:
        secret = "never-show-this-key"

        def handler(_: httpx.Request) -> httpx.Response:
            return httpx.Response(401, json={"message": f"bad key {secret}"})

        async with httpx.AsyncClient(
            base_url="https://qwen.test/v1",
            transport=httpx.MockTransport(handler),
        ) as client:
            provider = QwenProvider(Settings(api_key=secret), http_client=client)
            with pytest.raises(ProviderError) as caught:
                await provider.analyze(
                    AnalyzeRequest(
                        transcript="A technical transcript.",
                        listener_major="design",
                    )
                )
        return str(caught.value)

    message = asyncio.run(run())
    assert "never-show-this-key" not in message
    assert "bad key" not in message
    assert "HTTP 401" in message
