"""Incidents: the keyword reader used in Demo mode, and the sentence that describes what was applied."""
import re

from .agents.schemas import EffectReply, IncidentReply
from .models import CityState, Effect, UnitKind
from .sim import MIN_OUTDOOR_C, district
from .wording import units

NOT_UNDERSTOOD = ("I did not understand that as something this exercise can simulate. Try a closed road to a named "
                  "district, a number of heaters, generators, crews or buses lost or added, colder weather, "
                  "or an urgent need in a named district.")
NO_CHANGE = "That is already the case, so the plan stays as it is."

NUMBERS = {w: n for n, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve".split())} | {"a": 1, "an": 1, "another": 1, "both": 2}
NUMBER = r"(\d+|all|" + "|".join(NUMBERS) + r")"
UNIT_WORDS: dict[UnitKind, str] = {
    "heater": r"heaters?", "generator": r"generators?", "crew": r"(?:crews?|teams?)", "bus": r"bus(?:es)?"}

ROAD = re.compile(r"\b(roads?|bridges?|streets?|highways?|route|tunnel)\b")
CLOSED = re.compile(r"\b(closed|blocked|collapsed?|shut|impassable|flooded|buried|destroyed|broken|cut off)\b")
NOT_CLOSED = re.compile(r"\b(not|no longer|never|reopen\w*|open)\b|n't\b")
LOST = re.compile(r"\b(los[et]|lost|brok\w*|break\w*|fail\w*|crash\w*|stuck|stolen|missing|damaged|destroyed|"
                  r"unavailable|down|gone|sick|burn\w*|out of|(?:not|no longer|n't) (?:work|start)\w*)\b")
ADDED = re.compile(r"\b(arriv\w*|extra|more|additional|lends?|lent|found|donat\w*|deliver\w*|join\w*)\b")
COLDER = re.compile(r"\b(cold\w*|temperatures?|degrees?|frost|drops?|falls?)\b|°")
WARMER = re.compile(r"\b(warm\w*|rises?|thaw\w*)\b")
NEED = re.compile(r"\b(needs?|urgent\w*|emergency|trapped|help|evacuat\w*)\b")


def _districts(text: str, state: CityState) -> list:
    return [d.id for d in state.districts
            if d.name.lower() in text or (d.id == "hospital_hill" and "hospital" in text)]


def _equipment(text: str, state: CityState) -> list[EffectReply]:
    sign = -1 if LOST.search(text) else 1 if ADDED.search(text) else 0
    effects = []
    for kind, word in UNIT_WORDS.items():
        match = re.search(rf"\b{NUMBER}\s+(?:\w+\s+){{0,2}}?{word}\b", text)
        if sign and match:
            said = match.group(1)
            if said == "all":
                count = getattr(state.fleet, kind) if sign < 0 else 0
            else:
                count = int(said) if said.isdigit() else NUMBERS[said]
            if count:
                effects.append(EffectReply(kind="equipment_change", unit=kind, amount=sign * count))
    return effects


def _weather(text: str, state: CityState) -> list[EffectReply]:
    if not COLDER.search(text) or WARMER.search(text):
        return []
    absolute = re.search(r"(?:minus\s+|[-−–])(\d+)", text)
    relative = re.search(r"\b(\d+)\s*(?:degrees|°)", text)
    note = ""
    if absolute:
        change = -int(absolute.group(1)) - state.outdoor_c
    elif relative:
        change = -int(relative.group(1))
    elif "colder" in text:
        change, note = -5, "No number was given, so 5 °C colder is assumed."
    else:
        return []
    return [EffectReply(kind="weather_change", amount=change, note=note)] if change < 0 else []


def read_incident(text: str, state: CityState) -> IncidentReply:
    """Keyword reader. It only recognises the allowed effects and otherwise says it did not understand."""
    effects: list[EffectReply] = []
    for part in re.split(r"[;!?\n,]|\.(?:\s|$)| but ", text.lower()):
        places = _districts(part, state)
        if places and CLOSED.search(part) and (ROAD.search(part) or "cut off" in part):
            if not NOT_CLOSED.search(part):
                effects += [EffectReply(kind="road_closed", district=p) for p in places]
            continue
        equipment = _equipment(part, state)
        effects += equipment + _weather(part, state)
        if places and not equipment and NEED.search(part):
            effects += [EffectReply(kind="urgent_need", district=p, note=part.strip()[:200]) for p in places]
    return IncidentReply(understood=bool(effects), effects=effects)


def describe(effects: list[Effect], before: CityState, after: CityState) -> str:
    """Written by code from the effects, so user text never becomes an instruction."""
    sentences = []
    for e in effects:
        if e.kind == "road_closed":
            sentences.append(f"The road to {district(after, e.district).name} is closed.")
        elif e.kind == "equipment_change":
            sentences.append(f"The city now has {units(getattr(after.fleet, e.unit), e.unit)}, "
                             f"not {getattr(before.fleet, e.unit)}.")
        elif e.kind == "weather_change":
            limit = " That is the coldest this exercise allows." if after.outdoor_c == MIN_OUTDOOR_C else ""
            sentences.append(f"It is now {after.outdoor_c:g} °C outside. {e.note}".strip() + limit)
        else:
            sentences.append(f"Urgent need in {district(after, e.district).name}. "
                             "This changes priorities, not the simulated numbers.")
    return " ".join(sentences)
