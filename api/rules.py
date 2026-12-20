"""Demo mode agents. Plain rules over the current state and the simulation; no AI.

Each advocate looks for the single change that helps its own duty most. The dispatcher accepts a change only if the
public measures improve, so colleagues lose arguments for a reason that the simulation can show.
"""
from typing import Callable, Iterator

from . import sim
from .agents.schemas import AdvocateReply, DispatchReply, ForecastAsk, Request
from .city import ELDERLY, HOME_PATIENTS
from .models import AgentId, Assignment, CityState, UnitKind
from .runstate import RunState
from .wording import listed, units

Units = dict[tuple[UnitKind, str], int]  # (kind, target) -> count
Score = tuple[float, ...]  # smaller is better
MAX_MOVE = 3
DUTY_UNITS: dict[AgentId, tuple[UnitKind, ...]] = {
    "medical": ("generator", "heater"), "heat": ("heater", "crew"),
    "transport": ("bus", "crew"), "residents": ("generator", "bus")}


def _run(city: CityState, sent: Units) -> sim.SimRun:
    return sim.simulate(city, [Assignment(kind=k, count=n, target=t, why="") for (k, t), n in sent.items()])


def _chill(run: sim.SimRun, district_id: str) -> float:
    """How long and how far a district is below 12 °C."""
    return sum(max(0.0, sim.COLD_C - t) for t in run.temperatures[district_id])


def _score(agent: AgentId, city: CityState, sent: Units) -> Score:
    run = _run(city, sent)
    risk = [h for h in run.pipe_risk.values() if h is not None]
    if agent == "medical":
        return run.hospital_hours_without_power, sum(n * _chill(run, k) for k, n in HOME_PATIENTS.items())
    if agent == "heat":
        return len(risk), -sum(risk), run.restored_hour or 99
    if agent == "transport":
        return (run.cold_person_hours,)
    if agent == "residents":
        return (sum(run.cold_by_district[d.id] / d.population * ELDERLY[d.id] for d in city.districts),)
    return run.hospital_hours_without_power, len(risk), run.cold_person_hours  # dispatcher: the public measures


def _idle(city: CityState, sent: Units, kind: UnitKind) -> int:
    return getattr(city.fleet, kind) - sum(n for (k, _), n in sent.items() if k == kind)


def _can_go(city: CityState, kind: UnitKind, target: str) -> bool:
    if target == "plant":
        return kind == "crew"
    return sim.arrival(sim.district(city, target), kind) is not None


def _donors(sent: Units, kind: UnitKind, target: str) -> list[str]:
    """Places that could give up units. The hospital never gives up its generator."""
    return [t for (k, t), n in sent.items() if k == kind and n and t != target
            and (k, t) != ("generator", "hospital_hill")]


def _shift(sent: Units, kind: UnitKind, count: int, source: str | None, target: str) -> Units:
    new = dict(sent)
    if source:
        new[kind, source] -= count
    new[kind, target] = new.get((kind, target), 0) + count
    return {key: n for key, n in new.items() if n}


Move = tuple[UnitKind, int, str | None, str]  # kind, count, source (None: idle), target


def _moves(city: CityState, sent: Units, kinds: tuple[UnitKind, ...], only_idle: bool = False) -> Iterator[Move]:
    for kind in kinds:
        targets = [d.id for d in city.districts] + ["plant"]
        for target in filter(lambda t: _can_go(city, kind, t), targets):
            for source in [None] + ([] if only_idle else _donors(sent, kind, target)):
                have = sent[kind, source] if source else _idle(city, sent, kind)
                most = 1 if kind == "crew" and target != "plant" else MAX_MOVE
                for count in range(1, min(most, have) + 1):
                    yield kind, count, source, target


def _best_move(city: CityState, sent: Units, agent: AgentId, kinds: tuple[UnitKind, ...],
               only_idle: bool = False, refused: Units | None = None) -> Move | None:
    best, best_score = None, _score(agent, city, sent)
    for move in _moves(city, sent, kinds, only_idle):
        kind, count, _, target = move
        if sent.get((kind, target), 0) + count <= (refused or {}).get((kind, target), 0):
            continue
        score = _score(agent, city, _shift(sent, *move))
        if score < best_score:
            best, best_score = move, score
    return best


