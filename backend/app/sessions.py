"""Isolated in-memory sessions with authenticated control and private AI events."""
from __future__ import annotations

import asyncio
import json
import ipaddress
import os
import re
import secrets
import socket
import subprocess
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, ValidationError

from backend.app.live import LiveRoom
from backend.app.session_ai import MAJORS, SessionAI
from backend.app.streaming import DevelopmentASR, StreamingASR, SAVED_SENTENCES

ROOT = Path(__file__).resolve().parents[2]
SLIDES = json.loads((ROOT / "shared" / "slides.json").read_text(encoding="utf-8"))
CONCEPTS = {concept["id"]: {**concept, "slide_id": slide["id"]}
            for slide in SLIDES for concept in slide["concepts"]}
EXPIRY = 6 * 3600


class CreateSession(BaseModel):
    title: str = Field(default="探索 LED 显示技术 · Exploring LED Display Technology", min_length=1, max_length=120)
    language: str = Field(default="auto", pattern=r"^(auto|zh|en)$")
    topic: str = Field(default="", max_length=500)
    development: bool = False
    live: bool = False


class JoinSession(BaseModel):
    major: str
    background: str = Field(default="", max_length=120)


class ClientEvent(BaseModel):
    type: str = Field(max_length=40)
    id: Optional[str] = Field(default=None, max_length=100)
    payload: Dict[str, Any] = Field(default_factory=dict)


class Hello(BaseModel):
    type: str
    role: str = Field(pattern=r"^(presenter|display|listener)$")
    token: str = Field(default="", max_length=160)


@dataclass(eq=False)
class Peer:
    ws: WebSocket
    role: str
    listener: Optional[str] = None
    authorized: bool = False
    queue: asyncio.Queue = field(default_factory=lambda: asyncio.Queue(maxsize=64))
    seen: List[str] = field(default_factory=list)
    last_pointer: float = 0

    def emit(self, event):
        if self.queue.full():
            if event.get("type") in ("pointer_moved", "transcript_partial", "session_state"):
                return
            self.queue.get_nowait()
        self.queue.put_nowait(event)

    async def writer(self):
        while True:
            await self.ws.send_json(await self.queue.get())


@dataclass
class Listener:
    id: str
    token: str
    major: str
    background: str
    card: Optional[Dict] = None
    card_context: Optional[Dict] = None
    comparison: Optional[Dict] = None
    question: Optional[Dict] = None
    generation: int = 0
    jobs: Dict[str, asyncio.Task] = field(default_factory=dict)


