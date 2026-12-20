"""The only file that talks to the AI provider (Google Gemini, Interactions API)."""
import os
from pathlib import Path
from typing import TypeVar

from google import genai
from google.genai import types
from pydantic import BaseModel, ValidationError

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
DEFAULT_MODEL = "gemini-3.5-flash-lite"
TIMEOUT_SECONDS = 60

T = TypeVar("T", bound=BaseModel)


class ProviderError(Exception):
    """A short plain-English message that is safe to show."""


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
    return _setting("GEMINI_API_KEY")


def model() -> str:
    return _setting("GEMINI_MODEL") or DEFAULT_MODEL


async def complete(system: str, prompt: str, schema: type[T]) -> T:
    """One request, one answer. No hidden retries, so the caller's call budget is exact."""
    key = api_key()
    if not key:
        raise ProviderError("There is no AI key on the server. Add GEMINI_API_KEY to .env and restart.")
    failure: ProviderError | None = None
    text = None
    try:
        client = genai.Client(api_key=key, vertexai=False, http_options=types.HttpOptions(
            timeout=TIMEOUT_SECONDS * 1000, retry_options=types.HttpRetryOptions(attempts=1)))
        try:
            interaction = await client.aio.interactions.create(
                model=model(), input=prompt, system_instruction=system, store=False, automatic_continuation=False,
                response_format={"type": "text", "mime_type": "application/json", "schema": schema.model_json_schema()})
            text = interaction.output_text
        finally:
            await client.aio.aclose()
    except Exception as error:  # every provider failure becomes one safe sentence
        failure = ProviderError(_explain(error))
    if failure:
        raise failure  # raised outside the handler, so the raw provider error is not attached
    try:
        return schema.model_validate_json(text or "")
    except ValidationError:
        raise InvalidOutput from None


def _explain(error: Exception) -> str:
    status = getattr(error, "status_code", None)
    raw = str(error).lower()
    if status == 429:
        return "The AI quota is used up for now. Wait a little, then press Retry."
    if status in (401, 403) or (status == 400 and ("api key" in raw or "api_key" in raw)):
        return "The AI provider did not accept the key. Check GEMINI_API_KEY on the server."
    if status in (400, 404):
        return "The AI provider did not accept the request. Check GEMINI_MODEL on the server."
    if status is not None:
        return "The AI provider is unavailable right now. Press Retry in a moment."
    return "The server could not reach the AI provider. Check the internet connection, then press Retry."