def _still_valid(run: RunState) -> Units:
    """The current plan without units that the latest state no longer allows."""
    sent: Units = {}
    for a in run.plan.assignments if run.plan else []:
        count = min(a.count, _idle(run.city, sent, a.kind))
        if count > 0 and _can_go(run.city, a.kind, a.target):
            sent[a.kind, a.target] = sent.get((a.kind, a.target), 0) + count
    if sim.hospital_can_be_powered(run.city) and ("generator", "hospital_hill") not in sent:
        source = None if _idle(run.city, sent, "generator") else _donors(sent, "generator", "hospital_hill")[0]
        sent = _shift(sent, "generator", 1, source, "hospital_hill")
    return sent


# Advocates

def advocate(agent: AgentId, run: RunState) -> AdvocateReply:
    remark = _remark(agent, run)
    if run.plan is None:
        return OPENINGS[agent](run, remark)
    sent = _still_valid(run)
    urgent = _urgent_request(agent, run, sent)
    if urgent:
        return _reply(run, "object", "dispatcher", remark,
                      f"Send {units(urgent.count, urgent.kind)} to {_name(run, urgent.target)} now.", [urgent])
    move = _best_move(run.city, sent, agent, DUTY_UNITS[agent], refused=_refused(agent, run))
    return _argue(agent, run, sent, move, remark) if move else _settle(agent, run, sent, remark)


def _refused(agent: AgentId, run: RunState) -> Units:
    """What this advocate asked for and did not get. It does not ask for the same thing again."""
    granted: Units = {(a.kind, a.target): a.count for a in run.plan.assignments}
    refused: Units = {}
    for said in run.said:
        for q in said.requests if said.agent == agent else []:
            key = q["kind"], q["target"]
            if q["count"] > granted.get(key, 0):
                refused[key] = max(q["count"], refused.get(key, 0))
    return refused


def _name(run: RunState, target: str) -> str:
    return "the plant" if target == "plant" else sim.district(run.city, target).name


def _reply(run: RunState, stance: str, to: AgentId | None, reason: str, ask: str, requests: list[Request],
           forecasts: list[ForecastAsk] | None = None) -> AdvocateReply:
    text = f"{reason} {ask}".strip()
    return AdvocateReply(text=text, stance=stance, to=to, requests=requests, forecasts=forecasts or [],
                         districts=[d.id for d in run.city.districts if d.name in text])


def _asked_by(run: RunState, me: AgentId, kind: UnitKind, target: str | None) -> AgentId:
    """The colleague who last asked for these units."""
    for said in reversed(run.said):
        if said.agent != me and any(r["kind"] == kind and r["target"] == target for r in said.requests):
            return said.agent
    return "dispatcher"


def _remark(agent: AgentId, run: RunState) -> str:
    """One sentence on the latest incident, from this advocate's point of view."""
    dark = _run(run.city, _still_valid(run)).hospital_hours_without_power if run.news else 0
    if agent == "medical" and dark and run.plan:
        return f"No generator can power the hospital now, so it goes dark for {dark:g} hours."
    for e in run.news:
        if e.kind == "road_closed":
            d = sim.district(run.city, e.district)
            risk = _run(run.city, _still_valid(run)).pipe_risk[d.id]
            return {
                "medical": f"The road to {d.name} is closed and {HOME_PATIENTS[d.id]} home patients there cannot be moved.",
                "heat": f"The road to {d.name} is closed to heaters, "
                        + (f"so its pipes are at risk from hour {risk:.1f}." if risk else "but its pipes still hold."),
                "transport": f"{d.name} is closed to heaters and generators, but crews and buses still arrive in "
                             f"{sim.arrival(d, 'bus'):g} hours.",
                "residents": f"{ELDERLY[d.id]} elderly residents in {d.name} are behind a closed road.",
            }[agent]
        if e.kind == "equipment_change" and (agent == "transport" or agent == "heat" and e.unit in DUTY_UNITS["heat"]):
            return f"We now have {units(getattr(run.city.fleet, e.unit), e.unit)}."
        if e.kind == "weather_change" and agent == "heat":
            count = sum(h is not None for h in _run(run.city, _still_valid(run)).pipe_risk.values())
            return f"At {run.city.outdoor_c:g} °C, {count} districts are at pipe risk."
        if e.kind == "urgent_need" and agent in ("residents", "medical"):
            return f"{sim.district(run.city, e.district).name} reports an urgent need."
    return ""


