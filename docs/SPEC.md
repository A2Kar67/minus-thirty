# Minus Thirty: design

Status: approved by the user on 20 December 2026. Exact rules: `docs/CONTRACTS.md`.

## Why
In November 2022 boilers failed at the Ekibastuz power plant in Kazakhstan during severe frost and a state of emergency was declared
([Kazinform](https://www.inform.kz/en/state-of-emergency-declared-in-ekibastuz-as-several-boilers-go-out-of-service-at-local-tpp_a4006818),
[VOA](https://www.voanews.com/a/no-light-no-heat-in-minus-30-celsius-cold-sparks-anger-in-kazakhstan-/6871001.html)).
In such an event services must share too little equipment before pipes freeze. Minus Thirty lets city staff and students rehearse that argument.

**Track:** AI, Agentic Systems, Cybersecurity, and Dev Tools.
**Goals:** a real agent negotiation people can watch, question and interrupt; a checked plan; a result understood in seconds.
**Non-goals:** real cities, live control, accounts, Russian interface in this version.
**Failure even if it works:** looking like a scripted film, or claiming it can run a real emergency.

## Main scenario
1. The 3D city at night, warm windows, one button: **Shut down the plant**.
2. Districts go dark. Each shows its indoor temperature and the hours left before pipes are at risk.
3. Four advocates state needs, object and trade. Lines in the city show which district is being argued over.
4. The dispatcher drafts a plan. The simulation checks it. A broken rule sends it back with the reason.
5. The user may type an incident, for example "The bridge to Riverside is closed". Agents revise the plan.
6. The user approves. Heat returns where equipment goes; a 24-hour timeline can be dragged.
7. Result: this plan beside two simple plans, with every measure shown, better or worse.

**Added 24 December, You against the agents:** during steps 3 to 6 the person can place the same equipment in the "Your plan" tab. The agents never see it and the person's score stays hidden until the result, which gives one point per measure won; level points are decided by fewer person-hours in the cold.

## Agents
| Agent | Duty | Private facts |
|---|---|---|
| Medical | hospital, home patients | battery hours, patients who cannot move |
| Heat and power | pipes, plant repair | which networks freeze first, repair time |
| Transport | roads, buses, crews | travel times, closed roads |
| Residents | vulnerable households | elderly residents, shelters, calls received |
| Dispatcher | writes the plan | only what the others said |

Each advocate returns a short message, claims and requested equipment, validated by schema. It may ask for a simulation forecast.
The simulation checker is code, not an AI agent, and the UI says so.
Incident text is mapped to allowed effects: road closed, equipment lost or added, colder weather, urgent need. If nothing fits, the app says it did not understand.

**Call budget:** target 10–14 AI calls per run, hard stop at 25. Reported free quotas for some Gemini Flash models are as low as 20 calls a day, while Flash-Lite is reported higher; check the real limit in AI Studio before choosing the model.

## Simulation
Eight fictional districts, 24 hours, 30-minute steps. Outdoor temperature -30 °C.
`T_next = T_eq + (T - T_eq) * exp(-dt / tau)`, where `T_eq` is outdoor temperature plus the gain from working heat sources.
`tau` is illustrative and varies by building type. A [TU Delft lecture](https://ocw.tudelft.nl/?p=41341) gives roughly 10–200 hours for houses. Example: from 20 °C to 5 °C at -30 °C takes about 0.36 `tau`.
Equipment: 6 mobile heaters, 3 generators, 4 crews, 10 buses. One unit is in one place; travel takes time; heavy units cannot pass closed roads.
Measures: person-hours below 12 °C, districts with pipe risk below 5 °C, hospital hours without power.
Comparison plans: serve requests in order received; largest population first. Same starting state and incidents.

## Data and API
SQLite tables: `runs(id, created_at, mode, seed, status)` and `events(run_id, seq, type, agent, payload, created_at)`. State is rebuilt from events.
- `POST /api/runs` start; `GET /api/runs/{id}` full state after reload
- `GET /api/runs/{id}/stream` SSE, resumes from `Last-Event-ID`
- `POST /api/runs/{id}/incidents` text up to 300 characters
- `POST /api/runs/{id}/approve`; `GET /api/health` reports AI or Demo mode

## Interface
The city fills the screen. Right: the negotiation as readable short statements. Bottom: timeline and equipment.
Near-black blue ground, sodium-amber for heat, pale ice for cold, red only for danger. Temperature is always written, never shown by colour alone.
On phones the city sits on top and the discussion below. If WebGL is missing, a flat district map replaces the scene.

## Failure behaviour
No key: Demo mode with rule-based agents, label always visible. Quota or network error: the run pauses with a message and Retry; it never silently switches to Demo.

## Approaches considered
- **Agents negotiate, code checks (chosen):** clear roles and checkable numbers; more work.
- **One AI writes the plan:** cheaper, but no negotiation to watch.
- **Optimiser only:** strongest on pure numbers, but cannot read free-text incidents or explain competing duties.

## Build order
1. Contracts. 2. Simulation with tests, and 3D city, in parallel. 3. Agents and stream. 4. Incidents, comparison, approval. 5. Polish and QA.
Feature freeze 24 December; 25 December video; submit 26 December with a day's margin.
If time runs short, cut in this order: timeline dragging, phone 3D, second comparison plan. Never cut: real agents, free-text incident, checker.

## Proof
Tests cover heat maths, equipment rules, incident mapping, budget stop and reload. Then a full browser walk on desktop and phone with the real key.
