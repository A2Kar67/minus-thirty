"""HTTP endpoints, SSE and resume."""
import asyncio
import json
import time

import pytest
from fastapi.testclient import TestClient

from api.main import create_app, event_stream
from api.tests.fakes import FakeAI, make, settle


@pytest.fixture
def client():
    with TestClient(create_app(make())) as c:
        yield c


def wait_for_version(client: TestClient, run: str, version: int) -> list[dict]:
    """Poll until this plan version waits for approval."""
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        view = client.get(f"/api/runs/{run}").json()
        if view["status"] == "awaiting_approval" and view["events"][-1]["payload"] == {"version": version}:
            return view["events"]
        time.sleep(0.01)
    raise AssertionError(f"still {view['status']}")


def parse(text: str) -> list[dict]:
    events = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.split("\n") if not line.startswith(":"))
        event = json.loads(lines["data"])
        assert int(lines["id"]) == event["seq"] and "event" not in lines
        events.append(event)
    return events


def test_full_demo_run_with_incident_and_resume(client):
    assert client.get("/api/health").json() == {"ok": True, "mode": "demo", "model": None}
    started = client.post("/api/runs", json={})
    assert started.status_code == 201 and started.json()["mode"] == "demo"
    assert started.json()["events"][0]["type"] == "run_started"
    run = started.json()["id"]
    wait_for_version(client, run, 2)

    assert client.post(f"/api/runs/{run}/approve", json={"version": 1}).status_code == 409
    sent = client.post(f"/api/runs/{run}/incidents", json={"text": "The bridge to Riverside is closed"})
    assert (sent.status_code, sent.json()) == (202, {"ok": True})
    wait_for_version(client, run, 3)
    stale = client.post(f"/api/runs/{run}/approve", json={"version": 2})
    assert stale.status_code == 409 and isinstance(stale.json()["detail"], str)
    assert client.post(f"/api/runs/{run}/approve", json={"version": 3}).json() == {"ok": True}
    assert client.post(f"/api/runs/{run}/incidents", json={"text": "Two buses broke down"}).status_code == 409

    stored = client.get(f"/api/runs/{run}").json()["events"]
    whole = client.get(f"/api/runs/{run}/stream")
    assert whole.headers["content-type"].startswith("text/event-stream")
    assert "no-cache" in whole.headers["cache-control"] and whole.headers["x-accel-buffering"] == "no"
    assert parse(whole.text) == stored
    assert parse(client.get(f"/api/runs/{run}/stream?after=7").text) == stored[7:]
    # A browser reconnects to the old address; its Last-Event-ID is newer and wins.
    resumed = client.get(f"/api/runs/{run}/stream?after=7", headers={"Last-Event-ID": "20"})
    assert parse(resumed.text) == stored[20:]
    ended = client.get(f"/api/runs/{run}/stream", headers={"Last-Event-ID": str(stored[-1]["seq"])})
    assert ended.status_code == 204  # tells EventSource to stop reconnecting


def test_errors_are_plain_sentences(client):
    for response, code in [
        (client.get("/api/runs/nope"), 404), (client.get("/api/runs/nope/stream"), 404),
        (client.post("/api/runs/nope/approve", json={"version": 1}), 404),
        (client.post("/api/runs/nope/incidents", json={"text": "hello"}), 404),
        (client.post("/api/runs/nope/retry"), 404),
        (client.post("/api/runs", json={"mode": "ai"}), 400),
        (client.post("/api/runs", json={"mode": "magic"}), 422),
    ]:
        assert response.status_code == code and isinstance(response.json()["detail"], str)
    run = client.post("/api/runs", json={"mode": "demo"}).json()["id"]
    for text in ("", "ab", "x" * 301, "     "):
        bad = client.post(f"/api/runs/{run}/incidents", json={"text": text})
        assert bad.status_code == 422 and isinstance(bad.json()["detail"], str)
    wait_for_version(client, run, 2)
    assert client.post(f"/api/runs/{run}/retry").status_code == 409


def test_cors_allows_only_the_web_app(client):
    good = client.get("/api/health", headers={"Origin": "http://localhost:3000"})
    assert good.headers["access-control-allow-origin"] == "http://localhost:3000"
    other = client.get("/api/health", headers={"Origin": "http://evil.test"})
    assert "access-control-allow-origin" not in other.headers


def test_limit_on_running_runs():
    orch = make()
    orch.demo_delay = 30
    with TestClient(create_app(orch)) as client:
        codes = [client.post("/api/runs", json={"mode": "demo"}).status_code for _ in range(orch.max_running + 1)]
        assert codes == [201] * orch.max_running + [429]


def seq_of(chunk: str) -> int:
    return json.loads(chunk.split("data: ")[1])["seq"]


def test_live_stream_has_no_gaps_or_duplicates_across_a_reconnect():
    async def main():
        orch = make(FakeAI())
        run = orch.start("ai")
        seen: list[int] = []
        first = event_stream(orch.store, run, 0)
        async for chunk in first:
            seen.append(seq_of(chunk))
            if len(seen) == 9:
                break
        await first.aclose()
        await settle(orch, run)
        waiting_at = len(orch.store.events(run))
        caught_up = asyncio.Event()

        async def follow():
            async for chunk in event_stream(orch.store, run, seen[-1]):
                seen.append(seq_of(chunk))
                if seen[-1] == waiting_at:
                    caught_up.set()
        reader = asyncio.create_task(follow())
        await asyncio.wait_for(caught_up.wait(), 5)
        assert not reader.done()  # stays open while the plan waits for approval
        orch.approve(run, 2)
        await asyncio.wait_for(reader, 5)
        assert seen == [e.seq for e in orch.store.events(run)]
    asyncio.run(main())


def test_idle_stream_sends_pings(monkeypatch):
    monkeypatch.setattr("api.main.PING_SECONDS", 0)

    async def main():
        orch = make()
        run = orch.start("demo")
        await settle(orch, run)
        stream = event_stream(orch.store, run, len(orch.store.events(run)))
        assert await asyncio.wait_for(anext(stream), 5) == ": ping\n\n"
        await stream.aclose()
    asyncio.run(main())