@dataclass
class Session:
    id: str
    presenter_token: str
    title: str
    language: str
    topic: str
    development: bool
    created: float = field(default_factory=time.monotonic)
    updated: float = field(default_factory=time.monotonic)
    slide: int = 0
    pointer: Optional[Dict] = None
    spotlight: bool = False
    selected: Optional[Dict] = None
    selected_manual: bool = False
    status: str = "ready"
    source: str = "idle"
    capture_requested: bool = False
    audio_level: float = 0
    peers: set = field(default_factory=set)
    profiles: Dict[str, Listener] = field(default_factory=dict)
    transcript: List[str] = field(default_factory=list)
    partial: str = ""
    feedback: Dict[str, set] = field(default_factory=dict)
    explained: List[str] = field(default_factory=list)
    cache: Dict[str, Dict] = field(default_factory=dict)
    last_auto: float = 0
    extraction: Optional[asyncio.Task] = None
    saved_task: Optional[asyncio.Task] = None
    stream: Any = None
    audio_owner: Optional[Peer] = None
    room: Optional[LiveRoom] = None

    def public(self) -> Dict:
        return {
            "id": self.id, "title": self.title, "language": self.language,
            "status": self.status, "source": self.source, "development": self.development,
            "slide": self.slide, "pointer": self.pointer, "spotlight": self.spotlight,
            "selected": self.selected, "selected_manual": self.selected_manual,
            "listener_count": len({p.listener for p in self.peers if p.listener}),
            "presenter_connected": any(p.authorized for p in self.peers),
            "transcript": self.transcript[-20:], "partial": self.partial,
            "capture_requested": self.capture_requested, "audio_active": self.audio_owner is not None,
            "audio_level": self.audio_level,
            "feedback": {key: len(votes) for key, votes in self.feedback.items()},
        }

    def broadcast(self, kind):
        self.updated = time.monotonic()
        event = {"type": kind, "state": self.public()}
        for peer in tuple(self.peers):
            peer.emit(event)

    def private(self, listener_id, kind, payload):
        event = {"type": kind, **payload}
        for peer in tuple(self.peers):
            if peer.listener == listener_id:
                peer.emit(event)

    def private_state(self, listener):
        return {"major": listener.major, "card": listener.card,
                "comparison": listener.comparison, "question": listener.question}

    def context(self):
        return "\n".join(self.transcript[-10:])[-5000:]

    def cancel_jobs(self):
        for profile in self.profiles.values():
            for job in profile.jobs.values():
                job.cancel()
        if self.room:
            self.room.close()
        if self.extraction:
            self.extraction.cancel()
        if self.saved_task and self.saved_task is not asyncio.current_task():
            self.saved_task.cancel()

    async def stop_audio(self):
        stream, self.stream = self.stream, None
        self.audio_owner = None
        self.audio_level = 0
        self.capture_requested = False
        if stream:
            await stream.finish()

    async def end(self):
        self.status = "ended"
        self.cancel_jobs()
        await self.stop_audio()
        if self.room:
            self.room.clear()
        self.transcript.clear()
        self.partial = ""
        self.selected = None
        self.cache.clear()
        self.feedback.clear()
        for listener in self.profiles.values():
            listener.background = ""
            listener.card = listener.comparison = listener.question = None
            listener.card_context = None
            self.private(listener.id, "private_state", self.private_state(listener))
        self.profiles.clear()
        self.broadcast("session_ended")


