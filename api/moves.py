"""Single changes to a plan, tested in the simulation. Used by Demo mode and to brief the AI agents; no AI here."""
from typing import Iterator

from . import sim
from .city import ELDERLY, HOME_PATIENTS
from .models import AgentId, Assignment, CityState, UnitKind
from .runstate import RunState

Units = dict[tuple[UnitKind, str], int]  # (kind, target) -> count
Score = tuple[float, ...]  # smaller is better
MAX_MOVE = 3
DUTY_UNITS: dict[AgentId, tuple[UnitKind, ...]] = {
    "medical": ("generator", "heater"), "heat": ("heater", "crew"),
    "transport": ("bus", "crew"), "residents": ("generator", "bus")}


def run_units(city: CityState, sent: Units) -> sim.SimRun:
    return sim.simulate(city, [Assignment(kind=k, count=n, target=t, why="") for (k, t), n in sent.items()])


def chill(run: sim.SimRun, district_id: str) -> float:
    """How long and how far a district is below 12 °C."""
    return sum(max(0.0, sim.COLD_C - t) for t in run.temperatures[district_id])


def score(agent: AgentId, city: CityState, sent: Units) -> Score:
    run = run_units(city, sent)
    risk = [h for h in run.pipe_risk.values() if h is not None]
    if agent == "medical":
        return run.hospital_hours_without_power, sum(n * chill(run, k) for k, n in HOME_PATIENTS.items())
    if agent == "heat":
        return len(risk), -sum(risk), run.restored_hour or 99
    if agent == "transport":
        return (run.cold_person_hours,)
    if agent == "residents":
        return (sum(run.cold_by_district[d.id] / d.population * ELDERLY[d.id] for d in city.districts),)
    return run.hospital_hours_without_power, len(risk), run.cold_person_hours  # dispatcher: the public measures


def idle(city: CityState, sent: Units, kind: UnitKind) -> int:
    return getattr(city.fleet, kind) - sum(n for (k, _), n in sent.items() if k == kind)


def can_go(city: CityState, kind: UnitKind, target: str) -> bool:
    if target == "plant":
        return kind == "crew"
    return sim.arrival(sim.district(city, target), kind) is not None


def donors(sent: Units, kind: UnitKind, target: str) -> list[str]:
    """Places that could give up units. The hospital never gives up its generator."""
    return [t for (k, t), n in sent.items() if k == kind and n and t != target
            and (k, t) != ("generator", "hospital_hill")]


def shift(sent: Units, kind: UnitKind, count: int, source: str | None, target: str) -> Units:
    new = dict(sent)
    if source:
        new[kind, source] -= count
    new[kind, target] = new.get((kind, target), 0) + count
    return {key: n for key, n in new.items() if n}


Move = tuple[UnitKind, int, str | None, str]  # kind, count, source (None: idle), target


def all_moves(city: CityState, sent: Units, kinds: tuple[UnitKind, ...], only_idle: bool = False) -> Iterator[Move]:
    for kind in kinds:
        targets = [d.id for d in city.districts] + ["plant"]
        for target in filter(lambda t: can_go(city, kind, t), targets):
            for source in [None] + ([] if only_idle else donors(sent, kind, target)):
                have = sent[kind, source] if source else idle(city, sent, kind)
                most = 1 if kind == "crew" and target != "plant" else MAX_MOVE
                for count in range(1, min(most, have) + 1):
                    yield kind, count, source, target


def best_move(city: CityState, sent: Units, agent: AgentId, kinds: tuple[UnitKind, ...],
               only_idle: bool = False, refused: Units | None = None) -> Move | None:
    best, best_score = None, score(agent, city, sent)
    for move in all_moves(city, sent, kinds, only_idle):
        kind, count, _, target = move
        if sent.get((kind, target), 0) + count <= (refused or {}).get((kind, target), 0):
            continue
        result = score(agent, city, shift(sent, *move))
        if result < best_score:
            best, best_score = move, result
    return best


def still_valid(run: RunState) -> Units:
    """The current plan without units that the latest state no longer allows."""
    sent: Units = {}
    for a in run.plan.assignments if run.plan else []:
        count = min(a.count, idle(run.city, sent, a.kind))
        if count > 0 and can_go(run.city, a.kind, a.target):
            sent[a.kind, a.target] = sent.get((a.kind, a.target), 0) + count
    if sim.hospital_can_be_powered(run.city) and ("generator", "hospital_hill") not in sent:
        source = None if idle(run.city, sent, "generator") else donors(sent, "generator", "hospital_hill")[0]
        sent = shift(sent, "generator", 1, source, "hospital_hill")
    return sent
