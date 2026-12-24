"""Shared contract. Mirrored by web/lib/types.ts; change both together."""
from typing import Literal

from pydantic import BaseModel, Field

DistrictId = Literal["riverside", "hospital_hill", "old_town", "northgate",
                     "university", "lakeside", "foundry", "greenfield"]
Target = Literal["riverside", "hospital_hill", "old_town", "northgate",
                 "university", "lakeside", "foundry", "greenfield", "plant"]
UnitKind = Literal["heater", "generator", "crew", "bus"]
AgentId = Literal["medical", "heat", "transport", "residents", "dispatcher"]
Mode = Literal["ai", "demo"]
Status = Literal["running", "awaiting_approval", "approved", "error"]


class District(BaseModel):
    id: DistrictId
    name: str
    population: int
    building_type: str
    tau_hours: float
    start_temp_c: float
    heater_gain_c: float = Field(description="Rise of equilibrium temperature per heater")
    travel_hours: float
    road_closed: bool = False


class Fleet(BaseModel):
    heater: int = 6
    generator: int = 3
    crew: int = 4
    bus: int = 10


class CityState(BaseModel):
    outdoor_c: float = -30
    horizon_hours: int = 24
    step_minutes: int = 30
    districts: list[District]
    fleet: Fleet = Fleet()
    hospital_battery_hours: float


class Assignment(BaseModel):
    kind: UnitKind
    count: int = Field(ge=1, le=20)
    target: Target
    why: str = Field(max_length=200)


class Plan(BaseModel):
    version: int
    summary: str = Field(max_length=400)
    assignments: list[Assignment]


class Violation(BaseModel):
    code: Literal["over_fleet", "road_closed", "hospital_power", "bad_target"]
    message: str
    target: Target | None = None


class Forecast(BaseModel):
    district: DistrictId
    heaters: int
    hours_to_pipe_risk: float | None
    temp_at_end_c: float


class Effect(BaseModel):
    kind: Literal["road_closed", "equipment_change", "weather_change", "urgent_need"]
    district: DistrictId | None = None
    unit: UnitKind | None = None
    amount: float | None = None
    note: str = Field(default="", max_length=200)


class Outcome(BaseModel):
    label: Literal["agents", "you", "first_come", "largest_first", "no_action"]
    title: str
    plan: Plan
    cold_person_hours: int
    pipe_risk_districts: int
    hospital_hours_without_power: float
    temperatures: dict[DistrictId, list[float]]
    plant_restored_hour: float | None


class StartRun(BaseModel):
    mode: Mode | None = None  # None: AI when a key exists, otherwise Demo


class IncidentIn(BaseModel):
    text: str = Field(min_length=3, max_length=300)


class Order(BaseModel):
    kind: UnitKind
    count: int = Field(ge=1, le=20)
    target: Target


class PlayerPlanIn(BaseModel):
    assignments: list[Order] = Field(max_length=36)  # four kinds, nine places


class ApproveIn(BaseModel):
    version: int


class Event(BaseModel):
    seq: int
    type: str
    agent: AgentId | None = None
    payload: dict
    created_at: str


class RunView(BaseModel):
    id: str
    mode: Mode
    status: Status
    events: list[Event]


class Health(BaseModel):
    ok: bool
    mode: Mode
    model: str | None
