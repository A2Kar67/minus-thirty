import type { CSSProperties } from "react";
import { hours, OUTCOME_NAME, whole } from "@/lib/labels";
import type { Outcome } from "@/lib/types";

interface Measure { name: string; value: (o: Outcome) => number; show: (o: Outcome) => string; gap: (n: number) => string; less: "less" | "fewer" }

const MEASURES: Measure[] = [
  { name: "Person-hours below 12 °C", value: (o) => o.cold_person_hours, show: (o) => whole(o.cold_person_hours), gap: whole, less: "fewer" },
  { name: "Districts with pipe risk", value: (o) => o.pipe_risk_districts, show: (o) => String(o.pipe_risk_districts), gap: String, less: "fewer" },
  { name: "Hospital hours without power", value: (o) => o.hospital_hours_without_power, show: (o) => hours(o.hospital_hours_without_power), gap: hours, less: "less" },
  {
    name: "Hours until the plant is repaired", value: (o) => o.plant_restored_hour ?? Infinity,
    show: (o) => (o.plant_restored_hour === null ? "Not in 24 h" : hours(o.plant_restored_hour)),
    gap: (n) => (Number.isFinite(n) ? hours(Math.round(n * 10) / 10) : ""), less: "less",
  },
];
const ORDER: Outcome["label"][] = ["agents", "you", "first_come", "largest_first", "no_action"];

function compare(mine: Outcome, other: Outcome) {
  const better: string[] = [], worse: string[] = [], same: string[] = [];
  for (const m of MEASURES) {
    const a = m.value(mine), b = m.value(other);
    const text = m.name.charAt(0).toLowerCase() + m.name.slice(1);
    if (a === b) { same.push(text); continue; }
    const gap = m.gap(Math.abs(a - b));
    (a < b ? better : worse).push(gap ? `${text} (${gap} ${a < b ? m.less : "more"})` : text);
  }
  return { better, worse, same };
}

function headline(agents: Outcome, others: Outcome[]) {
  const all = others.filter((o) => o.label === "first_come" || o.label === "largest_first").map((o) => compare(agents, o));
  const wins = all.some((c) => c.better.length > 0), losses = all.some((c) => c.worse.length > 0);
  if (wins && losses) return "The agents' plan wins on some measures and loses on others.";
  if (wins) return "The agents' plan beats or matches both simple plans on every measure.";
  if (losses) return "The simple plans did better than the agents' plan.";
  return "The agents' plan does no better than the simple plans.";
}

/** One point per measure. Equal results score nothing. Level on points, fewer person-hours in the cold decides. */
function duel(you: Outcome, agents: Outcome) {
  const c = compare(you, agents);
  const mine = c.better.length, theirs = c.worse.length;
  const level = mine === theirs, cold = agents.cold_person_hours - you.cold_person_hours;
  const lead = level ? cold : mine - theirs;
  const title = lead > 0 ? "You beat the agents." : lead < 0 ? "The agents beat you." : "It is a draw.";
  const why = level && cold !== 0
    ? `Level on points, so people decide it: ${whole(Math.abs(cold))} fewer person-hours in the cold with ${cold > 0 ? "your" : "the agents'"} plan.`
    : "One point for each measure won. Equal results score nothing.";
  return { mine, theirs, lead, title, why };
}

export function ResultPanel({ outcomes, shown, onShow }: {
  outcomes: Outcome[]; shown: Outcome["label"]; onShow: (k: Outcome["label"]) => void;
}) {
  const list = ORDER.flatMap((k) => outcomes.find((o) => o.label === k) ?? []);
  const agents = list.find((o) => o.label === "agents");
  if (!agents) return <div className="scroller flex-1"><p className="py-4">The server sent no result for the agents&apos; plan.</p></div>;
  const others = list.filter((o) => o !== agents);
  const you = list.find((o) => o.label === "you");
  const match = you && duel(you, agents);
  return (
    <div className="scroller min-h-0 flex-1" tabIndex={0} role="region" aria-label="Result">
      {match ? (
        <>
          <h2 className="pt-4 font-display text-[2.6rem] leading-none font-extrabold text-balance max-md:text-[2rem]">{match.title}</h2>
          <p className="score" aria-label={`You ${match.mine}, agents ${match.theirs}`}>
            <span>You</span><b data-win={match.lead > 0 || undefined}>{match.mine}</b><i>:</i><b data-win={match.lead < 0 || undefined}>{match.theirs}</b><span>Agents</span>
          </p>
          <p className="text-mist">{match.why}</p>
          <h3 className="mt-4 text-lg leading-snug font-semibold">{headline(agents, others)}</h3>
        </>
      ) : <h2 className="pt-4 font-display text-[2.1rem] leading-[1.02] font-bold text-balance max-md:text-[1.75rem]">{headline(agents, others)}</h2>}
      <p className="mt-2 text-mist">All plans start from the same city and the same incidents. Lower is better in every row. Choose a plan to see it in the city.</p>
      <div className="relative mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Comparison table">
        <table className="result" style={{ "--plans": list.length } as CSSProperties}>
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Measure</span></th>
              {list.map((o) => (
                <th key={o.label} scope="col">
                  <button type="button" aria-pressed={shown === o.label} onClick={() => onShow(o.label)}>{OUTCOME_NAME[o.label]}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MEASURES.map((m) => (
              <tr key={m.name}>
                <th scope="row">{m.name}</th>
                {list.map((o) => (
                  <td key={o.label} data-shown={shown === o.label || undefined}>
                    {m.show(o)}
                    {o !== agents && <small>{m.value(o) === m.value(agents) ? "same" : m.value(o) < m.value(agents) ? "better" : "worse"}</small>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-sm text-mist">&ldquo;Better&rdquo; and &ldquo;worse&rdquo; compare that plan with the agents&apos; plan.</p>
      <ul className="mt-4 mb-6">
        {others.map((o) => {
          const c = compare(agents, o);
          return (
            <li key={o.label} className="border-t border-line py-3">
              <h3 className="font-semibold">Agents&apos; plan against {OUTCOME_NAME[o.label].toLowerCase()}</h3>
              <dl className="mt-1 grid grid-cols-[4rem_1fr] gap-x-3 gap-y-0.5 text-[0.95rem] leading-snug">
                {c.better.length > 0 && <><dt className="text-sodium">Better</dt><dd>{c.better.join("; ")}</dd></>}
                {c.worse.length > 0 && <><dt className="text-danger">Worse</dt><dd>{c.worse.join("; ")}</dd></>}
                {c.same.length > 0 && <><dt className="text-mist">Same</dt><dd className="text-mist">{c.same.join("; ")}</dd></>}
              </dl>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
