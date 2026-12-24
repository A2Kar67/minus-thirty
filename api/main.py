"""HTTP endpoints. See docs/CONTRACTS.md."""
import asyncio
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from . import llm
from .models import ApproveIn, Health, IncidentIn, PlayerPlanIn, RunView, StartRun
from .orchestrator import BadPlan, Conflict, Orchestrator
from .store import Store

PING_SECONDS = 15
POLL_SECONDS = 0.1
SSE_HEADERS = {"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", "Connection": "keep-alive"}
OK = {"ok": True}


async def event_stream(store: Store, run_id: str, after: int) -> AsyncIterator[str]:
    """Reads the log by sequence number, so a reader can neither miss an event nor see one twice."""
    quiet_since = time.monotonic()
    while True:
        for event in store.events(run_id, after):
            yield f"id: {event.seq}\ndata: {event.model_dump_json()}\n\n"
            after, quiet_since = event.seq, time.monotonic()
            if event.type == "result":
                return
        if time.monotonic() - quiet_since >= PING_SECONDS:
            quiet_since = time.monotonic()
            yield ": ping\n\n"
        await asyncio.sleep(POLL_SECONDS)


def _default_orchestrator() -> Orchestrator:
    path = os.environ.get("MINUS_THIRTY_DB") or str(Path(__file__).with_name("data.db"))
    return Orchestrator(Store(path), demo_delay=float(os.environ.get("DEMO_DELAY_SECONDS") or 1.5))


def create_app(orchestrator: Orchestrator | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.orch = orchestrator or _default_orchestrator()
        app.state.orch.recover()
        yield
        await app.state.orch.close()

    app = FastAPI(title="Minus Thirty", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"],
                       allow_methods=["GET", "POST"], allow_headers=["*"])

    def orch_for(run_id: str) -> Orchestrator:
        if app.state.orch.store.status(run_id) is None:
            raise HTTPException(404, "There is no run with this id.")
        return app.state.orch

    @app.exception_handler(Conflict)
    async def conflict(_: Request, error: Conflict) -> JSONResponse:
        return JSONResponse({"detail": str(error)}, 409)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, error: RequestValidationError) -> JSONResponse:
        first = error.errors()[0]
        return JSONResponse({"detail": f"Please check '{first['loc'][-1]}': {first['msg']}."}, 422)

    @app.get("/api/health")
    async def health() -> Health:
        ai = llm.api_key() is not None
        return Health(ok=True, mode="ai" if ai else "demo", model=llm.model() if ai else None)

    @app.post("/api/runs", status_code=201)
    async def start_run(body: StartRun) -> RunView:
        has_key = llm.api_key() is not None
        if body.mode == "ai" and not has_key:
            raise HTTPException(400, "AI mode needs a GEMINI_API_KEY on the server. Demo mode works without one.")
        orch: Orchestrator = app.state.orch
        try:
            run_id = orch.start(body.mode or ("ai" if has_key else "demo"))
        except Conflict as error:
            raise HTTPException(429, str(error))
        return orch.store.view(run_id)

    @app.get("/api/runs/{run_id}")
    async def get_run(run_id: str) -> RunView:
        return orch_for(run_id).store.view(run_id)

    @app.get("/api/runs/{run_id}/stream")
    async def stream(run_id: str, request: Request, after: int = 0) -> Response:
        store = orch_for(run_id).store
        last_id = request.headers.get("Last-Event-ID", "")
        if last_id.isascii() and last_id.isdigit():
            after = int(last_id)
        if store.status(run_id) == "approved" and not store.events(run_id, after):
            return Response(status_code=204)  # the only answer that stops EventSource from reconnecting
        return StreamingResponse(event_stream(store, run_id, after), media_type="text/event-stream", headers=SSE_HEADERS)

    @app.post("/api/runs/{run_id}/incidents", status_code=202)
    async def incident(run_id: str, body: IncidentIn) -> dict:
        orch = orch_for(run_id)
        text = body.text.strip()
        if len(text) < 3:
            raise HTTPException(422, "Describe the incident in at least 3 characters.")
        orch.add_incident(run_id, text)
        return OK

    @app.post("/api/runs/{run_id}/my-plan")
    async def my_plan(run_id: str, body: PlayerPlanIn) -> dict:
        try:
            orch_for(run_id).save_player_plan(run_id, body.assignments)
        except BadPlan as error:
            raise HTTPException(422, str(error))
        return OK

    @app.post("/api/runs/{run_id}/approve")
    async def approve(run_id: str, body: ApproveIn) -> dict:
        orch_for(run_id).approve(run_id, body.version)
        return OK

    @app.post("/api/runs/{run_id}/retry", status_code=202)
    async def retry(run_id: str) -> dict:
        orch_for(run_id).retry(run_id)
        return OK

    return app


app = create_app()
