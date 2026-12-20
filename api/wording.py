"""Small helpers for plain-English sentences."""


def units(count: int, kind: str) -> str:
    """"1 bus", "3 buses"."""
    plural = "" if count == 1 else "es" if kind == "bus" else "s"
    return f"{count} {kind}{plural}"


def listed(parts: list[str]) -> str:
    """"a", "a and b", "a, b and c"."""
    return " and ".join([", ".join(parts[:-1]), parts[-1]]) if len(parts) > 1 else "".join(parts)
