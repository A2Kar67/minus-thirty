"""The fictional city. Every number is illustrative and chosen to make the exercise hard."""
from . import sim
from .models import AgentId, CityState, District, DistrictId

ADVOCATES: list[AgentId] = ["medical", "heat", "transport", "residents"]

# Order in which districts first called the city for help.
CALL_ORDER: list[DistrictId] = ["university", "old_town", "foundry", "riverside",
                                "greenfield", "northgate", "lakeside", "hospital_hill"]
# Patients at home who cannot be moved by bus.
HOME_PATIENTS: dict[DistrictId, int] = {
    "riverside": 30, "hospital_hill": 10, "old_town": 60, "northgate": 35,
    "university": 5, "lakeside": 45, "foundry": 15, "greenfield": 10}
ELDERLY: dict[DistrictId, int] = {
    "riverside": 900, "hospital_hill": 400, "old_town": 1100, "northgate": 1200,
    "university": 150, "lakeside": 500, "foundry": 350, "greenfield": 300}


def initial_state() -> CityState:
    rows = [
        # id, name, population, buildings, tau h, start °C, °C per heater, travel h
        ("riverside", "Riverside", 5200, "Panel blocks from the 1970s", 29, 20, 6, 1.5),
        ("hospital_hill", "Hospital Hill", 2600, "Hospital and brick flats", 75, 21, 10, 1),
        ("old_town", "Old Town", 3400, "Thick brick houses", 58, 19, 8, 1),
        ("northgate", "Northgate", 6400, "High panel towers", 33, 20, 4, 2),
        ("university", "University", 4200, "Dormitories and lecture halls", 48, 20, 8, 1.5),
        ("lakeside", "Lakeside", 2400, "Timber houses", 25, 20, 9, 5),
        ("foundry", "Foundry", 3000, "Thin-walled workers' housing", 22, 19, 9, 3.5),
        ("greenfield", "Greenfield", 3800, "New insulated flats", 95, 21, 9, 3),
    ]
    return CityState(
        districts=[District(id=i, name=n, population=p, building_type=b, tau_hours=tau, start_temp_c=t0,
                            heater_gain_c=gain, travel_hours=travel)
                   for i, n, p, b, tau, t0, gain, travel in rows],
        hospital_battery_hours=5,
    )


def private_facts(agent: AgentId, state: CityState) -> list[str]:
    """What only this advocate knows. Computed from the current state, so an incident updates it."""
    names = {d.id: d.name for d in state.districts}
    if agent == "medical":
        patients = ", ".join(f"{names[k]} {n}" for k, n in HOME_PATIENTS.items())
        return [f"The hospital battery lasts {state.hospital_battery_hours:g} hours after the plant stops.",
                f"Home patients who cannot be moved by bus, only kept warm where they are: {patients}."]
    if agent == "heat":
        risk = sim.simulate(state, []).pipe_risk
        order = sorted((h, k) for k, h in risk.items() if h is not None)
        safe = [names[k] for k, h in risk.items() if h is None]
        return ["Without help, pipes are at risk from hour: " + ", ".join(f"{names[k]} {h:.1f}" for h, k in order) + ".",
                f"Safe for {state.horizon_hours} hours without help: {', '.join(safe) or 'none'}.",
                "One heater raises the temperature a district settles at by: "
                + ", ".join(f"{d.name} {d.heater_gain_c:g} °C" for d in state.districts) + ".",
                "Plant repair takes 48 hours of crew work: 4 crews finish at hour 12, 3 at hour 16, 2 at hour 24."]
    if agent == "transport":
        return ["Travel hours from the depot: " + ", ".join(f"{d.name} {d.travel_hours:g}" for d in state.districts) + ".",
                "A closed road stops heaters and generators. Crews and buses need 4 hours more."]
    if agent == "residents":
        return ["Elderly residents: " + ", ".join(f"{names[k]} {n}" for k, n in ELDERLY.items()) + ".",
                f"Districts called for help in this order: {', '.join(names[k] for k in CALL_ORDER)}."]
    return []