class SessionManager:
    def __init__(self, settings, provider):
        self.settings = settings
        self.provider = provider
        self.ai_gate = None
        self.sessions: Dict[str, Session] = {}
        self.router = APIRouter()
        self.router.add_api_route("/api/v1/sessions", self.create, methods=["POST"])
        self.router.add_api_route("/api/v1/sessions/{session_id}", self.get, methods=["GET"])
        self.router.add_api_route("/api/v1/sessions/{session_id}/join", self.join, methods=["POST"])
        self.router.add_api_route("/api/v1/network", self.network, methods=["GET"])
        self.router.add_api_websocket_route("/ws/{session_id}", self.connect)
        self.cleanup_task = None

    async def start(self):
        self.ai_gate = asyncio.Semaphore(6)
        self.cleanup_task = asyncio.create_task(self.cleanup())

    async def close(self):
        if self.cleanup_task:
            self.cleanup_task.cancel()
            await asyncio.gather(self.cleanup_task, return_exceptions=True)
        for session in self.sessions.values():
            session.cancel_jobs()
            if session.stream:
                await session.stream.close()

    async def cleanup(self):
        while True:
            await asyncio.sleep(60)
            now = time.monotonic()
            for key, session in list(self.sessions.items()):
                limit = 600 if session.status == "ended" else EXPIRY
                if now - session.updated > limit:
                    await session.end()
                    for peer in tuple(session.peers):
                        await peer.ws.close(code=4004)
                    self.sessions.pop(key, None)

    async def network(self):
        configured = os.getenv("LUMI_LAN_IP", "")
        if configured:
            try:
                return {"lan_ip": str(ipaddress.IPv4Address(configured))}
            except ValueError:
                pass
        # Prefer physical Wi-Fi/Ethernet addresses over VPN/tunnel routes.
        try:
            command = ["ipconfig"] if sys.platform == "win32" else ["ifconfig"]
            result = await asyncio.to_thread(subprocess.run, command, capture_output=True, text=True, timeout=3)
            addresses = []
            interface = ""
            for line in result.stdout.splitlines():
                if line and not line[0].isspace():
                    interface = line.split(":")[0]
                if sys.platform != "win32" and not re.match(r"^(en\d+|eth\d+|wlan\d+|wlp|enp)", interface):
                    continue
                if "vEthernet" in interface:  # WSL/Hyper-V: phones cannot reach it.
                    continue
                match = re.search(r"(?:\binet\s+|IPv4[^:]*:\s*)(\d+\.\d+\.\d+\.\d+)", line)
                if match:
                    ip = ipaddress.IPv4Address(match.group(1))
                    if ip.is_private and not ip.is_loopback and not ip.is_link_local:
                        wireless = re.search(r"WLAN|Wi-?Fi|Wireless|无线", interface, re.I)
                        addresses.insert(0 if wireless else len(addresses), str(ip))
            if addresses:
                return {"lan_ip": addresses[0]}
        except (OSError, subprocess.SubprocessError, ValueError):
            pass
        address = "127.0.0.1"
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
                sock.connect(("192.0.2.1", 80))
                address = sock.getsockname()[0]
        except OSError:
            pass
        return {"lan_ip": address}

    async def create(self, request: CreateSession):
        if len(self.sessions) >= 50:
            raise HTTPException(503, "Too many active sessions")
        code = f"{secrets.randbelow(900000) + 100000}"
        while code in self.sessions:
            code = f"{secrets.randbelow(900000) + 100000}"
        session = Session(code, secrets.token_urlsafe(32), request.title, request.language, request.topic,
                          request.development or self.settings.demo_mode or not self.settings.qwen_configured)
        if request.live:
            session.room = LiveRoom(session, self)
        self.sessions[code] = session
        return {**session.public(), "presenter_token": session.presenter_token}

    def lookup(self, session_id):
        session = self.sessions.get(session_id)
        if not session:
            raise HTTPException(404, "Session not found / 讲解不存在")
        return session

    async def get(self, session_id: str):
        return self.lookup(session_id).public()

    async def join(self, session_id: str, request: JoinSession):
        session = self.lookup(session_id)
        if session.status == "ended":
            raise HTTPException(410, "Session ended / 讲解已结束")
        if request.major not in MAJORS:
            raise HTTPException(422, "Unknown academic background")
        if len(session.profiles) >= 100:
            raise HTTPException(503, "Session is full")
        listener = Listener(secrets.token_urlsafe(12), secrets.token_urlsafe(32), request.major, request.background)
        session.profiles[listener.id] = listener
        return {"listener_id": listener.id, "listener_token": listener.token}

    async def connect(self, ws: WebSocket, session_id: str):
        await ws.accept()
        session = self.sessions.get(session_id)
        if not session:
            await ws.close(code=4004)
            return
        peer = None
        writer = None
        try:
            hello = Hello.model_validate(await asyncio.wait_for(ws.receive_json(), 8))
            if hello.type != "hello":
                raise ValueError("hello required")
            authorized = bool(hello.token and secrets.compare_digest(hello.token, session.presenter_token))
            listener = next((profile for profile in session.profiles.values()
                             if hello.token and secrets.compare_digest(hello.token, profile.token)), None)
            if (hello.role == "presenter" and not authorized) or (hello.role == "listener" and listener is None):
                await ws.close(code=4003)
                return
            peer = Peer(ws, hello.role, listener.id if hello.role == "listener" else None,
                        authorized and hello.role in ("presenter", "display"))
            session.peers.add(peer)
            writer = asyncio.create_task(peer.writer())
            peer.emit({"type": "session_joined", "state": session.public(), "authorized": peer.authorized})
            if session.room:
                peer.emit(session.room.snapshot(peer.listener))
            if listener and peer.listener:
                peer.emit({"type": "private_state", **session.private_state(listener)})
                if session.selected and not listener.card:
                    self.launch_explanation(session, listener, session.selected)
            session.broadcast("listener_joined" if peer.listener else "session_state")
            while True:
                message = await ws.receive()
                if message["type"] == "websocket.disconnect":
                    break
                if message.get("bytes") is not None:
                    if session.audio_owner is peer and session.stream and len(message["bytes"]) <= 64000:
                        await session.stream.send(message["bytes"])
                    continue
                raw = message.get("text") or ""
                if len(raw) > 8192:
                    continue
                try:
                    event = ClientEvent.model_validate_json(raw)
                    if event.id:
                        if event.id in peer.seen:
                            continue
                        peer.seen = (peer.seen + [event.id])[-128:]
                    await self.handle(session, peer, event)
                except (ValidationError, ValueError, TypeError, KeyError):
                    peer.emit({"type": "error", "message": "Invalid event / 无效操作"})
                except Exception:
                    peer.emit({"type": "error", "message": "Operation failed. Retry / 操作失败，请重试"})
        except (WebSocketDisconnect, asyncio.TimeoutError, ValidationError, ValueError):
            pass
        finally:
            if peer:
                session.peers.discard(peer)
                if session.audio_owner is peer:
                    await session.stop_audio()
                    if session.status != "ended":
                        session.status = "paused"
                if session.room and session.status != "ended":
                    await session.room.left(peer)
                session.broadcast("listener_left" if peer.listener else "session_state")
            if writer:
                writer.cancel()
                await asyncio.gather(writer, return_exceptions=True)

    def choose(self, session, concept, manual):
        if not session.selected or session.selected["id"] != concept["id"]:
            for profile in session.profiles.values():
                profile.generation += 1
                for job in profile.jobs.values():
                    job.cancel()
        session.selected = concept
        session.selected_manual = manual
        session.broadcast("concept_selected" if manual else "concept_detected")

    def launch_explanation(self, session, profile, concept):
        profile.generation += 1
        generation = profile.generation
        for key in ("card", "comparison", "question"):
            old = profile.jobs.pop(key, None)
            if old:
                old.cancel()
        profile.comparison = profile.question = None
        profile.jobs["card"] = asyncio.create_task(self.explain(session, profile, concept, generation))

    async def explain(self, session, profile, concept, generation):
        session.private(profile.id, "explanation_pending", {"concept_id": concept["id"]})
        try:
            context = session.context()
            slide = {**SLIDES[session.slide], "topic": session.topic}
            snapshot = {"concept": concept, "transcript": context, "slide": slide}
            key = json.dumps([concept, profile.major, profile.background, context, slide["id"]], ensure_ascii=False)
            card = session.cache.get(key)
            if not card:
                async with self.ai_gate:
                    card = await SessionAI(self.provider, session.development).explain(
                        concept, context, slide, profile.major, profile.background)
                if len(session.cache) >= 100:
                    session.cache.pop(next(iter(session.cache)))
                session.cache[key] = card
            if profile.generation == generation and session.status != "ended":
                profile.card = card
                profile.card_context = snapshot
                session.private(profile.id, "card_ready", {"card": card})
        except asyncio.CancelledError:
            raise
        except Exception:
            if profile.generation == generation:
                session.private(profile.id, "error", {"message": "AI explanation failed. Retry / AI 解释失败，请重试"})

    def explain_all(self, session):
        if not session.selected:
            return
        session.explained = (session.explained + [session.selected["term_en"]])[-30:]
        session.broadcast("explanation_requested")
        for profile in session.profiles.values():
            self.launch_explanation(session, profile, dict(session.selected))

    async def alternative(self, session, profile, target, concept, generation, original):
        try:
            snapshot = profile.card_context or {"concept": concept, "transcript": session.context(), "slide": SLIDES[session.slide]}
            async with self.ai_gate:
                card = await SessionAI(self.provider, session.development).explain(
                    snapshot["concept"], snapshot["transcript"], snapshot["slide"], target, profile.background)
            if profile.generation != generation or session.status == "ended":
                return
            profile.comparison = {"original": original, "alternative": card}
            session.private(profile.id, "comparison_ready", {"comparison": profile.comparison})
        except asyncio.CancelledError:
            raise
        except Exception:
            session.private(profile.id, "error", {"message": "Comparison failed / 专业切换失败，请重试"})

    async def question(self, session, profile, concept, generation):
        try:
            async with self.ai_gate:
                question = await SessionAI(self.provider, session.development).question(
                    concept, session.context(), SLIDES[session.slide], profile.major, profile.background)
            if profile.generation == generation and session.status != "ended":
                profile.question = question
                session.private(profile.id, "question_ready", {"question": question})
        except asyncio.CancelledError:
            raise
        except Exception:
            session.private(profile.id, "error", {"message": "Question generation failed / 提问生成失败"})

    async def transcript(self, session, text, final):
        if session.status == "ended":
            return
        if session.room:
            if not session.development:  # Development audio is a fixed sample, not speech.
                session.room.heard(text, final)
            return
        text = str(text)[:2000]
        if final:
            session.partial = ""
            if not session.transcript or session.transcript[-1] != text:
                session.transcript = (session.transcript + [text])[-30:]
            session.broadcast("transcript_final")
            if not session.selected_manual and time.monotonic() - session.last_auto >= 8:
                if session.extraction and not session.extraction.done():
                    return
                session.extraction = asyncio.create_task(self.detect(session))
        else:
            session.partial = text
            session.broadcast("transcript_partial")

    async def detect(self, session):
        try:
            async with self.ai_gate:
                concepts = await SessionAI(self.provider, session.development).extract(session.context(), session.explained)
            if not session.selected_manual and session.status != "ended":
                for concept in concepts:
                    if concept["term_en"].casefold() not in {term.casefold() for term in session.explained}:
                        session.last_auto = time.monotonic()
                        self.choose(session, concept, False)
                        self.explain_all(session)
                        break
        except asyncio.CancelledError:
            raise
        except Exception:
            pass

    async def start_audio(self, session, peer, source):
        if session.audio_owner:
            peer.emit({"type": "error", "message": "Audio is already connected / 已连接音频"})
            return
        session.audio_owner = peer
        async def on_text(text, final):
            await self.transcript(session, text, final)
        async def on_error():
            session.audio_owner = None
            session.capture_requested = False
            session.status = "paused"
            session.broadcast("session_paused")
            peer.emit({"type": "error", "message": "ASR disconnected / 语音识别断开，请重试"})
        stream = DevelopmentASR(on_text) if session.development else StreamingASR(
            self.settings, session.language, on_text, on_error)
        session.stream = stream
        try:
            await stream.start()
            if session.stream is not stream or session.audio_owner is not peer:
                await stream.close()
                return
            session.status = "listening"
            session.source = "development" if session.development else source
            session.broadcast("session_state")
            peer.emit({"type": "audio_ready"})
        except Exception:
            session.audio_owner = session.stream = None
            session.capture_requested = False
            session.broadcast("session_paused")
            peer.emit({"type": "error", "message": "ASR unavailable / 语音服务不可用，请重试"})

    async def saved_demo(self, session):
        session.status = "listening"
        session.source = "saved"
        session.broadcast("session_state")
        for sentence in SAVED_SENTENCES:
            if session.status != "listening" or session.source != "saved":
                return
            await self.transcript(session, sentence[:len(sentence)//2], False)
            await asyncio.sleep(1)
            await self.transcript(session, sentence, True)
            await asyncio.sleep(3)
        session.status = "paused"
        session.broadcast("session_paused")

    async def handle(self, session, peer, event):
        kind, payload = event.type, event.payload
        if kind == "ping":
            peer.emit({"type": "pong"})
            return
        if session.status == "ended":
            return
        if session.room and kind.startswith("live_"):
            await session.room.handle(peer, kind, payload)
            return
        if peer.listener:
            profile = session.profiles.get(peer.listener)
            if not profile:
                return
            if kind == "feedback" and session.selected:
                session.feedback.setdefault(session.selected["id"], set()).add(profile.id)
                session.broadcast("feedback_updated")
            elif kind == "retry_explanation" and session.selected:
                self.launch_explanation(session, profile, dict(session.selected))
            elif kind == "adopt_major" and profile.comparison:
                alternative = profile.comparison["alternative"]
                if session.selected and alternative["concept_id"] == session.selected["id"]:
                    profile.generation += 1
                    for job in profile.jobs.values():
                        job.cancel()
                    profile.major = alternative["major"]
                    profile.card = alternative
                    profile.comparison = profile.question = None
                    session.private(profile.id, "private_state", session.private_state(profile))
            elif kind in ("switch_major", "smart_question") and session.selected:
                target = payload.get("major")
                job_key = "comparison" if kind == "switch_major" else "question"
                if job_key in profile.jobs:
                    profile.jobs[job_key].cancel()
                concept = dict(session.selected)
                if kind == "switch_major" and target in MAJORS and target != profile.major and profile.card and profile.card["concept_id"] == concept["id"]:
                    profile.jobs[job_key] = asyncio.create_task(self.alternative(
                        session, profile, target, concept, profile.generation, dict(profile.card)))
                elif kind == "smart_question":
                    profile.jobs[job_key] = asyncio.create_task(self.question(session, profile, concept, profile.generation))
            else:
                peer.emit({"type": "error", "message": "Action unavailable / 当前操作不可用"})
            return
        if not peer.authorized:
            peer.emit({"type": "error", "message": "Presenter permission required / 需要讲解者权限"})
            return
        if kind == "pointer":
            x, y = float(payload["x"]), float(payload["y"])
            if not (0 <= x <= 1 and 0 <= y <= 1):
                raise ValueError()
            if time.monotonic() - peer.last_pointer >= 0.025:
                peer.last_pointer = time.monotonic()
                session.pointer = {"x": x, "y": y}
                session.broadcast("pointer_moved")
        elif kind == "slide":
            delta = payload["delta"]
            if delta not in (-1, 1):
                raise ValueError()
            session.slide = min(len(SLIDES)-1, max(0, session.slide + delta))
            session.selected = session.pointer = None
            session.selected_manual = False
            session.spotlight = False
            for profile in session.profiles.values():
                profile.generation += 1
                for job in profile.jobs.values():
                    job.cancel()
            session.broadcast("slide_changed")
        elif kind == "spotlight":
            session.spotlight = not session.spotlight
            session.broadcast("spotlight_changed")
        elif kind == "select":
            concept = CONCEPTS.get(payload.get("concept_id"))
            if concept is None or concept["slide_id"] != SLIDES[session.slide]["id"]:
                raise ValueError()
            if session.extraction:
                session.extraction.cancel()
            terms = (concept["term_zh"].casefold(), concept["term_en"].casefold())
            quote = next((sentence for sentence in reversed(session.transcript)
                          if any(term in sentence.casefold() for term in terms)), "")
            self.choose(session, {**concept, "original_phrase": quote}, True)
        elif kind == "clear":
            session.selected = None
            session.selected_manual = False
            session.broadcast("concept_selected")
        elif kind == "explain":
            self.explain_all(session)
        elif kind == "qa":
            await session.stop_audio()
            session.status = "qa"
            session.broadcast("qa_started")
        elif kind == "listen":
            if session.capture_requested or session.audio_owner:
                await session.stop_audio()
                session.status = "paused"
                session.broadcast("session_paused")
            else:
                session.capture_requested = True
                session.broadcast("session_state")
        elif kind == "audio_start":
            source = payload.get("source")
            if source not in ("mic", "recorded"):
                raise ValueError()
            if session.saved_task:
                session.saved_task.cancel()
            await self.start_audio(session, peer, source)
        elif kind == "audio_level":
            if session.audio_owner is peer:
                level = float(payload["level"])
                if not 0 <= level <= 1:
                    raise ValueError()
                session.audio_level = level
                session.broadcast("session_state")
        elif kind == "audio_stop":
            if session.audio_owner is peer:
                await session.stop_audio()
                session.status = "paused"
                session.broadcast("session_paused")
        elif kind == "saved":
            await session.stop_audio()
            if session.saved_task:
                session.saved_task.cancel()
            session.saved_task = asyncio.create_task(self.saved_demo(session))
        elif kind == "end":
            await session.end()
        else:
            peer.emit({"type": "error", "message": "Unknown command / 未知指令"})
