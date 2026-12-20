"""A scripted stand-in for the AI provider, and helpers to drive a run."""
import asyncio
from typing import Callable

from api.agents.schemas import AdvocateReply, DispatchReply, IncidentReply
from api.orchestrator import Orchestrator
from api.store import Store

GOOD_PLAN = {"summary": "Power the hospital, repair the plant.", "assignments": [
    {"kind": "generator", "count": 1, "target": "hospital_hill", "why": "Battery"},
    {"kind": "crew", "count": 4, "target": "plant", "why": "Repair"}]}
BAD_PLAN = {"summary": "Too many heaters.", "assignments": [
    {"kind": "heater", "count": 9, "target": "foundry", "why": "Cold"}]}
ROAD = {"understood": True, "effects": [{"kind": "road_closed", "district": "riverside", "note": "x"}]}


class FakeAI:
    """Answers by schema. `faults` maps a call number (from 1) to an exception or a raw reply."""

    def __init__(self, faults: dict[int, object] | None = None, always: object = None) -> None:
        self.faults, self.always = faults or {}, always
        self.calls: list[tuple[str, str]] = []
        self.before: Callable[[int], object] = lambda n: None

    async def __call__(self, system: str, prompt: str, schema: type):
        self.calls.append((system, prompt))
        n = len(self.calls)
        self.before(n)
        await asyncio.sleep(0)
        reply = self.faults.get(n, self.always)
        if isinstance(reply, Exception):
            raise reply
        if reply is None:
            reply = {
                AdvocateReply: {"text": f"Message {n}", "stance": "need", "to": "dispatcher",
                                "districts": ["foundry"], "requests": [],
                                "forecasts": [{"district": "foundry", "heaters": 2}]},
                DispatchReply: GOOD_PLAN, IncidentReply: ROAD,
            }[schema]
        return schema.model_validate(reply)


def make(ai: FakeAI | None = None, path: str = ":memory:") -> Orchestrator:
    return Orchestrator(Store(path), complete=ai or FakeAI(), demo_delay=0)


async def settle(orch: Orchestrator, run_id: str) -> None:
    """Wait until the run needs a person or has ended."""
    while task := orch.tasks.get(run_id):
        await task


def types(orch: Orchestrator, run_id: str) -> list[str]:
    return [e.type for e in orch.store.events(run_id)]


def last(orch: Orchestrator, run_id: str, kind: str) -> dict:
    return [e for e in orch.store.events(run_id) if e.type == kind][-1].payload
