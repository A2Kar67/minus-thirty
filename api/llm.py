"""The only file that talks to an AI provider.

With LLM_API_KEY: any OpenAI-compatible server, by default a local FreeLLMAPI.
Otherwise with GEMINI_API_KEY: Google Gemini (Interactions API).
"""
import json
import os
import re
from pathlib import Path
from typing import TypeVar

import httpx
from google import genai
from google.genai import types
from pydantic import BaseModel, ValidationError

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
DEFAULT_MODEL = "gemini-3.5-flash-lite"
DEFAULT_THINKING = "high"  # minimal, low, medium or high: deeper is slower
TIMEOUT_SECONDS = 60
DEFAULT_BASE_URL = "http://127.0.0.1:31415/v1"
DEFAULT_COMPATIBLE_MODEL = "auto:smart"
COMPATIBLE_TIMEOUT_SECONDS = 120  # a router may try several providers for one request
TRANSPORT: httpx.AsyncBaseTransport | None = None  # replaced in tests

T = TypeVar("T", bound=BaseModel)


class ProviderError(Exception):
    """A short plain-English message that is safe to show."""

    def __init__(self, message: str, temporary: bool = False) -> None:
        super().__init__(message)
        self.temporary = temporary  # a server-side hiccup that a second attempt often fixes


class InvalidOutput(Exception):
    """The AI answered, but not in the required form."""


def _setting(name: str) -> str | None:
    """An environment variable wins over .env, even when empty. Empty means not set."""
    value = os.environ.get(name)
    if value is None and ENV_FILE.is_file():
        for line in ENV_FILE.read_text(encoding="utf-8-sig").splitlines():
            key, _, rest = line.partition("=")
            if key.strip() == name:
                value = rest.strip().strip("\"'")
    return (value or "").strip() or None


def api_key() -> str | None:
    return _setting("LLM_API_KEY") or _setting("GEMINI_API_KEY")


def model() -> str:
    if _setting("LLM_API_KEY"):
        return _setting("LLM_MODEL") or DEFAULT_COMPATIBLE_MODEL
    return _setting("GEMINI_MODEL") or DEFAULT_MODEL


async def complete(system: str, prompt: str, schema: type[T]) -> T:
    """One request, one answer. No hidden retries, so the caller's call budget is exact."""
    key = api_key()
    if not key:
        raise ProviderError("There is no AI key on the server. Add LLM_API_KEY or GEMINI_API_KEY to .env and restart.")
    compatible = _setting("LLM_API_KEY") is not None
    failure: ProviderError | None = None
    text = None
    try:
        text = await (_compatible if compatible else _gemini)(key, system, prompt, schema)
    except Exception as error:  # every provider failure becomes one safe sentence
        failure = ProviderError(_explain(error, "LLM" if compatible else "GEMINI"), temporary=(_status(error) or 0) >= 500)
    if failure:
        raise failure  # raised outside the handler, so the raw provider error is not attached
    try:
        return schema.model_validate_json(text or "")
    except ValidationError:
        raise InvalidOutput from None


async def _gemini(key: str, system: str, prompt: str, schema: type[BaseModel]) -> str | None:
    client = genai.Client(api_key=key, vertexai=False, http_options=types.HttpOptions(
        timeout=TIMEOUT_SECONDS * 1000, retry_options=types.HttpRetryOptions(attempts=1)))
    try:
        interaction = await client.aio.interactions.create(
            model=model(), input=prompt, system_instruction=system, store=False, automatic_continuation=False,
            generation_config={"thinking_level": _setting("GEMINI_THINKING") or DEFAULT_THINKING},
            response_format={"type": "text", "mime_type": "application/json", "schema": schema.model_json_schema()})
        return interaction.output_text
    finally:
        await client.aio.aclose()


async def _compatible(key: str, system: str, prompt: str, schema: type[BaseModel]) -> str | None:
    """Free providers differ in structured-output support, so the schema goes into the instructions."""
    rules = f"{system}\n\nAnswer with one JSON object only, no other text. It must match this JSON Schema:\n" \
            f"{json.dumps(schema.model_json_schema())}"
    url = (_setting("LLM_BASE_URL") or DEFAULT_BASE_URL).rstrip("/") + "/chat/completions"
    async with httpx.AsyncClient(timeout=COMPATIBLE_TIMEOUT_SECONDS, transport=TRANSPORT) as client:
        response = await client.post(url, headers={"Authorization": f"Bearer {key}"}, json={
            "model": model(),
            "messages": [{"role": "system", "content": rules}, {"role": "user", "content": prompt}]})
    response.raise_for_status()
    try:
        return _json_part(response.json()["choices"][0]["message"]["content"] or "")
    except (ValueError, KeyError, IndexError, TypeError):
        return None


def _json_part(text: str) -> str:
    """The first complete JSON object, ignoring reasoning and code fences around it."""
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL)
    start = text.index("{")
    return text[start:start + json.JSONDecoder().raw_decode(text[start:])[1]]


def _status(error: Exception) -> int | None:
    return getattr(error, "status_code", None) or getattr(getattr(error, "response", None), "status_code", None)


def _explain(error: Exception, prefix: str) -> str:
    status = _status(error)
    raw = str(error).lower()
    if status == 429:
        return "The AI quota is used up for now. Wait a little, then press Retry."
    if status in (401, 403) or (status == 400 and ("api key" in raw or "api_key" in raw)):
        return f"The AI provider did not accept the key. Check {prefix}_API_KEY on the server."
    if status in (400, 404):
        return f"The AI provider did not accept the request. Check {prefix}_MODEL on the server."
    if status is not None:
        return "The AI provider is unavailable right now. Press Retry in a moment."
    if prefix == "LLM":
        return "The server could not reach the AI provider. Check that it is running and LLM_BASE_URL is right, then press Retry."
    return "The server could not reach the AI provider. Check the internet connection, then press Retry."
