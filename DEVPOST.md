# Devpost draft

Not submitted. Replace every [bracket] first.

**Name:** Minus Thirty
**Tagline:** The heating plant failed at -30 °C. Can you save more people than four AI agents?
**Track:** AI, Agentic Systems, Cybersecurity, and Dev Tools
**Team:** [both members, added on Devpost]
**Video:** [YouTube or Vimeo link, embedding on]
**Code:** [public repository link]

## Inspiration
In November 2022 boilers failed at the power plant in Ekibastuz, Kazakhstan, during severe frost, and [a state of emergency was declared](https://www.inform.kz/en/state-of-emergency-declared-in-ekibastuz-as-several-boilers-go-out-of-service-at-local-tpp_a4006818). When heat fails, hospitals, engineers, drivers and residents all need the same few machines. We wanted a way to practise that argument before it is real.

## What it does
You shut down the heating plant of a fictional city at -30 °C. Four AI agents, each with its own duty and private facts, argue over heaters, generators, crews and buses. A dispatcher agent writes a plan. A simulation, which is ordinary code, checks it and sends it back if it breaks a rule.

While they argue, you place the same equipment yourself. The agents never see your plan. At the end the same simulation scores both, one point per measure.

You can type an incident in plain words, and the agents revise the plan. Nothing moves until you approve it. Then you see the agents' plan beside yours, two simple plans and doing nothing, including the measures where the agents do worse.

## How we built it
- **Web:** Next.js, React, TypeScript, Tailwind CSS. The 3D city is drawn with Three.js through React Three Fiber.
- **Server:** FastAPI, Pydantic and SQLite. Every step is a saved event streamed to the browser, so a reload continues the same run.
- **Agents:** structured answers are validated; an unreadable one gets one retry. A run stops at 25 calls.
- **Model:** Google Gemini, [gemini-helium or gemini-3.5-flash-lite: the one in the video]. Before each turn, code tests single changes to the plan and tells the agents what each would cost; the agents choose what to argue.
- **Simulation:** a simple building-cooling formula for eight districts over 24 hours, in half-hour steps.

## Challenges we ran into
[Write your own. True candidates: free AI limits forced a fixed call budget; agents must not invent numbers, so only the simulation supplies them.]

## Accomplishments that we're proud of
[Write your own.]

## What we learned
[Write your own.]

## What's next
Let an emergency planner try it and tell us what is wrong. Then let a class or a city service enter its own districts.

## Honest limits
The city and its parameters are illustrative. No emergency service has tested it. It must not be used to run a real emergency.

## Tools and AI disclosure
Next.js, React, TypeScript, Tailwind CSS, Three.js, React Three Fiber, Sofia Sans, FastAPI, Uvicorn, Pydantic, SQLite, HTTPX, Google Gen AI SDK, [FreeLLMAPI, only if you used it].
Claude Code, an AI coding tool, helped with the idea, design, code and drafts of this text. The team [describe your own part truthfully]. The project was started on 20 December 2026, during the hackathon.

## Before you submit
- [ ] Video shows real AI mode and is under 3 minutes
- [ ] Repository is public and contains no `.env`
- [ ] Both members are added, and both are students aged 13 or older
- [ ] Every bracket is gone
- [ ] Submitted before 26 December 17:00 Eastern (27 December 03:00 in Kazakhstan)
