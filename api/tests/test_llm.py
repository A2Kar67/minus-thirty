"""Provider code against a fake server on this computer. The real provider is never contacted."""
import asyncio
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from api import llm
from api.agents.schemas import AdvocateReply, DispatchReply

GOOD = {"text": "word " * 200, "stance": "need", "to": None, "districts": [], "requests": [
    {"kind": "heater", "count": 2, "target": "foundry", "why": "y" * 900}], "forecasts": []}


@pytest.fixture
def server(monkeypatch):
    """Gives a function: (status, body, schema) -> (what the client sent, a function that makes the call)."""
    seen: dict = {"count": 0}
    answer: dict = {}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            seen.update(count=seen["count"] + 1, headers=dict(self.headers),
                        body=json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            data = json.dumps(answer["body"]).encode()
            self.send_response(answer["status"])
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    http = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=http.serve_forever, args=(0.01,), daemon=True).start()
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", f"http://127.0.0.1:{http.server_port}")
    monkeypatch.setenv("GEMINI_API_KEY", "project-key")
    monkeypatch.setenv("GOOGLE_API_KEY", "other-key")

    def prepare(status: int, body: dict, schema: type = AdvocateReply):
        answer.update(status=status, body=body)
        return seen, lambda: asyncio.run(llm.complete("be brief", "hello", schema))
    yield prepare
    http.shutdown()
    http.server_close()


def interaction(text: str) -> dict:
    return {"id": "i1", "status": "completed", "model": "m", "created": "2026-01-01T00:00:00Z",
            "updated": "2026-01-01T00:00:00Z",
            "steps": [{"type": "model_output", "content": [{"type": "text", "text": text}]}]}


def test_request_shape_and_truncation(server):
    seen, call = server(200, interaction(json.dumps(GOOD)))
    reply = call()
    assert len(reply.requests[0].why) <= 200 and len(reply.text) <= 400
    body = seen["body"]
    assert body["model"] == "test-model" and body["system_instruction"] == "be brief"
    assert body["input"] == "hello" and body["store"] is False
    assert body["generation_config"]["thinking_level"] == "high"
    assert body["response_format"]["type"] == "text"
    assert body["response_format"]["mime_type"] == "application/json"
    assert body["response_format"]["schema"]["title"] == "AdvocateReply"
    headers = json.dumps(seen["headers"])
    assert "project-key" in headers and "other-key" not in headers


@pytest.mark.parametrize("text", ["not json", "{}", ""])
def test_unreadable_output(server, text):
    with pytest.raises(llm.InvalidOutput):
        server(200, interaction(text), DispatchReply)[1]()


@pytest.mark.parametrize("status,message,words", [
    (429, "quota project-key", "quota"), (401, "bad project-key", "key"), (403, "denied", "key"),
    (400, "API key not valid project-key", "key"), (404, "no model", "GEMINI_MODEL"), (503, "busy", "unavailable")])
def test_provider_errors_are_plain_and_never_leak(server, status, message, words):
    seen, call = server(status, {"error": {"code": status, "message": message, "status": "X"}})
    with pytest.raises(llm.ProviderError) as error:
        call()
    assert words in str(error.value)
    assert "project-key" not in str(error.value) and message not in str(error.value)
    assert error.value.temporary == (status >= 500)
    assert seen["count"] == 1  # no hidden retries: every request is in the budget


def test_network_failure(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "project-key")
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", "http://127.0.0.1:9")
    with pytest.raises(llm.ProviderError) as error:
        asyncio.run(llm.complete("s", "p", DispatchReply))
    assert "reach" in str(error.value) and "project-key" not in str(error.value)


def test_empty_key_means_no_key_and_google_key_is_ignored(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "  ")
    monkeypatch.setenv("GOOGLE_API_KEY", "other-key")
    assert llm.api_key() is None


def test_settings_file_is_used_only_when_the_variable_is_missing(monkeypatch, tmp_path):
    sample = tmp_path / "sample.txt"
    sample.write_text('# note\nGEMINI_API_KEY="from-file"\nOTHER=1\n', encoding="utf-8")
    monkeypatch.setattr(llm, "ENV_FILE", sample)
    monkeypatch.delenv("GEMINI_API_KEY")
    assert llm.api_key() == "from-file"
    monkeypatch.setenv("GEMINI_API_KEY", "")
    assert llm.api_key() is None
