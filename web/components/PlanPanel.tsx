import { hours, placeName, unitText, whole } from "@/lib/labels";
import type { RunState } from "@/lib/reducer";
import type { Assignment, Target } from "@/lib/types";
import { UnitIcon } from "./UnitIcon";

export function PlanPanel({ state }: { state: RunState }) {
  const { plan, preview, check, noAction } = state;
  if (!plan || !preview) {
    return <div className="scroller flex-1"><p className="py-4 text-mist">No plan yet. The dispatcher writes one after every service has spoken.</p></div>;
  }
  const groups = new Map<Target, Assignment[]>();
  for (const a of plan.assignments) groups.set(a.target, [...(groups.get(a.target) ?? []), a]);
  return (
    <div className="scroller min-h-0 flex-1" tabIndex={0} role="region" aria-label={`Plan ${plan.version}`}>
      <p className="pt-4 text-lg leading-snug">{plan.summary}</p>
      <div className="feed-sim">
        <h4>Simulation check</h4>
        {!check ? <p>Checking plan {plan.version}.</p> : check.ok ? <p>Plan {plan.version} passes. No rule is broken.</p> : (
          <>
            <p className="text-danger">Plan {plan.version} fails and goes back to the dispatcher.</p>
            <ul>{check.violations.map((v, i) => <li key={i}>{v.message}</li>)}</ul>
          </>
        )}
        <table className="forecast">
          <thead><tr><th scope="col">Forecast for 24 h</th><th scope="col">This plan</th><th scope="col">Nothing done</th></tr></thead>
          <tbody>
            <tr><th scope="row">Person-hours below 12 °C</th><td>{whole(preview.cold_person_hours)}</td><td>{noAction && whole(noAction.cold_person_hours)}</td></tr>
            <tr><th scope="row">Districts with pipe risk</th><td>{preview.pipe_risk_districts}</td><td>{noAction?.pipe_risk_districts}</td></tr>
            <tr><th scope="row">Hospital without power</th><td>{hours(preview.hospital_hours_without_power)}</td><td>{noAction && hours(noAction.hospital_hours_without_power)}</td></tr>
          </tbody>
        </table>
      </div>
      <h3 className="mt-5 text-sm text-mist">Who goes where</h3>
      <ul className="mb-6">
        {[...groups].map(([target, list]) => (
          <li key={target} className="border-t border-line py-3">
            <h4 className="font-display text-2xl leading-none font-bold">{placeName(target)}</h4>
            <ul className="mt-1.5 space-y-1.5">
              {list.map((a, i) => (
                <li key={i} className="grid grid-cols-[8.25rem_1fr] gap-x-3 leading-snug">
                  <span className="flex items-center gap-1.5 self-start font-semibold text-frost"><UnitIcon kind={a.kind} />{unitText(a.kind, a.count)}</span>
                  <span className="text-mist">{a.why}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