def _urgent_request(agent: AgentId, run: RunState, sent: Units) -> Request | None:
    """The residents' advocate asks for an urgent district that has no equipment yet."""
    for e in run.news if agent == "residents" else []:
        helped = {target for kind, target in sent if (kind, target) != ("generator", "hospital_hill")}
        if e.kind != "urgent_need" or e.district in helped:
            continue
        warm_room = e.district != "hospital_hill" and _can_go(run.city, "generator", e.district)
        if warm_room and run.city.fleet.generator > 1:
            return _want(run, "generator", 1, e.district, "Urgent need reported")
        if run.city.fleet.bus:
            return _want(run, "bus", 2, e.district, "Urgent need reported")
    return None


def _want(run: RunState, kind: UnitKind, count: int, target: str, why: str) -> Request | None:
    """A request the fleet and the roads allow, or None."""
    count = min(count, getattr(run.city.fleet, kind))
    return Request(kind=kind, count=count, target=target, why=why) if count and _can_go(run.city, kind, target) else None


def _argue(agent: AgentId, run: RunState, sent: Units, move: Move, remark: str) -> AdvocateReply:
    kind, count, source, target = move
    before, after = _run(run.city, sent), _run(run.city, _shift(sent, *move))
    place = _name(run, target)
    origin = f" from {_name(run, source)}" if source else ""
    what = units(count, kind) if source else f"{count} idle {units(count, kind).split(' ', 1)[1]}"
    risk, later = before.pipe_risk.get(target), after.pipe_risk.get(target)

    reason, ask = "", f"Send {what}{origin} to {place}."
    if target == "plant":
        ask = (f"Send {what}{origin} to the plant, so heat returns at hour {after.restored_hour:g}." if after.restored_hour
               else ask)
    elif kind == "crew":
        reason = f"{place}'s pipes are at risk from hour {risk:.1f}." if risk else ""
        back = f"hour {after.restored_hour:g}" if after.restored_hour else "too late"
        ask = f"Send {what}{origin} to drain {place}, even if plant heat then returns {'at ' if after.restored_hour else ''}{back}."
    elif agent == "medical":
        reason = f"{place} has {HOME_PATIENTS[target]} home patients who cannot be moved."
    elif agent == "heat":
        reason = f"{place}'s pipes are at risk from hour {risk:.1f}." if risk else ""
        effect = f"last until hour {later:.1f}" if later else "hold"
        ask = f"Send {what}{origin} to {place} and its pipes {effect}."
    elif kind == "generator":
        reason = f"{place} has {ELDERLY[target]} elderly residents."
        ask = f"Open a warm room for {sim.WARM_ROOM * count} people in {place} with {what}{origin}."
    else:
        reason = (f"{place} has {ELDERLY[target]} elderly residents." if agent == "residents" else
                  f"{units(sent.get((kind, target), 0) + count, kind)} can reach {place} in {sim.arrival(sim.district(run.city, target), kind):g} hours "
                  f"and shelter {sim.BUS_SEATS * (sent.get((kind, target), 0) + count)} people.")
    if any(e.kind == "road_closed" and e.district != target for e in run.news):
        ask = "We can still " + ask[0].lower() + ask[1:]
    request = Request(kind=kind, count=sent.get((kind, target), 0) + count, target=target, why=(remark or reason or ask)[:200])
    to = _asked_by(run, agent, kind, source) if source else "dispatcher"
    return _reply(run, "object" if source else "need", to, remark or reason, ask, [request])


