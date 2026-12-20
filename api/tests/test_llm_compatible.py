"""The OpenAI-compatible provider (FreeLLMAPI and similar) against a fake transport."""
import asyncio
import json

import httpx
import pytest

from api import llm
from api.agents.schemas import DispatchReply

GOOD = json.dumps({"summary": "Foundry first.", "assignments": []})


@pytest.fixture
def provider(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "local-key")
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1:9/v1/")
    monkeypatch.setenv("LLM_MODEL", "")
    seen: list[httpx.Request] = []

    def prepare(status: int, body: object):
        def handler(request: httpx.Request) -> httpx.Response:
            seen.append(request)
            return httpx.Response(status, json=body)
        monkeypatch.setattr(llm, "TRANSPORT", httpx.MockTransport(handler))
        return seen, lambda: asyncio.run(llm.complete("be brief", "hello", DispatchReply))
    return prepare


def answer(text: str | None) -> dict:
    return {"choices": [{"message": {"content": text}}]}


def test_request_and_label(provider):
    seen, call = provider(200, answer(GOOD))
    assert call().summary == "Foundry first."
    body = json.loads(seen[0].content)
    assert str(seen[0].url) == "http://127.0.0.1:9/v1/chat/completions"
    assert seen[0].headers["authorization"] == "Bearer local-key"
    assert body["model"] == "auto:smart" == llm.model()
    assert body["messages"][0]["content"].startswith("be brief") and "assignments" in body["messages"][0]["content"]
    assert body["messages"][1] == {"role": "user", "content": "hello"}
    assert llm.api_key() == "local-key"


@pytest.mark.parametrize("text", [f"```json\n{GOOD}\n```", f"<think>maybe {{x}}</think>\nHere it is: {GOOD}", f"{GOOD} Done."])
def test_json_is_found_inside_chatter(provider, text):
    assert provider(200, answer(text))[1]().summary == "Foundry first."


@pytest.mark.parametrize("body", [answer("no json"), answer(None), answer("{}"), {"choices": []}, []])
def test_unreadable_output(provider, body):
    with pytest.raises(llm.InvalidOutput):
        provider(200, body)[1]()


@pytest.mark.parametrize("status,words", [(429, "quota"), (401, "LLM_API_KEY"), (404, "LLM_MODEL"), (502, "unavailable")])
def test_errors_are_plain_and_sent_once(provider, status, words):
    seen, call = provider(status, {"error": {"message": "raw local-key"}})
    with pytest.raises(llm.ProviderError) as error:
        call()
    assert words in str(error.value) and "local-key" not in str(error.value)
    assert len(seen) == 1


def test_unreachable(provider, monkeypatch):
    provider(200, {})
    monkeypatch.setattr(llm, "TRANSPORT", None)
    with pytest.raises(llm.ProviderError) as error:
        asyncio.run(llm.complete("s", "p", DispatchReply))
    assert "reach" in str(error.value)
