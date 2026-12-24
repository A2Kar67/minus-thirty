"use client";
import { useState } from "react";
import { savePlan } from "@/lib/api";
import { blocked, broken, change, countOf, type Draft, effect, hospitalDark, KINDS, left, places, samePlan, toOrders } from "@/lib/draft";
import { pipes } from "@/lib/forecast";
import { hours, placeName, unitText, whole } from "@/lib/labels";
import type { RunState } from "@/lib/reducer";
import type { Target, UnitKind } from "@/lib/types";
import { UnitIcon } from "./UnitIcon";

const KIND_NAME: Record<UnitKind, string> = { heater: "Heaters", generator: "Generators", crew: "Crews", bus: "Buses" };

/** The person places the same equipment while the agents argue. No score is shown before the end. */
export function YourPlan({ state, runId, draft, onDraft, onLocked }: {
  state: RunState; runId: string; draft: Draft; onDraft: (d: Draft) => void; onLocked: () => void;
}) {
  const [kind, setKind] = useState<UnitKind>("heater");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ draft: Draft; text: string } | null>(null);
  const { city, noAction, player } = state;
  if (!city || !noAction) return null;

  const problems = broken(draft, city);
  const locked = player !== null && samePlan(player.assignments, draft);
  const idle = KINDS.reduce((n, k) => n + Math.max(0, left(draft, k, city)), 0);
  const spare = left(draft, kind, city);

  async function lock() {
    const dark = city && hospitalDark(draft, city);
    if (dark) { setError({ draft, text: dark }); return; }
    setBusy(true);
    setError(null);
    try {
      await savePlan(runId, toOrders(draft));
      if (!player) onLocked();
    } catch (e) {
      setError({ draft, text: e instanceof Error ? e.message : "Your plan was not saved." });
    } finally {
      setBusy(false);
    }
  }

  const about = (t: Target) => {
    const d = city.districts.find((x) => x.id === t);
    if (!d) return "Shut down";
    const p = pipes(noAction, d.id, city);
    return `${whole(d.population)} people, ${p.kind === "risk" ? `pipes at risk in ${hours(Math.round(p.hour * 10) / 10)}` : "pipes safe"}`;
  };

  return (
    <>
      <div className="scroller min-h-0 flex-1" tabIndex={0} role="region" aria-label="Your plan">
        <h2 className="pt-4 font-display text-[2.1rem] leading-[1.02] font-bold text-balance max-md:pt-2.5 max-md:text-[1.6rem]">Can you beat the agents?</h2>
        <p className="mt-1.5 leading-snug text-mist max-md:text-sm">You have the same equipment. They cannot see your plan, and your score stays hidden until the end.</p>
        <div className="kinds" role="group" aria-label="Equipment to place">
          {KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>
              <span className="flex items-center justify-center gap-1.5"><UnitIcon kind={k} /><b>{left(draft, k, city)}</b></span>
              {KIND_NAME[k]}<span className="sr-only"> left to place</span>
            </button>
          ))}
        </div>
        <ul className="mb-4">
          {places(kind).map((t) => {
            const n = countOf(draft, kind, t), shut = blocked(city, kind, t);
            const others = draft.filter((a) => a.target === t && a.kind !== kind);
            return (
              <li key={t} className="flex items-center gap-3 border-t border-line py-2">
                <div className="min-w-0 flex-1 leading-snug">
                  <h3 className="flex flex-wrap items-center gap-x-2.5 font-semibold">
                    {placeName(t)}
                    {others.map((a) => (
                      <span key={a.kind} className="inline-flex items-center gap-1 text-sm text-ice">
                        <UnitIcon kind={a.kind} /><span aria-hidden>{a.count}</span><span className="sr-only">{unitText(a.kind, a.count)}</span>
                      </span>
                    ))}
                  </h3>
                  <p className="text-sm text-mist">{about(t)}</p>
                  <p className={`text-sm ${shut ? "text-danger" : "text-mist"}`}>{effect(city, kind, t)}</p>
                </div>
                <div className="stepper" role="group" aria-label={`${KIND_NAME[kind]} for ${placeName(t)}`}>
                  <button type="button" aria-label={`Remove one from ${placeName(t)}`} disabled={n === 0} onClick={() => onDraft(change(draft, kind, t, -1))}>−</button>
                  <output aria-live="polite" data-some={n > 0 || undefined}>{n}</output>
                  <button type="button" aria-label={`Add one to ${placeName(t)}`} disabled={spare <= 0 || shut} onClick={() => onDraft(change(draft, kind, t, 1))}>+</button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="border-t border-line px-5 py-3 max-md:px-4 max-md:py-2">
        {problems.length > 0 && <ul role="alert" className="mb-2 text-sm text-danger">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {error?.draft === draft && <p role="alert" className="mb-2 text-sm text-danger">{error.text}</p>}
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm leading-snug text-mist" role="status">
            {locked && problems.length > 0 ? "An incident broke your locked plan. Fix it, or it counts as it is."
              : locked ? "Your plan is locked in. You can still change it."
              : player ? "You have changes that are not locked in."
              : idle > 0 ? `${idle} ${idle === 1 ? "unit" : "units"} still waiting for orders.` : "Everything has a place."}
          </p>
          <button type="button" className="btn-main" disabled={busy || locked || draft.length === 0} onClick={() => void lock()}>
            {busy ? "Locking" : locked ? "Locked in" : player ? "Lock in changes" : "Lock in my plan"}
          </button>
        </div>
      </div>
    </>
  );
}
