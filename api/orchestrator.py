"""Runs the meeting: one step at a time, each step decided from the event log."""
import asyncio
import logging
from typing import Awaitable, Callable

from pydantic import BaseModel

from . import llm, rules, sim
from .agents import prompts
from .agents.schemas import AdvocateReply, DispatchReply, IncidentReply
from .city import ADVOCATES, CALL_ORDER, initial_state
from .incidents import NO_CHANGE, NOT_UNDERSTOOD, describe, read_incident
from .models import AgentId, Assignment, CityState, Effect, Mode, Order, Plan
from .runstate import RunState, next_step, rebuild
from .store import NewEvent, Store

log = logging.getLogger(__name__)

CALL_LIMIT = 25
HICCUP_WAITS = (2.0, 8.0)  # seconds before the second and the third attempt when the provider is overloaded
INCIDENT_CALLS = 6  # one to read the text, four advocates, one revised plan
MAX_RUNNING = 5

Complete = Callable[[str, str, type[BaseModel]], Awaitable[BaseModel]]


class Conflict(Exception):
    """The request does not fit the state of the run. The message is shown to the user."""


class BadPlan(Exception):
    """The person's own plan breaks a rule. The message is shown to the user."""


class Stop(Exception):
    def __init__(self, message: str, retryable: bool = True) -> None:
        super().__init__(message)
        self.retryable = retryable


def _error(message: str, retryable: bool = True) -> NewEvent:
    return "error", None, {"message": message, "retryable": retryable}


