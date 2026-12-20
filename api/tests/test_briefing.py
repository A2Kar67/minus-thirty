"""The facts given to AI agents must match the simulation."""
import time

from api import briefing, sim
from api.agents import prompts
from api.city import ADVOCATES, initial_state
from api.models import Assignment, Plan
from api.moves import run_units, shift, still_valid
from api.runstate import RunState, Said


def units(*rows):
    return [Assignment(kind=k, count=n, target=t, why="w") for k, n, t in rows]


def state(*rows, reason="objections", **extra) -> RunState:
    plan = Plan(version=1, summary="s", assignments=units(*rows)) if rows else None
    return RunState(city=initial_state(), reason=reason, plan=plan, **extra)


BASE = (("crew", 4, "plant"), ("generator", 1, "hospital_hill"), ("heater", 3, "greenfield"), ("heater", 3, "old_town"))


def test_status_says_what_is_settled():
    run = state(*BASE)
    assert "Settled: the hospital keeps its power" in briefing.duty_status("medical", run)
    assert "repaired at hour 12" in briefing.duty_status("heat", run)
    nothing = state(reason="opening")
    assert "NOT settled: the hospital is dark for 19 hours" in briefing.duty_status("medical", nothing)
    assert "NOT settled: the plant" in briefing.duty_status("heat", nothing)


def test_swaps_match_the_simulation():
    run = state(*BASE)
    sent = still_valid(run)
    move = briefing._best_swaps("heat", run, sent, 1)[0]
    before, after = run_units(run.city, sent), run_units(run.city, shift(sent, *move))
    text = briefing.swaps_for("heat", run).splitlines()[0]
    assert str(abs(after.cold_person_hours - before.cold_person_hours)) in text
    saved = [k for k, h in after.pipe_risk.items() if h is None and before.pipe_risk[k] is not None]
    assert saved and all(sim.district(run.city, k).name in text for k in saved)


def test_refused_wish_is_not_offered_again():
    run = state(*BASE)
    kind, count, _, target = briefing._best_swaps("heat", run, still_valid(run), 1)[0]
    run.said.append(Said(agent="heat", text="t", to=None, round=1, requests=[{"kind": kind, "count": 9, "target": target}]))
    again = briefing._best_swaps("heat", run, still_valid(run), 9)
    assert (kind, target) not in {(m[0], m[3]) for m in again}


def test_closed_road_is_never_offered_to_heavy_units():
    run = state(*BASE, reason="incident")
    sim.district(run.city, "riverside").road_closed = True
    for agent in ADVOCATES:
        for kind, _, _, target in briefing._best_swaps(agent, run, still_valid(run), 99):
            assert not (target == "riverside" and kind in sim.HEAVY)


def test_prompts_contain_the_briefing_and_stay_quick():
    start = time.perf_counter()
    for agent in ADVOCATES:
        assert "FROM THE SIMULATION" in prompts.advocate(agent, state(*BASE))[1]
        assert "NOBODY ACTING YET" in prompts.advocate(agent, state(reason="opening"))[1]
    assert "BEST SINGLE CHANGE FOR EACH DUTY" in prompts.dispatcher(state(*BASE))[1]
    assert "BEST SINGLE CHANGE" not in prompts.dispatcher(state(reason="opening"))[1]
    assert time.perf_counter() - start < 10
