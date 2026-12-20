# Stress test of the idea

One structured review in which an AI played different judge roles against the official GenHacks criteria
(Impact, Technical execution, Creativity, Presentation; 25% each).
These are simulated opinions, not feedback from real people, and no scores were collected.

| Simulated role | Main objection |
|---|---|
| Software engineer | An optimiser could allocate six heaters. Why language models? |
| AI engineer | Is the debate real or a scripted animation? What happens on bad output? |
| Emergency planner | I would not trust a chatbot with lives. Where do the numbers come from? |
| Product manager | Who opens this, and when? |
| Hardware / energy engineer | Is the heat model physical or decorative? |
| QA engineer | What if the key, network or quota fails during the demo? |
| Non-technical judge | I have three minutes. What am I looking at? |
| Returning hackathon judge | I have seen many agent dashboards. What is different? |
| Board: finance, legal, safety | Overclaiming is the largest risk. Keep a human in charge. |

## Three main weaknesses and the changes made
1. **"Agents are decoration."** The judge can type any incident in plain words, and the city must react to it. Each agent holds facts others do not see, so plans change when those facts come out. Results are compared with two simple non-AI plans, including runs where agents do worse.
2. **"The numbers are invented and the claim is too big."** It is a training exercise, not a control system. The city is labelled fictional, formulas and parameters are visible, and a person approves the plan.
3. **"It is confusing or breaks on stage."** One story, one primary action per step. A hard limit on AI calls, visible errors, and a labelled Demo mode without a key.

## Still open
- No emergency planner has reviewed this. Impact is an argument, not evidence.
- Whether agents beat the simple plans is unknown until the app runs.
