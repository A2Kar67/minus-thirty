"use client";
import { memo, useEffect, useRef, useState } from "react";
import { AGENT, DISTRICT_NAME, hours, isAre, placeName, stanceText, temp, unitText } from "@/lib/labels";
import type { FeedItem } from "@/lib/reducer";
import type { AgentId } from "@/lib/types";

const ROUND: Record<Extract<FeedItem, { type: "round_started" }>["payload"]["reason"], string> = {
  opening: "Opening statements",
  objections: "Objections to the plan",
  incident: "Replanning after the incident",
  rejected: "The plan broke a rule and goes back",
};

const LIST = new Intl.ListFormat("en");

export function Who({ id }: { id: AgentId }) {
  return <strong className="font-semibold" style={{ color: AGENT[id].color }}>{AGENT[id].name}</strong>;
}

const Item = memo(function Item({ e }: { e: FeedItem }) {
  switch (e.type) {
    case "round_started":
      return <li className="feed-round"><h3>{ROUND[e.payload.reason]}</h3></li>;
    case "agent_message": {
      const { text, stance, to, districts, requests } = e.payload;
      return (
        <li className="feed-say">
          <p className="text-sm text-mist">
            {e.agent && <Who id={e.agent} />} {stanceText(e.agent, stance)}
            {to && <>, speaking to <Who id={to} /></>}
            {districts.length > 0 && <>, about <span className="text-frost">{LIST.format(districts.map((d) => DISTRICT_NAME[d]))}</span></>}
          </p>
          <p className="mt-0.5">{text}</p>
          {requests.length > 0 && (
            <p className="mt-1 text-sm text-mist">Asks for {requests.map((r) => `${unitText(r.kind, r.count)} (${placeName(r.target)})`).join(", ")}</p>
          )}
        </li>
      );
    }
    case "plan_proposed":
      return (
        <li className="feed-say">
          <p className="text-sm text-mist"><Who id="dispatcher" /> proposes plan {e.payload.plan.version}</p>
          <p className="mt-0.5">{e.payload.plan.summary}</p>
        </li>
      );
    case "forecast": {
      const f = e.payload;
      return (
        <li className="feed-sim">
          <h4>Simulation check</h4>
          <p>
            {DISTRICT_NAME[f.district]} with {f.heaters === 0 ? "no heaters" : unitText("heater", f.heaters)}: {temp(f.temp_at_end_c)} after 24 h,{" "}
            {f.hours_to_pipe_risk === null ? "pipes stay above 5 °C." : `pipes at risk in ${hours(f.hours_to_pipe_risk)}.`}
          </p>
          {e.agent && <p className="text-mist">{AGENT[e.agent].name} asked for this forecast. Plant repair is not counted.</p>}
        </li>
      );
    }
    case "plan_checked":
      return (
        <li className="feed-sim">
          <h4>Simulation check</h4>
          {e.payload.ok ? <p>Plan {e.payload.version} passes. No rule is broken.</p> : (
            <>
              <p className="text-danger">Plan {e.payload.version} fails.</p>
              <ul>{e.payload.violations.map((v, i) => <li key={i}>{v.message}</li>)}</ul>
            </>
          )}
        </li>
      );
    case "incident_received":
      return <li className="feed-incident"><p className="text-sm">You reported</p><p className="font-semibold">{e.payload.text}</p></li>;
    case "incident_applied":
      return <li className="feed-incident"><p className="text-sm">Applied to the city</p><p className="font-semibold">{e.payload.summary}</p></li>;
    case "incident_rejected":
      return <li className="feed-incident"><p className="text-sm">Nothing changed</p><p className="font-semibold">{e.payload.reason}</p></li>;
    case "approved":
      return <li className="feed-incident"><p className="font-semibold">You approved plan {e.payload.version}</p></li>;
    case "error":
      return <li className="feed-sim"><h4 className="!text-danger">The discussion stopped</h4><p>{e.payload.message}</p></li>;
  }
});

function spoken(e: FeedItem): string {
  switch (e.type) {
    case "agent_message": return `${e.agent ? AGENT[e.agent].name : "Agent"} ${stanceText(e.agent, e.payload.stance)}: ${e.payload.text}`;
    case "plan_proposed": return `Dispatcher proposes plan ${e.payload.plan.version}.`;
    case "plan_checked": return `Simulation check: plan ${e.payload.version} ${e.payload.ok ? "passes" : "fails"}.`;
    case "incident_applied": return `Incident applied: ${e.payload.summary}`;
    case "approved": return `Plan ${e.payload.version} approved.`;
    default: return "";
  }
}

/** Reads only the newest statement aloud, at most one every five seconds. */
export function Announcer({ feed, from }: { feed: FeedItem[]; from: number }) {
  const [text, setText] = useState("");
  const last = useRef(0);
  const newest = feed.findLast((e) => e.seq > from && spoken(e) !== "");
  useEffect(() => {
    if (!newest) return;
    const timer = window.setTimeout(() => {
      last.current = Date.now();
      setText(spoken(newest));
    }, Math.max(300, last.current + 5000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [newest]);
  return <p aria-live="polite" className="sr-only">{text}</p>;
}

export function Feed({ items, thinking }: { items: FeedItem[]; thinking: AgentId | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [items.length, thinking, follow]);
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} tabIndex={0} role="region" aria-label="Discussion" className="scroller h-full"
        onScroll={(e) => {
          const el = e.currentTarget;
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 60);
        }}>
        <ol>
          {items.map((e) => <Item key={e.seq} e={e} />)}
          {thinking && (
            <li className="feed-say text-sm text-mist">
              <Who id={thinking} /> {isAre(thinking)} thinking <span className="thinking" style={{ color: AGENT[thinking].color }} aria-hidden><i /><i /><i /></span>
            </li>
          )}
        </ol>
      </div>
      {!follow && <button type="button" className="btn-quiet absolute right-4 bottom-3 bg-night" onClick={() => setFollow(true)}>Go to latest</button>}
    </div>
  );
}
