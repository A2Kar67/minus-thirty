"use client";
import { memo } from "react";
import type { Pipes } from "@/lib/forecast";
import { AGENT, hours, placeName, stanceText, temp, unitText } from "@/lib/labels";
import type { Argument } from "@/lib/reducer";
import type { AgentId, Assignment, Target } from "@/lib/types";
import type { LabelRefs } from "./city/labels";
import { UnitIcon } from "./UnitIcon";

export interface LabelData {
  id: Target;
  temp: number | null;
  pipes: Pipes | null;
  closed: boolean;
  units: Assignment[];
  by: { agent: AgentId; stance: Argument["stance"] } | null;
  /** Seconds before the label appears, so it follows the blackout. */
  delay: number;
  note?: string;
}

function pipeText(p: Pipes, hour: number, t: number) {
  if (p.kind === "safe") return { text: "Pipes safe for 24 h", short: "pipes safe", danger: false };
  if (p.kind === "drained") return { text: "Pipes drained in time", short: "drained", danger: false };
  const left = Math.round((p.hour - hour) * 10) / 10;
  return left > 0
    ? { text: `Pipes at risk in ${hours(left)}`, short: `risk in ${hours(left)}`, danger: left <= 4 }
    : t < 5 ? { text: "Pipes at risk now", short: "at risk", danger: true }
    : { text: `Pipes were at risk from ${hours(Math.round(p.hour * 10) / 10)}`, short: "was at risk", danger: true };
}

function Label({ data, hour, refs }: { data: LabelData; hour: number; refs: LabelRefs }) {
  const t = data.temp;
  const pipe = data.pipes && pipeText(data.pipes, hour, t ?? 20);
  return (
    <li
      ref={(el) => {
        if (el) refs.set(data.id, el);
        return () => { refs.delete(data.id); };
      }}
      className="label"
    >
      <div className="label-in" style={{ animationDelay: `${data.delay}s` }}>
        {data.by && (
          <span className="label-by" style={{ background: AGENT[data.by.agent].color }}>
            {AGENT[data.by.agent].name} {stanceText(data.by.agent, data.by.stance)}
          </span>
        )}
        <span className="label-name">{placeName(data.id)}</span>
        {t !== null && <span className={`label-temp ${t < 5 ? "text-danger" : t < 12 ? "text-ice" : "text-sodium"}`}>{temp(t)}</span>}
        {pipe && (
          <span className={`label-pipe ${pipe.danger ? "text-danger" : "text-mist"} ${data.by ? "max-md:hidden" : ""}`}>
            <span className="max-md:hidden">{pipe.text}</span>
            <span className="md:hidden">{pipe.short}</span>
          </span>
        )}
        {data.note && <span className="label-pipe text-mist">{data.note}</span>}
        {data.closed && <span className="label-pipe font-semibold text-danger">Road closed</span>}
        {data.units.length > 0 && (
          <span className="label-units">
            {data.units.map((u, i) => (
              <span key={i}>
                <UnitIcon kind={u.kind} /><span aria-hidden>{u.count}</span><span className="sr-only">{unitText(u.kind, u.count)}</span>
              </span>
            ))}
          </span>
        )}
      </div>
    </li>
  );
}

export const Labels = memo(function Labels({ items, hour, refs }: { items: LabelData[]; hour: number; refs: LabelRefs }) {
  return (
    <ul aria-label="Districts" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {items.map((d) => <Label key={d.id} data={d} hour={hour} refs={refs} />)}
    </ul>
  );
});
