import json

from fastapi.testclient import TestClient

from backend.app import live
from backend.app.config import Settings
from backend.app.main import create_app
from backend.app.providers.qwen import QwenProvider
from tests.test_sessions import hello, receive, send


def open_room(client, **extra):
    session = client.post("/api/v1/sessions", json={"live": True, **extra}).json()
    return session["id"], session["presenter_token"], f"/ws/{session['id']}"


def join(client, code, major="general"):
    return client.post(f"/api/v1/sessions/{code}/join", json={"major": major}).json()["listener_token"]


def until(socket, kind, check):
    for _ in range(500):
        event = receive(socket, kind)
        if check(event):
            return event
    raise AssertionError(kind)


def fake_ai(monkeypatch, replies):
    """Stand in for Qwen and keep what it was asked."""
    asked = []

    async def post(self, endpoint, payload):
        data = json.loads(payload["messages"][1]["content"])
        data["system"] = payload["messages"][0]["content"]
        asked.append(data)
        reply = replies(data)
        if isinstance(reply, Exception):
            raise reply
        return {"choices": [{"message": {"content": json.dumps(reply, ensure_ascii=False)}}]}

    monkeypatch.setattr(QwenProvider, "_post_json", post)
    monkeypatch.setattr(live, "PAUSE_SECONDS", 0.02)
    monkeypatch.setattr(live, "RETRY_SECONDS", 0)
    return asked


def test_without_a_key_only_the_real_words_are_kept(monkeypatch):
    monkeypatch.setattr(live, "PAUSE_SECONDS", 0.02)
    with TestClient(create_app(Settings())) as client:
        code, token, url = open_room(client)
        with client.websocket_connect(url) as speaker, client.websocket_connect(url) as listener:
            hello(speaker, "presenter", token)
            hello(listener, "listener", join(client, code))
            assert receive(listener, "live_snapshot")["ai"] is False
            send(speaker, "live_start")
            assert receive(listener, "live_run")["running"]
            send(speaker, "live_text", {"text": "量子比", "final": False})
            first = receive(listener, "live_segment")["segment"]
            send(speaker, "live_text", {"text": "量子比特很脆弱。", "final": True})
            done = until(listener, "live_segment", lambda e: e["segment"]["state"] == "off")["segment"]
            assert done["id"] == first["id"] and done["text"] == "量子比特很脆弱。" and done["plain"] == ""
            # The fixed development audio must never appear as if it had been spoken.
            send(speaker, "audio_start", {"source": "mic"})
            receive(speaker, "audio_ready")
            for _ in range(3):
                speaker.send_bytes(bytes(64000))
            send(speaker, "live_stop")
            assert not receive(listener, "live_run")["running"]
            assert len(client.app.state.sessions.sessions[code].room.segments) == 1


def test_plain_language_terms_and_later_corrections(monkeypatch):
    def replies(data):
        if "推翻" in data["text"]:
            return {"plain": "只在某些问题上更快。", "corrected": True,
                    "revisions": [{"segment_id": data["previous"][-1]["segment_id"], "plain": "在某些问题上更快。"},
                                  {"segment_id": "made-up", "plain": "x"}]}
        return {"plain": "这种方法更快。", "unsure": "数字需要确认",
                "terms": [{"name": "量子比特", "en": "Qubit", "plain": "最小单位", "precise": "两态系统"},
                          {"name": "没说过的词", "en": "", "plain": "x", "precise": "x"}]}

    asked = fake_ai(monkeypatch, replies)
    with TestClient(create_app(Settings(api_key="test"))) as client:
        code, token, url = open_room(client, topic="量子计算")
        with client.websocket_connect(url) as speaker:
            hello(speaker, "presenter", token)
            room = client.app.state.sessions.sessions[code].room
            send(speaker, "live_start")
            # Two quick sentences become one passage.
            send(speaker, "live_text", {"text": "量子比特一定更快。", "final": True})
            send(speaker, "live_text", {"text": "真的。", "final": True})
            ready = until(speaker, "live_segment", lambda e: e["segment"]["plain"] and e["segment"]["terms"])["segment"]
            assert ready["text"] == "量子比特一定更快。真的。" and ready["plain"] == "这种方法更快。"
            assert [term["name"] for term in ready["terms"]] == ["量子比特"] and ready["unsure"]
            send(speaker, "live_text", {"text": "我推翻刚才的话，量子比特只在某些问题上更快。", "final": True})
            fixed = until(speaker, "live_segment",
                          lambda e: e["segment"]["id"] == ready["id"] and e["segment"]["corrected"])["segment"]
            assert fixed["plain"] == "在某些问题上更快。" and fixed["text"] == ready["text"]
            assert next(d for d in reversed(asked) if "known_terms" in d)["known_terms"] == ["量子比特"] and asked[-1]["topic"] == "量子计算"
            assert len(room.segments) == 2


