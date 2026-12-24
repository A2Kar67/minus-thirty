# Pitch

Before recording, replace every [bracket] with what you see in a real AI run. Never read a number that is not on the screen.

## One minute, spoken

> It is minus thirty. The only heating plant in the city has just failed.
>
> *(click "Shut down the plant"; the city goes dark)*
>
> There are six heaters, three generators, four repair crews and ten buses. Eight districts need them. Who goes first?
>
> In Minus Thirty, four AI agents argue about it. The medical agent knows who cannot be moved. The engineer knows which pipes freeze first. Each one holds facts the others do not have, so they have to talk.
>
> A fifth agent writes the plan. But we do not trust AI with numbers. Ordinary code simulates the next 24 hours and rejects any plan that breaks the rules.
>
> Now change the story. *(type "The bridge to Riverside is closed")* Nobody scripted this run. The agents read it and revise the plan.
>
> While they argue, I have the same equipment. Here is my plan, and the agents cannot see it. *(lock in your plan)*
>
> And a person decides. *(approve; heat returns)*
>
> So who planned better? *(show the score)* [Read the score on the screen.] The same code scored both of us, so nobody gets to argue with the result.
>
> Minus Thirty. Can you beat the agents?

## Demo video, up to 3 minutes

For the sharpest discussion set `GEMINI_MODEL=gemini-helium` and `GEMINI_THINKING=low` in `.env`. On the free tier that is about one run a day, so rehearse with the default model first. Film every attempt.

Use the real AI mode, with "AI agents" visible at the top. If you cut waiting time, write "sped up" on the screen. Record at 1440x900 or larger. The two speakers can take turns.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:15 | City at night, then click "Shut down the plant" | It is minus thirty and the only heating plant has failed. |
| 0:15–0:35 | Districts darken, temperatures fall | In November 2022 boilers failed at the power plant in Ekibastuz, Kazakhstan, and a state of emergency was declared. Our city is fictional, but the question is real: who gets help first? |
| 0:35–0:55 | "Your plan": place equipment, lock it in | We get the same equipment. Can we save more people than the AI? It cannot see our plan. |
| 0:55–1:15 | Discussion. Pause on one objection and one Simulation check | Four agents with different duties and private facts. Point out one real disagreement. |
| 1:15–1:30 | Plan tab | The dispatcher writes a plan. Code, not AI, checks it. |
| 1:30–1:55 | Type an incident of your own; the road closes; the plan changes | We can type anything. Show what changed between the two plans. |
| 1:55–2:10 | Approve; vehicles leave | Nothing moves until a person approves. |
| 2:10–2:35 | The score, then the table; switch between both plans on the map | Read the real score, even if you lose. Say why one plan won. |
| 2:35–2:50 | Architecture picture or CLAUDE.md diagram | Next.js and Three.js in front, FastAPI behind, live events between them. AI argues, code calculates. |
| 2:50–2:58 | City with the name | Minus Thirty. Built by [names]. |

Upload to YouTube or Vimeo with embedding turned on.

## If the judges ask

**Why not just an optimiser?** An optimiser needs one agreed score. Here the duties disagree, and incidents arrive as sentences. We still compare the result with simple non-AI plans.

**Can a person cheat by copying the agents?** Yes, you can open their plan before locking yours. Lock yours first for a fair match.

**Are the agents scripted?** Not in AI mode. Type your own incident to check. Demo mode is rule-based and says so on screen.

**What if the AI makes up a number?** Agents may say something wrong, but it cannot change the result: temperatures and checks come from the simulation.

**Is it accurate?** No. It uses a simple cooling formula and illustrative parameters. It is for practice, not for running an emergency.

**Who has tested it?** No emergency planner has yet. That is the next step.

**What did AI build?** Claude Code helped with the idea, design and code. [Say truthfully what each of you did.]
