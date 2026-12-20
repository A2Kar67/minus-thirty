"""What the simulation tells the AI agents about a plan. Numbers only; the agents decide what to argue."""
from . import sim
from .city import ADVOCATES, ELDERLY, HOME_PATIENTS
from .models import AgentId, DistrictId
from .moves import (DUTY_UNITS, Move, Units, all_moves, run_units, score, shift, still_valid)
from .runstate import RunState
from .wording import listed, units

SWAPS_SHOWN = 3


def _name(run: RunState, target: str) -> str:
    return "the plant" if target == "plant" else sim.district(run.city, target).name


def _sent(run: RunState) -> Units:
    """The current plan as the latest state allows it. Nothing is sent before the first plan."""
    return still_valid(run) if run.plan else {}


def _cold_hours(run: RunState, result: sim.SimRun, district_id: DistrictId) -> float:
    return sum(t < sim.COLD_C for t in result.temperatures[district_id]) * run.city.step_minutes / 60


def _people_in_cold(run: RunState, result: sim.SimRun, people: dict[DistrictId, int], who: str) -> str:
    worst = sorted(people, key=lambda k: -people[k] * _cold_hours(run, result, k))
    rows = [f"{_name(run, k)} {people[k]} {who} for {_cold_hours(run, result, k):g} h" for k in worst
            if _cold_hours(run, result, k)]
    return f"Still in homes below 12 °C: {', '.join(rows[:4]) or 'nobody'}."


def duty_status(agent: AgentId, run: RunState) -> str:
    """How this advocate's duty stands now: what is settled and what is not."""
    result = run_units(run.city, _sent(run))
    if agent == "medical":
        dark = result.hospital_hours_without_power
        power = f"NOT settled: the hospital is dark for {dark:g} hours." if dark else "Settled: the hospital keeps its power."
        return f"{power} {_people_in_cold(run, result, HOME_PATIENTS, 'home patients')}"
    if agent == "heat":
        risk = [f"{_name(run, k)} from hour {h:.1f}" for k, h in result.pipe_risk.items() if h is not None]
        plant = (f"Settled: the plant is repaired at hour {result.restored_hour:g}." if result.restored_hour
                 else "NOT settled: the plant is not repaired in time.")
        return f"{plant} Pipes still at risk: {', '.join(risk) or 'none'}."
    if agent == "transport":
        trips = [f"{units(n, k)} reach {_name(run, t)} at hour {sim.arrival(sim.district(run.city, t), k):g}, "
                 f"homes there stay below 12 °C for {_cold_hours(run, result, t):g} h"
                 for (k, t), n in _sent(run).items() if k == "bus"]
        return f"Bus trips: {'; '.join(trips) or 'none yet'}."
    return _people_in_cold(run, result, ELDERLY, "elderly residents")


def _refused(agent: AgentId, run: RunState) -> set[tuple[str, str]]:
    granted = {(a.kind, a.target): a.count for a in run.plan.assignments} if run.plan else {}
    return {(r["kind"], r["target"]) for s in run.said if run.plan and s.agent == agent for r in s.requests
            if r["count"] > granted.get((r["kind"], r["target"]), 0)}


def _best_swaps(agent: AgentId, run: RunState, sent: Units, limit: int) -> list[Move]:
    """The best change for this duty at each place, best first. Already refused requests are left out."""
    refused = _refused(agent, run)
    now = score(agent, run.city, sent)
    best: dict[tuple[str, str], tuple[tuple[float, ...], Move]] = {}
    for move in all_moves(run.city, sent, DUTY_UNITS[agent]):
        key, result = (move[0], move[3]), score(agent, run.city, shift(sent, *move))
        if key not in refused and result < now and (key not in best or result < best[key][0]):
            best[key] = result, move
    return [move for _, move in sorted(best.values(), key=lambda row: row[0])[:limit]]


def _describe(run: RunState, sent: Units, move: Move) -> str:
    kind, count, source, target = move
    before, after = run_units(run.city, sent), run_units(run.city, shift(sent, *move))
    saved = [_name(run, k) for k, h in after.pipe_risk.items() if h is None and before.pipe_risk[k] is not None]
    lost = [_name(run, k) for k, h in after.pipe_risk.items() if h is not None and before.pipe_risk[k] is None]
    change = after.cold_person_hours - before.cold_person_hours
    effects = [f"saves the pipes in {listed(saved)}"] if saved else []
    effects += [f"puts the pipes in {listed(lost)} at risk"] if lost else []
    effects += [f"{abs(change)} {'more' if change > 0 else 'fewer'} person-hours in the cold"] if change else []
    if after.restored_hour != before.restored_hour:
        effects.append(f"plant heat returns {'at hour %g' % after.restored_hour if after.restored_hour else 'too late'}")
    origin = f"from {_name(run, source)}" if source else "not yet used"
    return f"{units(count, kind)} ({origin}) to {_name(run, target)}: {', '.join(effects) or 'no change in the public measures'}"


def swaps_for(agent: AgentId, run: RunState) -> str:
    sent = _sent(run)
    rows = [f"- {_describe(run, sent, m)}" for m in _best_swaps(agent, run, sent, SWAPS_SHOWN)]
    return "\n".join(rows) or "- No single change would help your duty more."


def swaps_for_dispatcher(run: RunState) -> str:
    """The best change for each duty, with its price, so the dispatcher can weigh them."""
    sent = _sent(run)
    rows = [f"- For {agent}: {_describe(run, sent, m)}" for agent in ADVOCATES for m in _best_swaps(agent, run, sent, 1)]
    return "\n".join(rows) or "- No single change helps any duty."
