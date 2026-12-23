"""HTTP API for speech recognition and bilingual concept cards."""

from __future__ import annotations

import mimetypes
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional, Tuple

from fastapi import FastAPI, File, Form, Request, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles

from backend.app.config import Settings
from backend.app.errors import InvalidAudio, LumiError
from backend.app.models import (
    AnalysisResponse,
    AnalyzeRequest,
    HealthResponse,
    ProcessResponse,
    TranscriptionResponse,
)
from backend.app.providers import AIProvider
from backend.app.providers.demo import DemoProvider
from backend.app.providers.qwen import QwenProvider
from backend.app.sessions import SessionManager


SUPPORTED_AUDIO_TYPES = {
    "audio/aac",
    "audio/flac",
    "audio/m4a",
    "audio/mp4",
    "audio/mp3",
    "audio/mpeg",
    "audio/ogg",
    "audio/wav",
    "audio/webm",
    "audio/x-m4a",
    "audio/x-wav",
}
LANGUAGE_RE = re.compile(r"^[A-Za-z][A-Za-z0-9-]{0,15}$")


def _choose_media_type(upload: UploadFile) -> str:
    media_type = (upload.content_type or "").lower().split(";", 1)[0]
    if media_type == "application/octet-stream" or not media_type:
        guessed, _ = mimetypes.guess_type(upload.filename or "")
        media_type = (guessed or "").lower()
    if media_type not in SUPPORTED_AUDIO_TYPES:
        raise InvalidAudio(
            "Unsupported audio type. Upload WAV, MP3, M4A, AAC, FLAC, OGG, or WebM audio.",
            status_code=415,
        )
    return media_type


async def _read_audio(upload: UploadFile, settings: Settings) -> Tuple[bytes, str]:
    media_type = _choose_media_type(upload)
    audio = await upload.read(settings.max_audio_bytes + 1)
    await upload.close()
    if not audio:
        raise InvalidAudio("The uploaded audio file is empty.")
    if len(audio) > settings.max_audio_bytes:
        raise InvalidAudio(
            f"Audio is too large. The source file limit is {settings.max_audio_bytes} bytes.",
            status_code=413,
        )
    return audio, media_type


def _normalize_language(language: Optional[str]) -> Optional[str]:
    if language is None or language.strip().lower() == "auto":
        return None
    value = language.strip()
    if not LANGUAGE_RE.fullmatch(value):
        raise InvalidAudio("language must be 'auto' or a short language code such as zh or en")
    return value


def _normalize_context(context: Optional[str]) -> Optional[str]:
    if context is None or not context.strip():
        return None
    value = context.strip()
    if len(value) > 2_000:
        raise InvalidAudio("context must contain at most 2,000 characters")
    return value


def create_app(
    settings: Optional[Settings] = None,
    provider: Optional[AIProvider] = None,
) -> FastAPI:
    settings = settings or Settings.from_env()
    active_provider: AIProvider = (
        provider
        if provider is not None
        else (DemoProvider() if settings.demo_mode else QwenProvider(settings))
    )
    sessions = SessionManager(settings, active_provider)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await sessions.start()
        try:
            yield
        finally:
            await sessions.close()
            close = getattr(active_provider, "aclose", None)
            if close is not None:
                await close()

    app = FastAPI(
        title="Lumi API",
        version="0.1.0",
        description="Speech recognition, technical-term extraction, and bilingual cards.",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.provider = active_provider
    app.state.sessions = sessions
    app.include_router(sessions.router)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @app.exception_handler(LumiError)
    async def handle_lumi_error(_: Request, exc: LumiError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})

    @app.get("/health", response_model=HealthResponse, tags=["system"])
    async def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            provider=active_provider.name,
            qwen_configured=settings.qwen_configured,
            demo_mode=settings.demo_mode,
        )

    @app.post(
        "/api/v1/analyze",
        response_model=AnalysisResponse,
        tags=["concepts"],
    )
    async def analyze(request: AnalyzeRequest) -> AnalysisResponse:
        if len(request.transcript) > settings.max_transcript_chars:
            raise LumiError(
                f"Transcript exceeds the {settings.max_transcript_chars}-character limit.",
                status_code=413,
            )
        return await active_provider.analyze(request)

    @app.post(
        "/api/v1/transcribe",
        response_model=TranscriptionResponse,
        tags=["speech"],
    )
    async def transcribe(
        audio: UploadFile = File(...),
        language: Optional[str] = Form(default="auto"),
        context: Optional[str] = Form(default=None),
    ) -> TranscriptionResponse:
        contents, media_type = await _read_audio(audio, settings)
        return await active_provider.transcribe(
            contents,
            media_type=media_type,
            language=_normalize_language(language),
            context=_normalize_context(context),
        )

    @app.post(
        "/api/v1/process",
        response_model=ProcessResponse,
        tags=["pipeline"],
    )
    async def process(
        audio: UploadFile = File(...),
        listener_major: str = Form(..., min_length=1, max_length=100),
        max_terms: int = Form(default=5, ge=1, le=8),
        language: Optional[str] = Form(default="auto"),
        context: Optional[str] = Form(default=None),
    ) -> ProcessResponse:
        contents, media_type = await _read_audio(audio, settings)
        transcription = await active_provider.transcribe(
            contents,
            media_type=media_type,
            language=_normalize_language(language),
            context=_normalize_context(context),
        )
        analysis = await active_provider.analyze(
            AnalyzeRequest(
                transcript=transcription.transcript,
                listener_major=listener_major,
                max_terms=max_terms,
            )
        )
        return ProcessResponse(transcription=transcription, analysis=analysis)

    frontend = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if (frontend / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="frontend-assets")

    @app.get("/", include_in_schema=False)
    @app.get("/{path:path}", include_in_schema=False)
    async def frontend_page(path: str = ""):
        if path.startswith(("api/", "ws/")) or not (frontend / "index.html").exists():
            raise HTTPException(404, "Not found. Build the frontend with npm run build.")
        return FileResponse(frontend / "index.html")

    return app


app = create_app()
