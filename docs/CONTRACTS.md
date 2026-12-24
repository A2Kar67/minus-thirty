# Contracts
Types: `api/models.py` and `web/lib/types.ts`. Event payloads: the `RunEvent` union in `types.ts`.

| Call | Result |
|---|---|
| `GET /api/health` | `Health` |
| `POST /api/runs` `StartRun` | 201 `RunView`; 400 if `mode: "ai"` without a key |
| `GET /api/runs/{id}` | `RunView`; 404 |
| `GET /api/runs/{id}/stream?after=<seq>` | SSE; `id:` is `seq`, unnamed events, `data:` is an `Event`. Honours `Last-Event-ID`. `: ping` every 15 s. Closes after `result`. |
| `POST /api/runs/{id}/incidents` `IncidentIn` | 202 `{"ok": true}`; 409 after approval; 422 bad text |
| `POST /api/runs/{id}/my-plan` `PlayerPlanIn` | 200 `{"ok": true}`; the person's own plan, replaceable until approval; 409 after approval; 422 with the broken rules |
| `POST /api/runs/{id}/approve` `ApproveIn` | 200 `{"ok": true}`; 409 if not awaiting, or version is stale |
| `POST /api/runs/{id}/retry` | 202; 409 if status is not `error`; resumes the failed step |

Errors are `{"detail": "plain sentence"}`.

## Simulation rules
- The plant is lost at hour 0. Indoor temperature decays to `T_eq` with the district's `tau`.
- A unit leaves at hour 0 and works after the district's `travel_hours`, until the horizon. It serves one place.
- Heater: `T_eq` rises by `heater_gain_c` each; `T_eq` never exceeds 21 °C.
- Crew at `plant`: repair takes `48 / crews` hours and then all districts have normal heat (`T_eq` 21 °C). No crew, no repair.
- Crew in a district: 4 hours after arrival pipes are drained, so the district no longer counts as pipe risk if it was still at or above 5 °C then. It stays cold.
- Generator in `hospital_hill`: ends the hospital outage after arrival. In another district: opens a warm room for 1,200 residents.
- Bus in a district: takes 300 residents to shelter after arrival.
- Cold person-hours count residents below 12 °C who are not in a warm room or sheltered (never below zero residents).
- Pipe risk: the district falls below 5 °C undrained at any time.
- Closed road: heaters and generators cannot reach the district; crews and buses take 4 hours longer.
- Violations: more units than the fleet; heavy units to a closed road; heater, generator or bus to `plant`; no generator reaching the hospital before its battery ends when that is possible.
- `preview` in `plan_proposed` and every outcome come from this simulation.

## Orchestration
1. `run_started`. Round 1 `opening`: each advocate, in order medical, heat, transport, residents.
2. Dispatcher plan, then `plan_checked`. Round 2 `objections`: each advocate reacts once. Dispatcher revises, then checked.
3. A failed check sends violations to the dispatcher (reason `rejected`), at most 2 times, then a retryable `error`.
4. `awaiting_approval`. An incident at any time before approval is applied after the current call, then one `incident` round and a revised plan.
5. `approved`, then `result` with outcomes agents, you (if the person saved a plan), first_come, largest_first, no_action.

`player_plan` can arrive at any time before approval and never changes the state of the run. It passes the same check as the agents' plan when it is saved. Agents never see it. If a later incident breaks it, it is simulated as it stands: units that cannot arrive or no longer exist do nothing.

A clean run takes 10 calls. An incident adds 6. Hard stop 25 per run. Calls run one at a time. An unreadable answer gets one more attempt. A provider hiccup (HTTP 5xx) gets two, after 2 and 8 seconds. Every attempt counts.
Forecasts are requested in a field of the advocate reply (max 2) and answered by `sim.py`; the next agent and later rounds see them. They cost no extra AI call.
Before each AI turn `briefing.py` tells the agent how its duty stands and which single changes the simulation tested, with their price. The dispatcher sees the best change for each duty. The agents choose; code does not write their messages or plans.
`agent_thinking` is emitted before a call and `budget` after it.
