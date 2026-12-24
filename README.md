# Minus Thirty

It is -30 °C and the heating plant has just failed. Four AI agents with different duties argue over six heaters, three generators, four crews and ten buses. You place the same equipment yourself. A physics simulation scores both plans: can you beat the agents?

Minus Thirty is a tabletop exercise for people who plan for winter emergencies, and for students learning how those decisions are made. The city is fictional and its parameters are illustrative. It is not a tool for running a real emergency.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer and [Python](https://www.python.org/downloads/) 3.11 or newer.

```
npm start
```

Open http://localhost:3000. The first start installs dependencies and builds the site, so it takes longer.

### Turn on the AI agents

Without a key the app runs in **Demo mode**: rule-based agents, no AI, labelled on screen.

Copy `.env.example` to `.env`, fill in one option, and run `npm start` again.

- **[FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi)** (a local app that routes to free models): start it, copy its unified key into `LLM_API_KEY`, and check that `LLM_BASE_URL` matches the address the app shows.
- **Google Gemini:** create a key in [Google AI Studio](https://aistudio.google.com) and paste it into `GEMINI_API_KEY`.

An uninterrupted run is designed to take 10 AI calls, and an incident adds 6. A run stops at 25. Free providers have their own daily limits.

On 20 December 2026 we tried two Gemini models on the same story, a few runs each:

| Settings | Good for | What we saw |
|---|---|---|
| `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_THINKING=high` (default) | everyday use | About 2.5 minutes with one incident. Clear arguments, sometimes clumsy. |
| `GEMINI_MODEL=gemini-helium`, `GEMINI_THINKING=low` | recording a demo | Sharper arguments. The free tier allowed only 20 calls a day, about one run. |

## How it works

1. Each advocate (medical, heat and power, transport, residents) knows facts the others do not.
2. Before each turn, code tests single changes to the plan and tells the agent what each would cost. The agents state needs, object and trade. The dispatcher writes a plan from what was said.
3. Ordinary code, not AI, simulates 24 hours and rejects plans that break the rules.
4. You can type an incident in plain words. The agents must revise the plan.
5. While they argue, you make your own plan with the same equipment and rules. The agents never see it.
6. After you approve, the agents' plan is compared with yours, with two simple plans and with doing nothing, including where the agents do worse.

Design: [docs/SPEC.md](docs/SPEC.md). Rules and API: [docs/CONTRACTS.md](docs/CONTRACTS.md).

## Tests

```
npm test
```

## Built with

Next.js, React, TypeScript, Tailwind CSS, Three.js, FastAPI, Pydantic, SQLite, and either FreeLLMAPI or the Gemini API.

The idea, design and code were developed with help from Claude Code, an AI coding tool. The idea review in [docs/STRESS_TEST.md](docs/STRESS_TEST.md) was simulated by AI and is not feedback from real people.
