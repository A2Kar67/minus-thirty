"""Deterministic heat and equipment model. The only source of numbers; no AI here."""
from dataclasses import dataclass
from itertools import pairwise
from math import exp, isfinite, log

from .models import (Assignment, CityState, District, DistrictId, Effect, Forecast, Outcome, Plan,
                     UnitKind, Violation)
from .wording import units as count_units

INDOOR_C = 21.0  # normal heating; equilibrium never exceeds it
COLD_C = 12.0
PIPE_C = 5.0
REPAIR_CREW_HOURS = 48
DRAIN_HOURS = 4
CLOSED_ROAD_DELAY = 4
WARM_ROOM = 1200
BUS_SEATS = 300
MIN_OUTDOOR_C = -50
MAX_UNITS = 20
HEAVY: tuple[UnitKind, ...] = ("heater", "generator")
KINDS: tuple[UnitKind, ...] = ("heater", "generator", "crew", "bus")
# Equal shares used by both simple comparison plans.
HEATERS_EACH = 2
BUSES_EACH = 3


@dataclass(frozen=True)
class SimRun:
    temperatures: dict[DistrictId, list[float]]
    pipe_risk: dict[DistrictId, float | None]  # hour the district falls below 5 °C undrained
    cold_by_district: dict[DistrictId, float]
    cold_person_hours: int
    hospital_hours_without_power: float
    restored_hour: float | None


def district(state: CityState, district_id: str) -> District:
    return next(d for d in state.districts if d.id == district_id)


def arrival(d: District, kind: UnitKind) -> float | None:
    """Hour a unit starts work in the district; None when it cannot get there."""
    if not d.road_closed:
        return d.travel_hours
    return None if kind in HEAVY else d.travel_hours + CLOSED_ROAD_DELAY


def _units(state: CityState, assignments: list[Assignment]) -> dict[tuple[str, str], int]:
    """Units per (kind, target). Units beyond the fleet do not exist, so they are cut in plan order."""
    left = state.fleet.model_dump()
    units: dict[tuple[str, str], int] = {}
    for a in assignments:
        count = min(a.count, left[a.kind])
        left[a.kind] -= count
        units[a.kind, a.target] = units.get((a.kind, a.target), 0) + count
    return units


def _hours_to(temp: float, eq: float, tau: float, threshold: float) -> float:
    return tau * log((temp - eq) / (threshold - eq))


def _simulate_district(state: CityState, d: District, units: dict[tuple[str, str], int],
                       restored: float | None) -> tuple[list[float], float | None, float]:
    heavy_at, light_at = arrival(d, "heater"), arrival(d, "crew")
    heat = d.heater_gain_c * units.get(("heater", d.id), 0)
    drain_at = light_at + DRAIN_HOURS if units.get(("crew", d.id)) else None
    if drain_at is not None and restored is not None and drain_at >= restored:
        drain_at = None  # heat is already back, nothing to drain
    sheltered = BUS_SEATS * units.get(("bus", d.id), 0)
    warm_room = WARM_ROOM * units.get(("generator", d.id), 0) if d.id != "hospital_hill" else 0

    steps = state.horizon_hours * 60 // state.step_minutes
    grid = [i * state.step_minutes / 60 for i in range(steps + 1)]
    changes = {t for t in (heavy_at, light_at, drain_at, restored) if t is not None and t < state.horizon_hours}
    on_grid = set(grid)

    temp, risk, drained, cold = d.start_temp_c, None, False, 0.0
    temps = [round(temp, 2)]
    for start, end in pairwise(sorted(on_grid | changes)):
        if start == drain_at and risk is None:
            drained = True
        arrived = heavy_at is not None and start >= heavy_at
        if restored is not None and start >= restored and not drained:
            eq = INDOOR_C
        else:
            eq = min(INDOOR_C, state.outdoor_c + (heat if arrived else 0))
        after = eq + (temp - eq) * exp(-(end - start) / d.tau_hours)

        if risk is None and not drained and after < PIPE_C:
            risk = start + (_hours_to(temp, eq, d.tau_hours, PIPE_C) if temp > PIPE_C else 0)
        below = end - start if min(temp, after) < COLD_C else 0.0
        if below and max(temp, after) > COLD_C:
            crossing = _hours_to(temp, eq, d.tau_hours, COLD_C)
            below = crossing if temp < COLD_C else below - crossing
        helped = (sheltered if start >= light_at else 0) + (warm_room if arrived else 0)
        cold += below * max(0, d.population - helped)

        temp = after
        if end in on_grid:
            temps.append(round(temp, 2))
    return temps, risk, cold


def simulate(state: CityState, assignments: list[Assignment]) -> SimRun:
    units = _units(state, assignments)
    crews = units.get(("crew", "plant"), 0)
    restored = REPAIR_CREW_HOURS / crews if crews else None
    if restored is not None and restored > state.horizon_hours:
        restored = None
    runs = {d.id: _simulate_district(state, d, units, restored) for d in state.districts}

    powered: float = state.horizon_hours
    hospital = next((d for d in state.districts if d.id == "hospital_hill"), None)
    if hospital and units.get(("generator", hospital.id)):
        powered = min(powered, arrival(hospital, "generator") or powered)
    return SimRun(
        temperatures={k: r[0] for k, r in runs.items()},
        pipe_risk={k: r[1] for k, r in runs.items()},
        cold_by_district={k: r[2] for k, r in runs.items()},
        cold_person_hours=round(sum(r[2] for r in runs.values())),
        hospital_hours_without_power=round(max(0.0, powered - state.hospital_battery_hours), 2),
        restored_hour=restored,
    )


