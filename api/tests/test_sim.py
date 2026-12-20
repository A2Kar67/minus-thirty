"""Simulation rules from docs/CONTRACTS.md, checked against hand-computed values."""
from math import exp, log

import pytest

from api import sim
from api.city import CALL_ORDER, initial_state
from api.models import Assignment, CityState, District, Effect, Plan


def put(kind: str, count: int, target: str) -> Assignment:
    return Assignment(kind=kind, count=count, target=target, why="test")


def one_district(**changes) -> CityState:
    values = dict(id="riverside", name="Riverside", population=3000, building_type="test", tau_hours=40,
                  start_temp_c=20, heater_gain_c=10, travel_hours=2)
    return CityState(districts=[District(**values | changes)], hospital_battery_hours=5)


def codes(state: CityState, *assignments: Assignment) -> list[str]:
    return [v.code for v in sim.check(state, list(assignments))]


# Heat

def test_cooling_matches_closed_formula():
    run = sim.simulate(one_district(), [])
    temps = run.temperatures["riverside"]
    assert len(temps) == 24 * 60 // 30 + 1
    for i in (0, 1, 17, 48):
        assert temps[i] == pytest.approx(-30 + 50 * exp(-i * 0.5 / 40), abs=0.01)


def test_pipe_risk_hour_is_the_exact_crossing():
    run = sim.simulate(one_district(), [])
    assert run.pipe_risk["riverside"] == pytest.approx(40 * log(50 / 35))
    assert 40 * log(50 / 35) == pytest.approx(0.36 * 40, abs=0.15)


def test_heaters_work_only_after_travel():
    temps = sim.simulate(one_district(), [put("heater", 2, "riverside")]).temperatures["riverside"]
    at_arrival = -30 + 50 * exp(-2 / 40)
    assert temps[4] == pytest.approx(at_arrival, abs=0.01)
    assert temps[48] == pytest.approx(-10 + (at_arrival + 10) * exp(-22 / 40), abs=0.01)


def test_equilibrium_never_exceeds_21():
    temps = sim.simulate(one_district(tau_hours=1), [put("heater", 6, "riverside")]).temperatures["riverside"]
    assert temps[-1] == pytest.approx(21, abs=0.01)
    assert max(temps) <= 21


def test_vector_length_follows_horizon_and_step():
    state = one_district().model_copy(update={"horizon_hours": 12, "step_minutes": 15})
    assert len(sim.simulate(state, []).temperatures["riverside"]) == 49


# Crews

@pytest.mark.parametrize("crews,hour", [(4, 12), (3, 16), (2, 24), (1, None), (0, None)])
def test_plant_repair_time(crews, hour):
    plan = [put("crew", crews, "plant")] if crews else []
    assert sim.simulate(one_district(), plan).restored_hour == hour


def test_split_plant_crews_add_up_and_odd_repair_hours_are_exact():
    state = one_district()
    state.fleet.crew = 5
    run = sim.simulate(state, [put("crew", 2, "plant"), put("crew", 3, "plant")])
    assert run.restored_hour == pytest.approx(9.6)
    at_repair = -30 + 50 * exp(-9.6 / 40)
    assert run.temperatures["riverside"][20] == pytest.approx(21 + (at_repair - 21) * exp(-0.4 / 40), abs=0.01)


def test_draining_prevents_pipe_risk_but_adds_no_heat():
    plain = sim.simulate(one_district(), [])
    drained = sim.simulate(one_district(), [put("crew", 1, "riverside")])
    assert drained.pipe_risk["riverside"] is None
    assert drained.temperatures == plain.temperatures


def test_drained_district_stays_cold_after_plant_repair():
    plan = [put("crew", 1, "riverside"), put("crew", 3, "plant")]
    drained = sim.simulate(one_district(), plan)
    assert drained.restored_hour == 16
    assert drained.temperatures["riverside"][-1] == pytest.approx(-30 + 50 * exp(-24 / 40), abs=0.01)


def test_draining_too_late_does_not_help():
    state = one_district(tau_hours=15)  # 5 °C after 5.35 h, drained only at hour 6
    assert sim.simulate(state, [put("crew", 1, "riverside")]).pipe_risk["riverside"] == pytest.approx(15 * log(50 / 35))