def _settle(agent: AgentId, run: RunState, sent: Units, remark: str) -> AdvocateReply:
    """Nothing this advocate controls would help its duty more."""
    now = _run(run.city, sent)
    lost = [_name(run, k) for k, h in now.pipe_risk.items() if h is not None]
    dark = now.hospital_hours_without_power
    if agent == "medical" and dark:
        bad, reason = True, f"The hospital will be without power for {dark:g} hours."
    elif agent == "heat" and lost:
        bad, reason = True, f"Pipes in {listed(lost)} are still at risk."
    else:
        bad, reason = False, {"medical": "The hospital keeps its power.", "heat": "No pipes are at risk.",
                              "transport": "Every bus is where it helps most.",
                              "residents": "The warm rooms and buses are where most people need them."}[agent]
    ask = f"I see no better use of {listed([units(2, k).split(' ')[1] for k in DUTY_UNITS[agent]])}, so I accept the plan."
    return _reply(run, "concede" if bad else "support", "dispatcher", remark or reason, ask, [])


# Opening statements, before any plan exists

def _ask_for(run: RunState, *wanted: Request | None) -> tuple[list[Request], str]:
    requests = [r for r in wanted if r]
    if not requests:
        return [], "I have nothing left to ask for."
    return requests, "I need " + listed([f"{units(r.count, r.kind)} for {_name(run, r.target)}" for r in requests]) + "."


def _by_risk(run: RunState) -> list[tuple[float, str]]:
    """Districts heaters can reach, the first to freeze first."""
    return sorted((h, k) for k, h in _run(run.city, {}).pipe_risk.items() if h is not None and _can_go(run.city, "heater", k))


def _open_medical(run: RunState, remark: str) -> AdvocateReply:
    cold = _run(run.city, {})
    reachable = [k for k in HOME_PATIENTS if _can_go(run.city, "heater", k)]
    worst = max(reachable, key=lambda k: HOME_PATIENTS[k] * _chill(cold, k))
    patients = _want(run, "heater", 2, worst, f"{HOME_PATIENTS[worst]} home patients cannot be moved")
    battery = f"The hospital battery lasts {run.city.hospital_battery_hours:g} hours"
    if sim.hospital_can_be_powered(run.city):
        generator, reason = _want(run, "generator", 1, "hospital_hill", battery), battery + "."
    else:
        generator, reason = None, battery + " and no generator can get there."
    requests, ask = _ask_for(run, generator, patients)
    if patients:
        ask = ask[:-1] + f", where {HOME_PATIENTS[worst]} home patients cannot be moved."
    return _reply(run, "need", "heat", remark or reason, ask, requests)


def _open_heat(run: RunState, remark: str) -> AdvocateReply:
    first = _by_risk(run)[:2]
    reason = "Pipes are at risk in " + listed([f"{_name(run, k)} from hour {h:.1f}" for h, k in first]) + "." if first else ""
    heaters = _want(run, "heater", 3, first[0][1], f"Pipes at risk from hour {first[0][0]:.1f}") if first else None
    requests, ask = _ask_for(run, _want(run, "crew", run.city.fleet.crew, "plant", "Repair the plant as early as possible"), heaters)
    if heaters:
        ask = ask[:-1] + ", before any home visits."
    return _reply(run, "object", "medical", remark or reason, ask, requests,
                  [ForecastAsk(district=k, heaters=n) for (_, k), n in zip(first, (3, 2))])


def _open_transport(run: RunState, remark: str) -> AdvocateReply:
    at_risk = [sim.district(run.city, k) for _, k in _by_risk(run)]
    reason, heaters = "", None
    if at_risk:
        near = max(at_risk, key=lambda d: d.population / d.travel_hours)
        far = max(at_risk, key=lambda d: d.travel_hours)
        reason = f"{far.name} is {far.travel_hours:g} hours away and {near.name} only {near.travel_hours:g}."
        heaters = _want(run, "heater", 2, near.id, f"Only {near.travel_hours:g} hours away")
    cold = _run(run.city, {}).cold_by_district
    buses = _want(run, "bus", 5, max(cold, key=cold.get), "Most people in the cold")
    requests, ask = _ask_for(run, heaters, buses)
    return _reply(run, "object", "heat", remark or reason, ask, requests)


