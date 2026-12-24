"""The person's own plan: same rules as the agents, never shown to them, compared at the end."""
import asyncio

import pytest

from api import sim
from api.city import initial_state
from api.models import Order
from api.orchestrator import BadPlan, Conflict
from api.runstate import rebuild
from api.tests.fakes import FakeAI, last, make, settle, types


def orders(*rows) -> list[Order]:
    return [Order(kind=k, count=n, target=t) for k, n, t in rows]


GOOD = orders(("generator", 1, "hospital_hill"), ("crew", 4, "plant"), ("heater", 3, "foundry"))


def test_player_plan_is_compared_and_hidden_from_agents():
    async def main():
        ai = FakeAI()
        orch = make(ai)
        run = orch.start("ai")
        orch.save_player_plan(run, GOOD)
        await settle(orch, run)
        assert len(ai.calls) == 10 and not any("Your choice" in p or "Your own plan" in p for _, p in ai.calls)
        orch.approve(run, 2)
        outcomes = last(orch, run, "result")["outcomes"]
        assert [o["label"] for o in outcomes] == ["agents", "you", "first_come", "largest_first", "no_action"]
        plan = rebuild(orch.store.events(run)).player
        assert outcomes[1]["cold_person_hours"] == sim.simulate(initial_state(), plan.assignments).cold_person_hours
        with pytest.raises(Conflict):
            orch.save_player_plan(run, GOOD)
    asyncio.run(main())


def test_last_saved_plan_counts_and_waiting_run_stays_waiting():
    async def main():
        orch = make()
        run = orch.start("ai")
        await settle(orch, run)
        orch.save_player_plan(run, GOOD)
        orch.save_player_plan(run, GOOD[:2])
        assert orch.store.status(run) == "awaiting_approval"
        orch.approve(run, 2)
        assert len(last(orch, run, "result")["outcomes"][1]["plan"]["assignments"]) == 2
    asyncio.run(main())


@pytest.mark.parametrize("bad,words", [
    (GOOD + orders(("heater", 4, "lakeside")), "uses 7 heaters"), (GOOD[1:], "hospital battery"),
    (GOOD + orders(("bus", 1, "plant")), "Only crews")])
def test_player_plan_follows_the_same_rules(bad, words):
    async def main():
        orch = make()
        run = orch.start("ai")
        with pytest.raises(BadPlan, match=words):
            orch.save_player_plan(run, bad)
        assert "player_plan" not in types(orch, run)
        await settle(orch, run)
    asyncio.run(main())


def test_incident_can_break_a_saved_plan_without_stopping_the_run():
    async def main():
        orch = make()
        run = orch.start("ai")
        orch.save_player_plan(run, GOOD[:2] + orders(("heater", 3, "riverside")))
        orch.add_incident(run, "The bridge to Riverside is closed")
        await settle(orch, run)
        orch.approve(run, last(orch, run, "awaiting_approval")["version"])
        you = last(orch, run, "result")["outcomes"][1]
        city = rebuild(orch.store.events(run)).city
        assert you["cold_person_hours"] == sim.simulate(city, rebuild(orch.store.events(run)).player.assignments[:2]).cold_person_hours
    asyncio.run(main())