# People

def test_cold_person_hours_count_time_below_12():
    cold_from = 40 * log(50 / 42)
    assert sim.simulate(one_district(), []).cold_person_hours == round(3000 * (24 - cold_from))


def test_bus_and_warm_room_remove_people_after_arrival_never_below_zero():
    state = one_district(travel_hours=10)
    cold_from = 40 * log(50 / 42)
    before = 3000 * (10 - cold_from)
    run = sim.simulate(state, [put("bus", 2, "riverside"), put("generator", 1, "riverside")])
    assert run.cold_person_hours == round(before + (3000 - 600 - 1200) * 14)
    assert sim.simulate(state, [put("bus", 10, "riverside"), put("generator", 3, "riverside")]).cold_person_hours == round(before)


def test_hospital_generator_ends_outage_and_is_not_a_warm_room():
    state = one_district(id="hospital_hill", travel_hours=7)
    nothing = sim.simulate(state, [])
    run = sim.simulate(state, [put("generator", 1, "hospital_hill")])
    assert nothing.hospital_hours_without_power == 19
    assert run.hospital_hours_without_power == 2
    assert run.cold_person_hours == nothing.cold_person_hours


# Roads and fleet

def test_closed_road_stops_heavy_units_and_delays_light_ones():
    closed = one_district(road_closed=True)
    nothing = sim.simulate(closed, [])
    heavy = sim.simulate(closed, [put("heater", 4, "riverside"), put("generator", 1, "riverside")])
    assert heavy == nothing
    cold_from = 40 * log(50 / 42)  # 6.97 h; buses arrive at 2 + 4 = 6 h
    buses = sim.simulate(closed, [put("bus", 10, "riverside")])
    assert cold_from > 6 and buses.cold_person_hours == 0
    late_drain = one_district(road_closed=True, tau_hours=25)  # 5 °C at 8.9 h, drained at 2 + 4 + 4 = 10 h
    assert sim.simulate(late_drain, [put("crew", 1, "riverside")]).pipe_risk["riverside"] is not None


def test_units_beyond_the_fleet_do_not_exist():
    state = one_district()
    assert sim.simulate(state, [put("heater", 6, "riverside")]) == sim.simulate(state, [put("heater", 9, "riverside")])


def test_each_violation():
    state = initial_state()
    generator = put("generator", 1, "hospital_hill")
    assert codes(state, generator) == []
    assert codes(state) == ["hospital_power"]
    assert codes(state, generator, put("heater", 4, "foundry"), put("heater", 3, "riverside")) == ["over_fleet"]
    for kind in ("heater", "generator", "bus"):
        assert codes(state, generator, put(kind, 1, "plant")) == ["bad_target"]
    next(d for d in state.districts if d.id == "riverside").road_closed = True
    assert codes(state, generator, put("heater", 1, "riverside")) == ["road_closed"]
    assert codes(state, generator, put("generator", 1, "riverside")) == ["road_closed"]
    assert codes(state, generator, put("crew", 1, "riverside"), put("bus", 1, "riverside")) == []


def test_hospital_rule_applies_only_when_it_can_be_met():
    state = initial_state()
    hospital = next(d for d in state.districts if d.id == "hospital_hill")
    hospital.road_closed = True
    assert codes(state) == []
    hospital.road_closed = False
    hospital.travel_hours = state.hospital_battery_hours + 1
    assert codes(state) == []
    hospital.travel_hours = 1
    state.fleet.generator = 0
    assert codes(state) == []


def test_forecast_uses_the_same_model():
    state = one_district()
    cold = sim.forecast(state, "riverside", 0)
    assert cold.hours_to_pipe_risk == pytest.approx(14.3)
    warm = sim.forecast(state, "riverside", 4)
    assert warm.hours_to_pipe_risk is None and warm.temp_at_end_c > cold.temp_at_end_c


# Incidents