class Orchestrator:
    """Every change to a run happens on the event loop without an await between check and save."""

    def __init__(self, store: Store, complete: Complete = llm.complete, demo_delay: float = 1.5) -> None:
        self.store, self.complete, self.demo_delay = store, complete, demo_delay
        self.max_running = MAX_RUNNING
        self.tasks: dict[str, asyncio.Task] = {}

    # Requests from people

    def start(self, mode: Mode) -> str:
        if len(self.store.running()) >= self.max_running:
            raise Conflict("Too many runs are in progress. Wait for one to finish.")
        city = initial_state()
        run_id = self.store.create(mode, ("run_started", None, {
            "mode": mode, "model": llm.model() if mode == "ai" else None,
            "state": city.model_dump(), "no_action": sim.no_action(city).model_dump()}))
        self._spawn(run_id)
        return run_id

    def add_incident(self, run_id: str, text: str) -> None:
        status = self.store.status(run_id)
        if status == "approved":
            raise Conflict("The plan is already approved, so incidents can no longer be added.")
        received: NewEvent = ("incident_received", None, {"text": text})
        if status == "awaiting_approval":
            self.store.append(run_id, received, status="running")
            self._spawn(run_id)
        else:  # the worker, or Retry after an error, picks it up before its next call
            self.store.append(run_id, received)

    def save_player_plan(self, run_id: str, orders: list[Order]) -> None:
        """The person's own plan follows the same rules as the agents' plan. It can be replaced until approval."""
        if self.store.status(run_id) == "approved":
            raise Conflict("The run is over, so your plan can no longer change.")
        run = rebuild(self.store.events(run_id))
        plan = Plan(version=run.player.version + 1 if run.player else 1, summary="Your own plan.",
                    assignments=[Assignment(**o.model_dump(), why="Your choice") for o in orders])
        if broken := sim.check(run.city, plan.assignments):
            raise BadPlan(" ".join(v.message for v in broken))
        self.store.append(run_id, ("player_plan", None, {"plan": plan.model_dump()}))

    def approve(self, run_id: str, version: int) -> None:
        if self.store.status(run_id) != "awaiting_approval":
            raise Conflict("There is no plan waiting for approval right now.")
        run = rebuild(self.store.events(run_id))
        if version != run.awaiting:
            raise Conflict(f"That plan is out of date. Version {run.awaiting} is waiting for approval.")
        outcomes = [
            sim.outcome(run.city, run.plan, "agents", "Agents' plan"),
            *([sim.outcome(run.city, run.player, "you", "Your plan")] if run.player else []),
            sim.outcome(run.city, sim.first_come(run.city, CALL_ORDER), "first_come", "First call, first served"),
            sim.outcome(run.city, sim.largest_first(run.city), "largest_first", "Largest district first"),
            sim.no_action(run.city)]
        self.store.append(run_id, ("approved", None, {"version": version}),
                          ("result", None, {"outcomes": [o.model_dump() for o in outcomes]}), status="approved")

    def retry(self, run_id: str) -> None:
        if self.store.status(run_id) != "error":
            raise Conflict("This run has no error to retry.")
        error = [e for e in self.store.events(run_id) if e.type == "error"][-1]
        if not error.payload["retryable"]:
            raise Conflict("This run cannot continue. Start a new run.")
        self.store.append(run_id, status="running")
        self._spawn(run_id)

    def recover(self) -> None:
        """After a restart no worker is left, so unfinished runs must offer Retry."""
        for run_id in self.store.running():
            self.store.append(run_id, _error("The server restarted during this run. Press Retry to continue."), status="error")

    async def close(self) -> None:
        tasks = list(self.tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self.store.close()

    # The worker

    def _spawn(self, run_id: str) -> None:
        self.tasks[run_id] = asyncio.create_task(self._work(run_id))

    async def _work(self, run_id: str) -> None:
        try:
            while step := next_step(run := rebuild(self.store.events(run_id))):
                await self._do(step, run_id, run)
        except Stop as stop:
            self.store.append(run_id, _error(str(stop), stop.retryable), status="error")
        except llm.ProviderError as error:
            self.store.append(run_id, _error(str(error)), status="error")
        except Exception as error:
            log.error("Run %s failed: %s", run_id, type(error).__name__)  # no message: it could hold provider data
            self.store.append(run_id, _error("Something went wrong on the server. Press Retry."), status="error")
        finally:
            if self.tasks.get(run_id) is asyncio.current_task():
                del self.tasks[run_id]

    async def _do(self, step: str, run_id: str, run: RunState) -> None:
        if step == "interpret":
            await self._interpret(run_id, run)
        elif step == "speak":
            await self._speak(run_id, run, ADVOCATES[run.spoken])
        elif step == "plan":
            await self._plan(run_id, run)
        elif step == "give_up":
            raise Stop("The dispatcher could not write a plan that follows the rules. Press Retry for a new attempt.")
        elif step == "await":
            self.store.append(run_id, ("awaiting_approval", None, {"version": run.plan.version}), status="awaiting_approval")
        else:
            self.store.append(run_id, ("round_started", None, {"round": run.round + 1, "reason": step}))

    async def _call(self, run_id: str, run: RunState, agent: AgentId, schema: type[BaseModel],
                    demo: Callable[[], BaseModel], prompt: Callable[[], tuple[str, str]]) -> BaseModel:
        """One agent call. One more attempt after an unreadable answer, up to two after provider hiccups. Every attempt counts."""
        is_demo = self.store.mode(run_id) == "demo"
        used, unreadable, waits = run.calls_used, 0, list(HICCUP_WAITS)
        while unreadable < 2:
            used += 1
            if used > CALL_LIMIT:
                raise Stop(f"This run reached its limit of {CALL_LIMIT} agent calls. Start a new run.", retryable=False)
            self.store.append(run_id, ("agent_thinking", agent, {}))
            budget: NewEvent = ("budget", None, {"calls_used": used, "limit": CALL_LIMIT})
            try:
                if is_demo:
                    await asyncio.sleep(self.demo_delay)
                    reply = await asyncio.to_thread(demo)
                else:
                    reply = await self.complete(*prompt(), schema)
            except llm.InvalidOutput:
                self.store.append(run_id, budget)
                unreadable += 1
                continue
            except llm.ProviderError as error:
                self.store.append(run_id, budget)
                if not error.temporary or not waits:
                    raise
                await asyncio.sleep(waits.pop(0))
                continue
            except Exception:
                self.store.append(run_id, budget)
                raise
            self.store.append(run_id, budget)
            return reply
        raise Stop("The AI twice gave an answer the app could not read. Press Retry to ask again.")

    async def _speak(self, run_id: str, run: RunState, agent: AgentId) -> None:
        reply: AdvocateReply = await self._call(
            run_id, run, agent, AdvocateReply,
            lambda: rules.advocate(agent, run), lambda: prompts.advocate(agent, run))
        message = reply.model_dump(exclude={"forecasts"})
        if reply.to == agent:
            message["to"] = None
        answers = [sim.forecast(run.city, ask.district, ask.heaters).model_dump() for ask in reply.forecasts]
        self.store.append(run_id, ("agent_message", agent, message), *[("forecast", agent, a) for a in answers])

    async def _plan(self, run_id: str, run: RunState) -> None:
        reply: DispatchReply = await self._call(
            run_id, run, "dispatcher", DispatchReply, lambda: rules.dispatcher(run), lambda: prompts.dispatcher(run))
        plan = Plan(version=run.plan.version + 1 if run.plan else 1, summary=reply.summary,
                    assignments=[Assignment(**a.model_dump()) for a in reply.assignments])
        violations = sim.check(run.city, plan.assignments)
        self.store.append(
            run_id,
            ("plan_proposed", "dispatcher", {
                "plan": plan.model_dump(),
                "preview": sim.outcome(run.city, plan, "agents", "Agents' plan").model_dump()}),
            ("plan_checked", None, {"version": plan.version, "ok": not violations,
                                    "violations": [v.model_dump() for v in violations]}))

    async def _interpret(self, run_id: str, run: RunState) -> None:
        text, city = run.incident_queue[0], run.city
        left = CALL_LIMIT - run.calls_used
        if left < INCIDENT_CALLS:
            # Refusing keeps the current plan usable instead of stopping the run halfway.
            self.store.append(run_id, ("incident_rejected", None, {"reason": (
                f"This run has {left} agent calls left and an incident needs {INCIDENT_CALLS}. The plan stays as it is.")}))
            return
        reply: IncidentReply = await self._call(
            run_id, run, "dispatcher", IncidentReply,
            lambda: read_incident(text, city), lambda: prompts.interpreter(text, city))
        effects = sim.usable_effects([Effect(**e.model_dump()) for e in reply.effects]) if reply.understood else []
        self.store.append(run_id, _incident_event(city, effects))


def _incident_event(city: CityState, effects: list[Effect]) -> NewEvent:
    if not effects:
        return "incident_rejected", None, {"reason": NOT_UNDERSTOOD}
    after = sim.apply_effects(city, effects)
    if after == city and all(e.kind != "urgent_need" for e in effects):
        return "incident_rejected", None, {"reason": NO_CHANGE}
    return "incident_applied", None, {
        "summary": describe(effects, city, after), "effects": [e.model_dump() for e in effects],
        "state": after.model_dump(), "no_action": sim.no_action(after).model_dump()}
