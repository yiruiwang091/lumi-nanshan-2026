from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.main import create_app


def receive(socket, kind):
    for _ in range(30):
        event = socket.receive_json()
        if event["type"] == kind:
            return event
    raise AssertionError(f"Did not receive {kind}")


def send(socket, kind, payload=None, event_id=None):
    event = {"type": kind, "payload": payload or {}}
    if event_id:
        event["id"] = event_id
    socket.send_json(event)


def hello(socket, role, token=""):
    socket.send_json({"type": "hello", "role": role, "token": token})
    return receive(socket, "session_joined")


def test_two_listeners_share_state_but_receive_private_cards():
    with TestClient(create_app(Settings(demo_mode=True))) as client:
        session = client.post("/api/v1/sessions", json={}).json()
        session_id, token = session["id"], session["presenter_token"]
        assert len(session_id) == 6
        assert "presenter_token" not in client.get(f"/api/v1/sessions/{session_id}").json()
        listener_a = client.post(f"/api/v1/sessions/{session_id}/join", json={"major": "media", "background": "private profile"}).json()
        listener_b = client.post(f"/api/v1/sessions/{session_id}/join", json={"major": "math"}).json()
        url = f"/ws/{session_id}"
        with client.websocket_connect(url) as presenter, client.websocket_connect(url) as display, client.websocket_connect(url) as a, client.websocket_connect(url) as b:
            assert hello(presenter, "presenter", token)["authorized"]
            assert not hello(display, "display")["authorized"]
            hello(a, "listener", listener_a["listener_token"])
            hello(b, "listener", listener_b["listener_token"])
            send(display, "slide", {"delta": 1})
            assert receive(display, "error")["message"].startswith("Presenter")
            send(presenter, "slide", {"delta": 1}, "slide-1")
            send(presenter, "slide", {"delta": 1}, "slide-1")
            assert receive(display, "slide_changed")["state"]["slide"] == 1
            send(presenter, "pointer", {"x": .3, "y": .6})
            assert receive(display, "pointer_moved")["state"]["pointer"] == {"x": .3, "y": .6}
            send(presenter, "spotlight")
            assert receive(display, "spotlight_changed")["state"]["spotlight"]
            send(presenter, "select", {"concept_id": "pixel-pitch"})
            selected = receive(display, "concept_selected")["state"]
            assert selected["selected"]["id"] == "pixel-pitch"
            assert "private profile" not in str(selected)
            send(presenter, "explain")
            card_a = receive(a, "card_ready")["card"]
            card_b = receive(b, "card_ready")["card"]
            assert card_a["major"] == "media" and card_b["major"] == "math"
            assert card_a["explanation_en"] != card_b["explanation_en"]
            send(a, "switch_major", {"major": "business"})
            comparison = receive(a, "comparison_ready")["comparison"]
            assert comparison["original"]["major"] == "media"
            assert comparison["alternative"]["major"] == "business"
            assert client.app.state.sessions.sessions[session_id].profiles[listener_b["listener_id"]].comparison is None
            send(a, "feedback")
            send(a, "feedback")
            assert receive(presenter, "feedback_updated")["state"]["feedback"]["pixel-pitch"] == 1
            assert receive(presenter, "feedback_updated")["state"]["feedback"]["pixel-pitch"] == 1
            send(presenter, "qa")
            assert receive(display, "qa_started")["state"]["status"] == "qa"
            send(b, "smart_question")
            assert receive(b, "question_ready")["question"]["question_zh"]
            with client.websocket_connect(url) as reconnect:
                hello(reconnect, "listener", listener_a["listener_token"])
                assert receive(reconnect, "private_state")["card"]["major"] == "media"
            send(presenter, "end")
            assert receive(display, "session_ended")["state"]["status"] == "ended"
        assert client.get(f"/api/v1/sessions/{session_id}").json()["transcript"] == []


def test_invalid_events_and_session_codes():
    from starlette.websockets import WebSocketDisconnect
    import pytest
    with TestClient(create_app(Settings(demo_mode=True))) as client:
        assert client.get("/api/v1/sessions/000000").status_code == 404
        session = client.post("/api/v1/sessions", json={}).json()
        url = f"/ws/{session['id']}"
        with client.websocket_connect(url) as untrusted:
            untrusted.send_json({"type": "hello", "role": "presenter", "token": session["id"]})
            with pytest.raises(WebSocketDisconnect) as caught:
                untrusted.receive_json()
            assert caught.value.code == 4003
        with client.websocket_connect(url) as presenter:
            hello(presenter, "presenter", session["presenter_token"])
            send(presenter, "pointer", {"x": 5, "y": .1})
            assert receive(presenter, "error")
            send(presenter, "audio_start", {"source": "recorded"})
            receive(presenter, "audio_ready")
            for _ in range(3):
                presenter.send_bytes(bytes(64000))
            assert receive(presenter, "transcript_final")["state"]["source"] == "development"
            send(presenter, "audio_stop")
            assert receive(presenter, "session_paused")["state"]["status"] == "paused"


def test_stale_ai_results_and_failed_request_retry(monkeypatch):
    import asyncio
    from backend.app.session_ai import SessionAI
    original = SessionAI.explain
    attempts = {"pitch": 0}

    async def delayed(self, concept, *args):
        if concept["id"] == "rgb":
            await asyncio.sleep(5)
        if concept["id"] == "pixel-pitch":
            attempts["pitch"] += 1
            if attempts["pitch"] == 1:
                raise RuntimeError("temporary failure")
        return await original(self, concept, *args)

    monkeypatch.setattr(SessionAI, "explain", delayed)
    with TestClient(create_app(Settings(demo_mode=True))) as client:
        session = client.post("/api/v1/sessions", json={}).json()
        profile = client.post(f"/api/v1/sessions/{session['id']}/join", json={"major": "media"}).json()
        url = f"/ws/{session['id']}"
        with client.websocket_connect(url) as presenter, client.websocket_connect(url) as listener:
            hello(presenter, "presenter", session["presenter_token"])
            hello(listener, "listener", profile["listener_token"])
            send(presenter, "select", {"concept_id": "rgb"})
            send(presenter, "explain")
            receive(listener, "explanation_pending")
            send(presenter, "slide", {"delta": 1})
            send(presenter, "select", {"concept_id": "pixel-pitch"})
            send(presenter, "explain")
            assert "AI explanation failed" in receive(listener, "error")["message"]
            send(listener, "retry_explanation")
            assert receive(listener, "card_ready")["card"]["concept_id"] == "pixel-pitch"
            send(listener, "switch_major", {"major": "business"})
            receive(listener, "comparison_ready")
            send(listener, "adopt_major")
            assert receive(listener, "private_state")["major"] == "business"
