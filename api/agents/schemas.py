"""What an agent must return. Over-long text and lists are cut, because the provider does not enforce length."""
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field

from ..models import AgentId, Assignment, DistrictId, Effect


def _cut(limit: int) -> BeforeValidator:
    def cut(value: object) -> object:
        if isinstance(value, str) and len(value) > limit:
            return value[:limit - 1].rstrip() + "…"
        return value[:limit] if isinstance(value, list) else value
    return BeforeValidator(cut)


class Request(Assignment):
    why: Annotated[str, _cut(200)]


class ForecastAsk(BaseModel):
    district: DistrictId
    heaters: int = Field(ge=0, le=20)


class AdvocateReply(BaseModel):
    text: Annotated[str, _cut(400)] = Field(min_length=1, description="At most 2 spoken sentences, about 35 words")
    stance: Literal["need", "object", "concede", "support"]
    to: AgentId | None = Field(description="The colleague you are answering")
    districts: Annotated[list[DistrictId], _cut(4)] = Field(description="Districts you talk about")
    requests: Annotated[list[Request], _cut(6)] = Field(description="Total units you want at each place")
    forecasts: Annotated[list[ForecastAsk], _cut(2)] = Field(description="At most 2 simulation questions")


class DispatchReply(BaseModel):
    summary: Annotated[str, _cut(400)] = Field(min_length=1)
    assignments: Annotated[list[Request], _cut(40)]


class EffectReply(Effect):
    note: Annotated[str, _cut(200)] = ""


class IncidentReply(BaseModel):
    understood: bool
    effects: Annotated[list[EffectReply], _cut(8)]
