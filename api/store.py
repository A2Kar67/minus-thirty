"""SQLite storage. The event log is the truth; runs.status only says whether a worker, a person or Retry is next."""
import json
import sqlite3
from datetime import datetime, timezone
from uuid import uuid4

from .models import AgentId, Event, Mode, RunView, Status

SCHEMA = """
CREATE TABLE IF NOT EXISTS runs(
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, mode TEXT NOT NULL, seed INTEGER NOT NULL, status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events(
  run_id TEXT NOT NULL REFERENCES runs(id), seq INTEGER NOT NULL, type TEXT NOT NULL, agent TEXT,
  payload TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(run_id, seq));
"""

NewEvent = tuple[str, AgentId | None, dict]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Store:
    def __init__(self, path: str) -> None:
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.executescript(SCHEMA)

    def close(self) -> None:
        self.db.close()

    def create(self, mode: Mode, first: NewEvent) -> str:
        run_id = uuid4().hex
        with self.db:  # seed is 0: the simulation has no randomness
            self.db.execute("INSERT INTO runs VALUES(?,?,?,0,'running')", (run_id, _now(), mode))
            self._insert(run_id, [first])
        return run_id

    def append(self, run_id: str, *events: NewEvent, status: Status | None = None) -> None:
        """All events and the status change are saved together or not at all."""
        with self.db:
            self._insert(run_id, events)
            if status:
                self.db.execute("UPDATE runs SET status=? WHERE id=?", (status, run_id))

    def _insert(self, run_id: str, events) -> None:
        seq = self.db.execute("SELECT COALESCE(MAX(seq), 0) FROM events WHERE run_id=?", (run_id,)).fetchone()[0]
        self.db.executemany("INSERT INTO events VALUES(?,?,?,?,?,?)", [
            (run_id, seq + i, kind, agent, json.dumps(payload, ensure_ascii=False), _now())
            for i, (kind, agent, payload) in enumerate(events, start=1)])

    def _field(self, run_id: str, name: str) -> str | None:
        row = self.db.execute(f"SELECT {name} FROM runs WHERE id=?", (run_id,)).fetchone()
        return row[0] if row else None

    def status(self, run_id: str) -> Status | None:
        """None when the run does not exist."""
        return self._field(run_id, "status")

    def mode(self, run_id: str) -> Mode | None:
        return self._field(run_id, "mode")

    def events(self, run_id: str, after: int = 0) -> list[Event]:
        rows = self.db.execute("SELECT seq, type, agent, payload, created_at FROM events "
                               "WHERE run_id=? AND seq>? ORDER BY seq", (run_id, after))
        return [Event(seq=s, type=t, agent=a, payload=json.loads(p), created_at=c) for s, t, a, p, c in rows]

    def view(self, run_id: str) -> RunView:
        return RunView(id=run_id, mode=self.mode(run_id), status=self.status(run_id), events=self.events(run_id))

    def running(self) -> list[str]:
        return [row[0] for row in self.db.execute("SELECT id FROM runs WHERE status='running'")]