def test_failed_ai_is_reported_and_never_filled_in(monkeypatch):
    asked = fake_ai(monkeypatch, lambda data: RuntimeError("down"))
    with TestClient(create_app(Settings(api_key="test"))) as client:
        _, token, url = open_room(client)
        with client.websocket_connect(url) as speaker:
            hello(speaker, "presenter", token)
            send(speaker, "live_start")
            send(speaker, "live_text", {"text": "一句话。", "final": True})
            failed = until(speaker, "live_segment", lambda e: e["segment"]["state"] == "failed")["segment"]
            assert failed["plain"] == "" and failed["text"] == "一句话。" and len(asked) >= 2


def test_long_talk_keeps_every_passage(monkeypatch):
    monkeypatch.setattr(live, "PASSAGE_CHARS", 1)
    with TestClient(create_app(Settings())) as client:
        code, token, url = open_room(client)
        with client.websocket_connect(url) as speaker:
            hello(speaker, "presenter", token)
            send(speaker, "live_start")
            for i in range(120):
                send(speaker, "live_text", {"text": f"第{i}句", "final": True})
            until(speaker, "live_segment", lambda e: e["segment"]["text"] == "第119句")
        with client.websocket_connect(url) as late:
            hello(late, "listener", join(client, code))
            snapshot = receive(late, "live_snapshot")
            assert len(snapshot["segments"]) == 120 and snapshot["segments"][0]["text"] == "第0句"
            assert not snapshot["running"]  # The speaker disconnected, so listening stopped.


def test_questions_votes_and_reactions_sync():
    with TestClient(create_app(Settings())) as client:
        code, token, url = open_room(client)
        with client.websocket_connect(url) as speaker, client.websocket_connect(url) as a, client.websocket_connect(url) as b:
            hello(speaker, "presenter", token)
            hello(a, "listener", join(client, code))
            hello(b, "listener", join(client, code))
            send(speaker, "live_start")
            send(speaker, "live_text", {"text": "一句话。", "final": True})
            seg = receive(a, "live_segment")["segment"]["id"]
            send(a, "live_ask", {"seg": seg, "text": "为什么？", "term": "量子", "direct": True})
            question = receive(a, "live_question")["question"]
            assert question["mine"] and question["people"] == 1 and question["direct"]
            seen = receive(b, "live_question")["question"]
            assert not seen["mine"] and not seen["voted"] and "owner" not in seen
            send(b, "live_vote", {"id": question["id"]})
            assert receive(b, "live_question")["question"]["people"] == 2
            until(speaker, "live_question", lambda e: e["question"]["people"] == 2)
            # The asker withdraws: the question stays because someone else wants it.
            receive(a, "live_question")
            send(a, "live_vote", {"id": question["id"]})
            left = receive(a, "live_question")["question"]
            assert left["people"] == 1 and not left["mine"]
            send(speaker, "live_done", {"id": question["id"]})
            assert receive(a, "live_question")["question"]["done"]
            send(b, "live_vote", {"id": question["id"]})
            assert receive(a, "live_question_removed")["id"] == question["id"]
            send(a, "live_react", {"seg": seg, "kind": "heart"})
            assert receive(a, "live_reactions")["reactions"]["heart"] == {"count": 1, "mine": True}
            assert receive(b, "live_reactions")["reactions"]["heart"] == {"count": 1, "mine": False}
            # Listeners cannot act as the speaker, and the speaker does not vote.
            send(a, "live_text", {"text": "假的", "final": True})
            assert receive(a, "error")
            send(a, "live_ask", {"seg": "missing", "text": "?"})
            assert receive(a, "error")
            send(speaker, "live_ask", {"seg": seg, "text": "?"})
            assert receive(speaker, "error")
            assert len(client.app.state.sessions.sessions[code].room.segments) == 1
            send(speaker, "end")
            receive(a, "session_ended")
            assert not client.app.state.sessions.sessions[code].room.segments


def by_major(data):
    """Reply differently for each kind of request and each major."""
    major = next((name for name in ("数学", "传媒") if "专业是" + name in data["system"]), "通识")
    if "notes" in data:
        return {"notes": [{"id": n["id"], "keep": "贴切" in n["note"]} for n in data["notes"]]}
    if "known_terms" in data:
        return {"terms": [] if data["known_terms"] else [
            {"name": "量子比特", "en": "Qubit", "plain": major + "解释", "precise": "两态系统", "note": "硬套的联系"}]}
    if "later_correction" not in data:
        return {"note": "贴切的联系"}
    return {"plain": major + "版" + data["later_correction"]}


