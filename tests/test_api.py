import hashlib
from typing import Optional

from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.errors import ConfigurationError
from backend.app.main import create_app
from backend.app.models import (
    AnalysisResponse,
    AnalyzeRequest,
    BilingualCard,
    BilingualText,
    ExtractedTerm,
    TranscriptionResponse,
)


class FakeProvider:
    name = "fake"

    async def transcribe(
        self,
        audio: bytes,
        *,
        media_type: str,
        language: Optional[str] = None,
        context: Optional[str] = None,
    ) -> TranscriptionResponse:
        assert audio
        assert media_type == "audio/wav"
        return TranscriptionResponse(
            transcript="Transformers use self-attention.",
            detected_language=language or "en",
            emotion="neutral",
            duration_seconds=1,
            model="fake-asr",
        )

    async def analyze(self, request: AnalyzeRequest) -> AnalysisResponse:
        digest = hashlib.sha256(b"self-attention").hexdigest()[:10]
        term_id = f"term-{digest}"
        bilingual_name = BilingualText(zh="自注意力", en="Self-attention")
        return AnalysisResponse(
            listener_major=request.listener_major,
            terms=[
                ExtractedTerm(
                    id=term_id,
                    canonical="self-attention",
                    name=bilingual_name,
                    category="machine learning",
                    source_quote="Transformers use self-attention.",
                    importance=0.95,
                )
            ],
            cards=[
                BilingualCard(
                    id=f"card-{digest}",
                    term_id=term_id,
                    title=bilingual_name,
                    definition=BilingualText(zh="一种相关性机制。", en="A relevance mechanism."),
                    relevance=BilingualText(zh="连接专业背景。", en="Connects to the major."),
                    analogy=BilingualText(zh="像选择发言者。", en="Like choosing a speaker."),
                    tags=["AI"],
                )
            ],
            model="fake-text",
        )


def make_client(*, max_audio_bytes: int = 1_000) -> TestClient:
    settings = Settings(
        api_key="private-test-key",
        max_audio_bytes=max_audio_bytes,
        cors_origins=("http://localhost:5173",),
    )
    return TestClient(create_app(settings=settings, provider=FakeProvider()))


def test_health_is_safe_and_reports_provider() -> None:
    with make_client() as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "provider": "fake",
        "qwen_configured": True,
        "demo_mode": False,
    }
    assert "private-test-key" not in response.text


def test_analyze_returns_terms_and_joinable_cards() -> None:
    with make_client() as client:
        response = client.post(
            "/api/v1/analyze",
            json={
                "transcript": "Transformers use self-attention.",
                "listener_major": "architecture",
                "max_terms": 3,
            },
        )

    assert response.status_code == 200
    body = response.json()
    assert body["listener_major"] == "architecture"
    assert body["cards"][0]["term_id"] == body["terms"][0]["id"]
    assert body["cards"][0]["definition"]["zh"]
    assert body["cards"][0]["definition"]["en"]


def test_process_runs_audio_to_cards_pipeline() -> None:
    with make_client() as client:
        response = client.post(
            "/api/v1/process",
            data={
                "listener_major": "industrial design",
                "max_terms": "2",
                "language": "en",
            },
            files={"audio": ("clip.wav", b"RIFF-audio", "audio/wav")},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["transcription"]["transcript"] == "Transformers use self-attention."
    assert body["analysis"]["listener_major"] == "industrial design"
    assert body["analysis"]["cards"]


def test_rejects_oversized_audio_before_provider_call() -> None:
    with make_client(max_audio_bytes=4) as client:
        response = client.post(
            "/api/v1/transcribe",
            files={"audio": ("clip.wav", b"12345", "audio/wav")},
        )

    assert response.status_code == 413
    assert response.json()["detail"].startswith("Audio is too large")


def test_rejects_non_audio_upload() -> None:
    with make_client() as client:
        response = client.post(
            "/api/v1/transcribe",
            files={"audio": ("notes.txt", b"not audio", "text/plain")},
        )

    assert response.status_code == 415


class MissingKeyProvider(FakeProvider):
    name = "qwen"

    async def analyze(self, request: AnalyzeRequest) -> AnalysisResponse:
        raise ConfigurationError()


def test_missing_key_is_a_safe_service_unavailable_response() -> None:
    settings = Settings(api_key=None)
    app = create_app(settings=settings, provider=MissingKeyProvider())

    with TestClient(app) as client:
        response = client.post(
            "/api/v1/analyze",
            json={
                "transcript": "A technical transcript.",
                "listener_major": "design",
            },
        )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "Qwen is not configured. Set DASHSCOPE_API_KEY or enable LUMI_DEMO_MODE."
    }


def test_demo_mode_runs_full_pipeline_without_a_key() -> None:
    settings = Settings(api_key=None, demo_mode=True)
    app = create_app(settings=settings)

    with TestClient(app) as client:
        health = client.get("/health")
        response = client.post(
            "/api/v1/process",
            data={"listener_major": "architecture", "max_terms": "2"},
            files={"audio": ("clip.wav", b"RIFF-demo", "audio/wav")},
        )

    assert health.json()["provider"] == "demo"
    assert health.json()["qwen_configured"] is False
    assert response.status_code == 200
    assert response.json()["analysis"]["cards"]


def test_openapi_publishes_all_frontend_routes() -> None:
    schema = create_app(Settings(demo_mode=True)).openapi()

    assert {
        "/health",
        "/api/v1/transcribe",
        "/api/v1/analyze",
        "/api/v1/process",
    } <= set(schema["paths"])