def outcome(state: CityState, plan: Plan, label: str, title: str) -> Outcome:
    run = simulate(state, plan.assignments)
    return Outcome(
        label=label, title=title, plan=plan, cold_person_hours=run.cold_person_hours,
        pipe_risk_districts=sum(h is not None for h in run.pipe_risk.values()),
        hospital_hours_without_power=run.hospital_hours_without_power,
        temperatures=run.temperatures, plant_restored_hour=run.restored_hour,
    )


def no_action(state: CityState) -> Outcome:
    return outcome(state, Plan(version=0, summary="No equipment is sent.", assignments=[]), "no_action", "No action")


def forecast(state: CityState, district_id: DistrictId, heaters: int) -> Forecast:
    """One district with this many heaters and no plant repair."""
    plan = [Assignment(kind="heater", count=heaters, target=district_id, why="")] if heaters else []
    run = simulate(state, plan)
    risk = run.pipe_risk[district_id]
    return Forecast(district=district_id, heaters=heaters,
                    hours_to_pipe_risk=None if risk is None else round(risk, 1),
                    temp_at_end_c=round(run.temperatures[district_id][-1], 1))


def check(state: CityState, assignments: list[Assignment]) -> list[Violation]:
    found: list[Violation] = []
    for kind in KINDS:
        used, have = sum(a.count for a in assignments if a.kind == kind), getattr(state.fleet, kind)
        if used > have:
            found.append(Violation(code="over_fleet", message=f"The plan uses {count_units(used, kind)}, but the city has {have}."))
    for a in assignments:
        if a.target == "plant":
            if a.kind != "crew":
                found.append(Violation(code="bad_target", target="plant",
                                       message=f"Only crews can work at the plant, not a {a.kind}."))
        elif arrival(district(state, a.target), a.kind) is None:
            found.append(Violation(code="road_closed", target=a.target, message=(
                f"The road to {district(state, a.target).name} is closed, so a {a.kind} cannot get there.")))
    if hospital_can_be_powered(state) and not any(
            a.kind == "generator" and a.target == "hospital_hill" for a in assignments):
        found.append(Violation(code="hospital_power", target="hospital_hill", message=(
            f"The hospital battery lasts {state.hospital_battery_hours:g} hours and no generator is sent there.")))
    return found


def hospital_can_be_powered(state: CityState) -> bool:
    reach = arrival(district(state, "hospital_hill"), "generator")
    return state.fleet.generator > 0 and reach is not None and reach <= state.hospital_battery_hours


def _equal_shares(state: CityState, order: list[DistrictId], summary: str) -> Plan:
    """Hospital power first, all crews repair the plant, then equal shares down the list."""
    left = state.fleet.model_dump()
    assignments: list[Assignment] = []

    def give(kind: UnitKind, count: int, target: str, why: str) -> None:
        count = min(count, left[kind])
        if count:
            left[kind] -= count
            assignments.append(Assignment(kind=kind, count=count, target=target, why=why))

    if hospital_can_be_powered(state):
        give("generator", 1, "hospital_hill", "Hospital power is required")
    while left["crew"]:
        give("crew", MAX_UNITS, "plant", "Repair the plant")
    for place, district_id in enumerate(order, start=1):
        if not district(state, district_id).road_closed:
            give("heater", HEATERS_EACH, district_id, f"Number {place} on the list")
            if district_id != "hospital_hill":
                give("generator", 1, district_id, f"Number {place} on the list")
        give("bus", BUSES_EACH, district_id, f"Number {place} on the list")
    return Plan(version=0, summary=summary, assignments=assignments)


def first_come(state: CityState, call_order: list[DistrictId]) -> Plan:
    return _equal_shares(state, call_order, "Equal shares in the order the districts called for help.")


def largest_first(state: CityState) -> Plan:
    order = [d.id for d in sorted(state.districts, key=lambda d: -d.population)]
    return _equal_shares(state, order, "Equal shares, starting with the largest population.")


def usable_effects(effects: list[Effect]) -> list[Effect]:
    """Keep only complete effects of the allowed kinds: closed road, equipment, colder weather, urgent need."""
    def ok(e: Effect) -> bool:
        amount = e.amount if e.amount is not None and isfinite(e.amount) else 0
        if e.kind == "equipment_change":
            return e.unit is not None and round(amount) != 0
        if e.kind == "weather_change":
            return amount < 0
        return e.district is not None
    return [e for e in effects if ok(e)]


def apply_effects(state: CityState, effects: list[Effect]) -> CityState:
    """New state after an incident. An urgent need changes priorities, not numbers."""
    new = state.model_copy(deep=True)
    for e in usable_effects(effects):
        if e.kind == "road_closed":
            district(new, e.district).road_closed = True
        elif e.kind == "equipment_change":
            have = getattr(new.fleet, e.unit) + round(e.amount)
            setattr(new.fleet, e.unit, min(MAX_UNITS, max(0, have)))
        elif e.kind == "weather_change":
            new.outdoor_c = max(MIN_OUTDOOR_C, new.outdoor_c + e.amount)
    return new