def test_each_major_gets_its_own_version(monkeypatch):
    asked = fake_ai(monkeypatch, by_major)
    with TestClient(create_app(Settings(api_key="test"))) as client:
        code, token, url = open_room(client)
        with client.websocket_connect(url) as speaker, client.websocket_connect(url) as a, \
                client.websocket_connect(url) as b, client.websocket_connect(url) as c:
            hello(speaker, "presenter", token)
            hello(a, "listener", join(client, code, "math"))
            hello(b, "listener", join(client, code, "math"))
            hello(c, "listener", join(client, code, "media"))
            receive(c, "live_snapshot")
            send(speaker, "live_start")
            for i in range(5):
                send(speaker, "live_text", {"text": f"量子比特{i}。", "final": True})
                math = until(a, "live_segment", lambda e: e["segment"]["plain"] and e["segment"]["link"]
                             and e["segment"]["text"].endswith(f"{i}。"))["segment"]
                media = until(c, "live_segment", lambda e: e["segment"]["plain"] and e["segment"]["link"]
                              and e["segment"]["text"].endswith(f"{i}。"))["segment"]
                assert math["plain"] == "数学版" and media["plain"] == "传媒版"
                if i == 0:  # A comparison that fails the check is never shown.
                    assert math["terms"][0]["plain"] == "数学解释" and math["terms"][0]["note"] == ""
            # Two people with the same major share one version; nobody asked for the general one.
            assert len([d for d in asked if "later_correction" in d]) == 10
            # Changing major rewrites the last three passages; older ones stay readable.
            send(b, "live_major", {"major": "general"})
            shown = until(b, "live_segment", lambda e: e["segment"]["text"] == "量子比特4。" and
                          e["segment"]["plain"] == "通识版")["segment"]
            assert shown["major"] == "general" and shown["link"] == ""
            room = client.app.state.sessions.sessions[code].room
            assert ["general" in s.versions for s in room.segments] == [False, False, True, True, True]
            assert room.segments[0].view("general")["plain"] in ("数学版", "传媒版")
            send(b, "live_open", {"seg": room.segments[0].id})
            until(b, "live_segment", lambda e: e["segment"]["text"] == "量子比特0。" and e["segment"]["plain"] == "通识版")
            send(b, "live_major", {"major": "nonsense"})
            assert receive(b, "error")


def test_a_later_major_keeps_the_correction(monkeypatch):
    def replies(data):
        if "推翻" in data["text"] and "later_correction" in data:
            return {"plain": "新的。", "revisions": [{"segment_id": data["previous"][-1]["segment_id"], "plain": "更正后。"}]}
        return by_major(data)

    fake_ai(monkeypatch, replies)
    monkeypatch.setattr(live, "RECENT", 0)
    with TestClient(create_app(Settings(api_key="test"))) as client:
        code, token, url = open_room(client)
        with client.websocket_connect(url) as speaker, client.websocket_connect(url) as a:
            hello(speaker, "presenter", token)
            hello(a, "listener", join(client, code, "math"))
            send(speaker, "live_start")
            send(speaker, "live_text", {"text": "说错的话。", "final": True})
            first = until(a, "live_segment", lambda e: e["segment"]["plain"])["segment"]["id"]
            send(speaker, "live_text", {"text": "我推翻它。", "final": True})
            until(a, "live_segment", lambda e: e["segment"]["id"] == first and e["segment"]["corrected"])
            room = client.app.state.sessions.sessions[code].room
            room.session.profiles[next(iter(room.session.profiles))].major = "media"
            send(a, "live_open", {"seg": first})
            fixed = until(a, "live_segment", lambda e: e["segment"]["major"] == "media")["segment"]
            assert fixed["plain"] == "传媒版更正后。" and fixed["corrected"]


def test_a_forgotten_microphone_stops(monkeypatch):
    monkeypatch.setattr(live, "QUIET_SECONDS", 0.05)
    with TestClient(create_app(Settings())) as client:
        _, token, url = open_room(client)
        with client.websocket_connect(url) as speaker:
            hello(speaker, "presenter", token)
            send(speaker, "live_start")
            assert receive(speaker, "live_run")["running"]
            assert "自动暂停" in receive(speaker, "error")["message"]
            assert not receive(speaker, "live_run")["running"]


def test_ordinary_sessions_have_no_live_room():
    with TestClient(create_app(Settings(demo_mode=True))) as client:
        session = client.post("/api/v1/sessions", json={}).json()
        with client.websocket_connect(f"/ws/{session['id']}") as presenter:
            hello(presenter, "presenter", session["presenter_token"])
            send(presenter, "live_start")
            assert "Unknown command" in receive(presenter, "error")["message"]