def test_each_effect_changes_the_state_and_not_the_original():
    state = initial_state()
    changed = sim.apply_effects(state, [
        Effect(kind="road_closed", district="riverside"),
        Effect(kind="equipment_change", unit="heater", amount=-2),
        Effect(kind="equipment_change", unit="bus", amount=3),
        Effect(kind="weather_change", amount=-5),
        Effect(kind="urgent_need", district="lakeside", note="Care home"),
    ])
    assert next(d for d in changed.districts if d.id == "riverside").road_closed
    assert (changed.fleet.heater, changed.fleet.bus, changed.outdoor_c) == (4, 13, -35)
    assert state == initial_state()


def test_effects_are_bounded():
    state = initial_state()
    changed = sim.apply_effects(state, [Effect(kind="equipment_change", unit="crew", amount=-50),
                                        Effect(kind="weather_change", amount=-500)])
    assert changed.fleet.crew == 0 and changed.outdoor_c == -50


def test_incomplete_or_unsupported_effects_are_dropped():
    bad = [Effect(kind="road_closed"), Effect(kind="equipment_change", unit="bus"),
           Effect(kind="equipment_change", amount=-1), Effect(kind="weather_change", amount=5),
           Effect(kind="weather_change"), Effect(kind="urgent_need"),
           Effect(kind="equipment_change", unit="bus", amount=float("nan"))]
    assert sim.usable_effects(bad) == []


# The scenario and the simple plans

def scenarios() -> list[CityState]:
    states = [initial_state()]
    for d in states[0].districts:
        states.append(sim.apply_effects(states[0], [Effect(kind="road_closed", district=d.id)]))
    for kind in ("heater", "generator", "crew", "bus"):
        states.append(sim.apply_effects(states[0], [Effect(kind="equipment_change", unit=kind, amount=-99)]))
        states.append(sim.apply_effects(states[0], [Effect(kind="equipment_change", unit=kind, amount=40)]))
    return states


@pytest.mark.parametrize("state", scenarios())
def test_simple_plans_always_pass_the_checker_and_use_the_fleet(state):
    for plan in (sim.first_come(state, CALL_ORDER), sim.largest_first(state)):
        assert isinstance(plan, Plan)
        assert sim.check(state, plan.assignments) == []
        used = sum(a.count for a in plan.assignments if a.kind == "heater")
        assert used == min(state.fleet.heater, sim.HEATERS_EACH * sum(not d.road_closed for d in state.districts))


def test_simple_plans_beat_doing_nothing():
    state = initial_state()
    nothing = sim.simulate(state, [])
    for plan in (sim.first_come(state, CALL_ORDER), sim.largest_first(state)):
        run = sim.simulate(state, plan.assignments)
        assert run.cold_person_hours < nothing.cold_person_hours
        assert run.hospital_hours_without_power == 0


def test_no_action_puts_several_districts_at_risk_at_different_times():
    hours = [h for h in sim.simulate(initial_state(), []).pipe_risk.values() if h is not None]
    assert len(hours) >= 4
    assert len({round(h) for h in hours}) >= 4


def test_fleet_cannot_save_every_district():
    assert best_possible_risk(initial_state()) >= 1


def best_possible_risk(state: CityState) -> int:
    """Try every useful split of crews and heaters. Buses and generators do not affect pipes."""
    best = len(state.districts)
    for at_plant in range(state.fleet.crew + 1):
        plant = [put("crew", at_plant, "plant")] if at_plant else []
        need: list[int] = []  # heaters needed per district, when no crew drains it
        drainable: list[bool] = []
        for d in state.districts:
            def safe(extra: list[Assignment]) -> bool:
                return sim.simulate(state, plant + extra).pipe_risk[d.id] is None
            options = [n for n in range(state.fleet.heater + 1) if safe([put("heater", n, d.id)] if n else [])]
            need.append(options[0] if options else 99)
            drainable.append(safe([put("crew", 1, d.id)]))
        spare = state.fleet.crew - at_plant
        hard = sorted(range(len(need)), key=lambda i: -need[i])
        for mask in range(1 << len(need)):
            drained = [i for i in hard if mask >> i & 1]
            if len(drained) > spare or not all(drainable[i] for i in drained):
                continue
            left, lost = state.fleet.heater, 0
            for n in sorted(need[i] for i in hard if i not in drained):
                if n <= left:
                    left -= n
                else:
                    lost += 1
            best = min(best, lost)
    return best
