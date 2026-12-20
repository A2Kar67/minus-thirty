# Minus Thirty

It is -30 °C and the heating plant has just failed. Four AI agents with different duties argue over six heaters, three generators, four crews and ten buses. A physics simulation checks their plan. You decide whether to approve it.

Minus Thirty is a tabletop exercise for people who plan for winter emergencies, and for students learning how those decisions are made. The city is fictional and its parameters are illustrative. It is not a tool for running a real emergency.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer and [Python](https://www.python.org/downloads/) 3.11 or newer.

```
npm start
```

Open http://localhost:3000. The first start installs dependencies and builds the site, so it takes longer.

### Turn on the AI agents

Without a key the app runs in **Demo mode**: rule-based agents, no AI, labelled on screen.

1. Create a key in [Google AI Studio](https://aistudio.google.com).
2. Copy `.env.example` to `.env` and paste the key after `GEMINI_API_KEY=`.
3. Run `npm start` again.

An uninterrupted run is designed to take 10 AI calls, and an incident adds 6. A run stops at 25. Check your own daily limit in AI Studio.

## How it works

1. Each advocate (medical, heat and power, transport, residents) knows facts the others do not.
2. They state needs, object and trade. The dispatcher writes a plan from what was said.
3. Ordinary code, not AI, simulates 24 hours and rejects plans that break the rules.
4. You can type an incident in plain words. The agents must revise the plan.
5. After you approve, the plan is compared with two simple plans and with doing nothing, including where the agents do worse.

Design: [docs/SPEC.md](docs/SPEC.md). Rules and API: [docs/CONTRACTS.md](docs/CONTRACTS.md).

## Tests

```
npm test
```

## Built with

Next.js, React, TypeScript, Tailwind CSS, Three.js, FastAPI, Pydantic, SQLite and the Gemini API.

The idea, design and code were developed with help from Claude Code, an AI coding tool. The idea review in [docs/STRESS_TEST.md](docs/STRESS_TEST.md) was simulated by AI and is not feedback from real people.