def _open_residents(run: RunState, remark: str) -> AdvocateReply:
    cold = _run(run.city, {}).cold_by_district
    worst = max(run.city.districts, key=lambda d: cold[d.id] / d.population * ELDERLY[d.id])
    generator = _want(run, "generator", 1, worst.id, "Warm room") if worst.id != "hospital_hill" else None
    requests, ask = _ask_for(run, generator, _want(run, "bus", 5, worst.id, f"{ELDERLY[worst.id]} elderly residents"))
    return _reply(run, "need", "transport", remark or f"{worst.name} has {ELDERLY[worst.id]} elderly residents.", ask, requests)


OPENINGS: dict[AgentId, Callable[[RunState, str], AdvocateReply]] = {
    "medical": _open_medical, "heat": _open_heat, "transport": _open_transport, "residents": _open_residents}


# Dispatcher

def dispatcher(run: RunState) -> DispatchReply:
    said = [(s.agent, Request(**r)) for s in run.said if s.round == run.round_of_speech for r in s.requests]
    reasons = {(a.kind, a.target): a.why for a in run.plan.assignments} if run.plan else {}
    reasons["generator", "hospital_hill"] = "Hospital power before the battery ends"
    sent, refused = _still_valid(run), []
    for agent, request in said:
        new = _grant_idle(run.city, sent, request) if run.plan is None else _grant(run, sent, request)
        if new != sent:
            sent = new
            reasons[request.kind, request.target] = request.why
        elif sent.get((request.kind, request.target), 0) < request.count:
            refused.append(f"{units(request.count, request.kind)} at {_name(run, request.target)} ({agent})")
    if run.plan:  # nobody asked for the units that are left, so use them where the public measures improve most
        while move := _best_move(run.city, sent, "dispatcher", sim.KINDS, only_idle=True):
            sent = _shift(sent, *move)
            reasons.setdefault((move[0], move[3]), "Idle units put to use")
    return DispatchReply(summary=_summary(run, sent, refused), assignments=[
        Request(kind=k, count=n, target=t, why=reasons.get((k, t), "Requested in the meeting")) for (k, t), n in sent.items()])


def _grant_idle(city: CityState, sent: Units, request: Request) -> Units:
    """First draft: requests are served in the order they were made, from unused units only."""
    count = min(request.count - sent.get((request.kind, request.target), 0), _idle(city, sent, request.kind))
    if count <= 0 or not _can_go(city, request.kind, request.target):
        return sent
    return _shift(sent, request.kind, count, None, request.target)


def _grant(run: RunState, sent: Units, request: Request) -> Units:
    """Serve a request from idle units, then from the place that can best spare them, if the public measures improve."""
    city, key = run.city, (request.kind, request.target)
    options = []
    for first in _donors(sent, *key) or [None]:
        new = _grant_idle(city, sent, request)
        for source in sorted(_donors(sent, *key), key=lambda t: t != first):
            count = min(request.count - new.get(key, 0), new.get((request.kind, source), 0))
            if count > 0 and _can_go(city, *key):
                new = _shift(new, request.kind, count, source, request.target)
        options.append(new)
    best = min(options, key=lambda new: _score("dispatcher", city, new))
    old_score, new_score = _score("dispatcher", city, sent), _score("dispatcher", city, best)
    if any(e.kind == "urgent_need" and e.district == request.target for e in run.news):
        return best if new_score[:2] <= old_score[:2] else sent  # urgent: more cold elsewhere is accepted
    return best if new_score < old_score else sent


def _summary(run: RunState, sent: Units, refused: list[str]) -> str:
    result = _run(run.city, sent)
    lost = [_name(run, k) for k, h in result.pipe_risk.items() if h is not None]
    heat = f"Plant heat returns at hour {result.restored_hour:g}" if result.restored_hour else "Plant heat does not return in time"
    risk = f"pipes stay at risk in {listed(lost)}" if lost else "no pipes are at risk"
    dark = result.hospital_hours_without_power
    risk += f", and the hospital is without power for {dark:g} hours" if dark else ""
    return f"{heat} and {risk}." + (f" Not granted: {listed(refused)}." if refused else "")
