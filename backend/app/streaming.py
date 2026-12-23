"""One duplex Fun-ASR task per active presentation."""
from __future__ import annotations

import asyncio
import json
import ssl
import uuid
from urllib.parse import urlsplit

import certifi
from websockets.asyncio.client import connect

from backend.app.errors import ConfigurationError, ProviderError


class StreamingASR:
    def __init__(self, settings, language, on_text, on_error):
        self.settings = settings
        self.language = language
        self.on_text = on_text
        self.on_error = on_error
        self.task_id = str(uuid.uuid4())
        self.socket = None
        self.reader = None
        self.finished = asyncio.Event()
        self.closing = False

    async def start(self):
        if not self.settings.api_key:
            raise ConfigurationError()
        host = urlsplit(self.settings.base_url).netloc
        endpoint = f"wss://{host}/api-ws/v1/inference"
        try:
            self.socket = await connect(endpoint, additional_headers={
                "Authorization": f"Bearer {self.settings.api_key}",
            }, ssl=ssl.create_default_context(cafile=certifi.where()),
                open_timeout=12, close_timeout=3, max_queue=16)
            params = {"format": "pcm", "sample_rate": 16000, "heartbeat": True}
            if self.language in {"zh", "en"}:
                params["language_hints"] = [self.language]
            await self.socket.send(json.dumps({
                "header": {"action": "run-task", "task_id": self.task_id, "streaming": "duplex"},
                "payload": {"task_group": "audio", "task": "asr", "function": "recognition",
                            "model": self.settings.streaming_asr_model, "parameters": params, "input": {}},
            }))
            started = json.loads(await asyncio.wait_for(self.socket.recv(), 15))
            if started.get("header", {}).get("event") != "task-started":
                raise ProviderError("Streaming speech recognition was rejected.")
            self.reader = asyncio.create_task(self._read())
        except Exception as exc:
            await self.close()
            raise ProviderError("Could not start live speech recognition. Check model access.") from exc

    async def _read(self):
        try:
            async for raw in self.socket:
                data = json.loads(raw)
                event = data.get("header", {}).get("event")
                if event == "result-generated":
                    sentence = data.get("payload", {}).get("output", {}).get("sentence", {})
                    if not sentence.get("heartbeat") and sentence.get("text"):
                        await self.on_text(sentence["text"], bool(sentence.get("sentence_end")))
                elif event == "task-finished":
                    break
                elif event == "task-failed":
                    await self.on_error()
                    break
        except asyncio.CancelledError:
            raise
        except Exception:
            if not self.closing:
                await self.on_error()
        finally:
            self.finished.set()

    async def send(self, pcm):
        if self.socket and not self.finished.is_set():
            await self.socket.send(pcm)

    async def finish(self):
        self.closing = True
        if self.socket and not self.finished.is_set():
            try:
                await self.socket.send(json.dumps({
                    "header": {"action": "finish-task", "task_id": self.task_id, "streaming": "duplex"},
                    "payload": {"input": {}},
                }))
                await asyncio.wait_for(self.finished.wait(), 8)
            except Exception:
                pass
        await self.close()

    async def close(self):
        self.closing = True
        if self.socket:
            await self.socket.close()
        if self.reader and self.reader is not asyncio.current_task() and not self.reader.done():
            self.reader.cancel()
            await asyncio.gather(self.reader, return_exceptions=True)
        self.finished.set()


SAVED_SENTENCES = [
    "LED displays combine red, green and blue light to create a full-colour image.",
    "Pixel pitch is the centre-to-centre distance between adjacent pixels.",
    "At the same display size, smaller pixel pitch allows more pixels.",
    "Display resolution describes the number of addressable pixels across the width and height.",
]


class DevelopmentASR:
    """Timed, explicitly labelled transcript fixture for a disconnected demo."""
    def __init__(self, on_text):
        self.on_text = on_text
        self.bytes = 0
        self.index = 0

    async def start(self):
        pass

    async def send(self, pcm):
        self.bytes += len(pcm)
        if self.index < len(SAVED_SENTENCES) and self.bytes >= (self.index + 1) * 160_000:
            await self.on_text(SAVED_SENTENCES[self.index], True)
            self.index += 1

    async def finish(self):
        pass

    async def close(self):
        pass
