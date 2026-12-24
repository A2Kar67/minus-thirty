"""The state of a run, rebuilt from its event log, and the one rule that decides what happens next."""
from dataclasses import dataclass, field
from typing import Literal

from .city import ADVOCATES
from .models import AgentId, CityState, Effect, Event, Forecast, Outcome, Plan, Violation

MAX_REVISIONS = 2


@dataclass
class Said:
    agent: AgentId
    text: str
    to: AgentId | None
    requests: list[dict]
    round: int
    forecasts: list[Forecast] = field(default_factory=list)


@dataclass
class RunState:
    city: CityState
    round: int = 0
    reason: str | None = None  # reason of the current round, ignoring "rejected"
    said: list[Said] = field(default_factory=list)
    spoken: int = 0  # advocates who have spoken in the current round
    round_of_speech: int = 0
    plan: Plan | None = None
    preview: Outcome | None = None
    violations: list[Violation] = field(default_factory=list)
    planned: bool = False  # a valid plan exists for the current round
    failures: int = 0
    asked_to_revise: bool = False
    objections_held: bool = False
    incident_queue: list[str] = field(default_factory=list)
    incident_due: bool = False
    effects: list[Effect] = field(default_factory=list)  # every applied effect
    news: list[Effect] = field(default_factory=list)  # effects the current incident round reacts to
    calls_used: int = 0
    awaiting: int | None = None
    approved: bool = False
    player: Plan | None = None  # the person's own plan; the agents never see it


def rebuild(events: list[Event]) -> RunState:
    run = RunState(city=CityState(**events[0].payload["state"]))
    for e in events:
        p = e.payload
        match e.type:
            case "round_started":
                run.round = p["round"]
                if p["reason"] == "rejected":
                    run.asked_to_revise = True
                    continue
                run.reason, run.round_of_speech, run.spoken = p["reason"], p["round"], 0
                run.planned, run.failures, run.asked_to_revise = False, 0, False
                run.violations = []
                run.objections_held |= p["reason"] == "objections"
                if p["reason"] == "incident":
                    run.incident_due = False
                else:
                    run.news = []
            case "agent_message":
                run.said.append(Said(e.agent, p["text"], p["to"], p["requests"], run.round))
                run.spoken += 1
            case "forecast":
                run.said[-1].forecasts.append(Forecast(**p))
            case "plan_proposed":
                run.plan, run.preview = Plan(**p["plan"]), Outcome(**p["preview"])
            case "plan_checked":
                run.planned = p["ok"]
                run.violations = [Violation(**v) for v in p["violations"]]
                run.failures += not p["ok"]
                run.asked_to_revise = False
            case "incident_received":
                run.incident_queue.append(p["text"])
                run.awaiting = None
            case "incident_rejected":
                run.incident_queue.pop(0)
            case "incident_applied":
                run.incident_queue.pop(0)
                if not run.incident_due:
                    run.news = []
                effects = [Effect(**x) for x in p["effects"]]
                run.news += effects
                run.effects += effects
                run.city, run.incident_due = CityState(**p["state"]), True
            case "budget":
                run.calls_used = p["calls_used"]
            case "awaiting_approval":
                run.awaiting = p["version"]
            case "player_plan":
                run.player = Plan(**p["plan"])
            case "approved":
                run.approved = True
            case "error":
                run.failures = 0  # Retry gives the dispatcher a fresh set of attempts
    return run


Step = Literal["interpret", "incident", "opening", "objections", "rejected", "speak", "plan", "give_up", "await"]


def next_step(run: RunState) -> Step | None:
    """None: the run waits for a person, or has ended."""
    if run.approved:
        return None
    if run.incident_queue:
        return "interpret"
    if run.incident_due:
        return "incident"
    if run.reason is None:
        return "opening"
    if run.spoken < len(ADVOCATES):
        return "speak"
    if not run.planned:
        if not run.violations or run.asked_to_revise:
            return "plan"
        return "give_up" if run.failures > MAX_REVISIONS else "rejected"
    if not run.objections_held:
        return "objections"
    return "await" if run.awaiting is None else None
