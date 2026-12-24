import type {
  AgentId, CityState, DistrictId, Mode, Outcome, Plan, RunEvent, Violation,
} from "./types";

type Of<T extends RunEvent["type"]> = Extract<RunEvent, { type: T }>;

export type FeedItem = Of<
  | "round_started" | "agent_message" | "forecast" | "plan_proposed" | "plan_checked"
  | "incident_received" | "incident_applied" | "incident_rejected" | "approved" | "error"
>;

export type Phase = "idle" | "running" | "awaiting" | "approved" | "result" | "error";

export interface Argument { seq: number; agent: AgentId; districts: DistrictId[]; stance: Of<"agent_message">["payload"]["stance"] }

export interface RunState {
  seen: ReadonlySet<number>;
  lastSeq: number;
  phase: Phase;
  mode: Mode | null;
  model: string | null;
  city: CityState | null;
  noAction: Outcome | null;
  round: Of<"round_started">["payload"] | null;
  thinking: AgentId | null;
  feed: FeedItem[];
  /** Statements of the current round that name a district, newest last. */
  arguing: Argument[];
  plan: Plan | null;
  preview: Outcome | null;
  check: { version: number; ok: boolean; violations: Violation[] } | null;
  awaitingVersion: number | null;
  approvedVersion: number | null;
  /** Incidents received but not yet applied or rejected. */
  pendingIncidents: number;
  budget: { calls_used: number; limit: number } | null;
  /** The person's own plan. The agents never see it. */
  player: Plan | null;
  outcomes: Outcome[] | null;
  error: { message: string; retryable: boolean } | null;
}

export const initialState: RunState = {
  seen: new Set(), lastSeq: 0, phase: "idle", mode: null, model: null, city: null, noAction: null,
  round: null, thinking: null, feed: [], arguing: [], plan: null, preview: null, check: null,
  awaitingVersion: null, approvedVersion: null, pendingIncidents: 0, budget: null, player: null, outcomes: null, error: null,
};

export type Action = { type: "events"; events: RunEvent[] } | { type: "reset" };

export function reducer(state: RunState, action: Action): RunState {
  if (action.type === "reset") return initialState;
  return action.events.reduce(apply, state);
}

/** One event in, one state out. The only place that reads the event log. */
export function apply(prev: RunState, e: RunEvent): RunState {
  if (prev.seen.has(e.seq)) return prev;
  const s: RunState = { ...prev, seen: new Set(prev.seen).add(e.seq), lastSeq: Math.max(prev.lastSeq, e.seq) };
  // Any later event means the run moved on from an error, except the person's own plan.
  if (prev.phase === "error" && e.type !== "error" && e.type !== "player_plan") {
    s.phase = "running";
    s.error = null;
  }
  const say = (item: FeedItem) => { s.feed = [...s.feed, item]; };

  switch (e.type) {
    case "run_started":
      return { ...s, phase: "running", mode: e.payload.mode, model: e.payload.model, city: e.payload.state, noAction: e.payload.no_action };
    case "round_started":
      say(e);
      return { ...s, phase: "running", round: e.payload, arguing: [], awaitingVersion: null };
    case "agent_thinking":
      return { ...s, phase: "running", thinking: e.agent };
    case "budget":
      return { ...s, budget: e.payload };
    case "forecast":
      say(e);
      return s;
    case "agent_message":
      say(e);
      s.thinking = null;
      if (e.agent && e.payload.districts.length > 0) {
        s.arguing = [...s.arguing, { seq: e.seq, agent: e.agent, districts: e.payload.districts, stance: e.payload.stance }];
      }
      return s;
    case "plan_proposed":
      say(e);
      return { ...s, thinking: null, plan: e.payload.plan, preview: e.payload.preview, check: null, awaitingVersion: null };
    case "plan_checked":
      say(e);
      return { ...s, check: e.payload };
    case "incident_received":
      say(e);
      return { ...s, pendingIncidents: s.pendingIncidents + 1 };
    case "incident_applied":
      say(e);
      return {
        ...s, city: e.payload.state, noAction: e.payload.no_action, awaitingVersion: null, phase: "running", thinking: null,
        pendingIncidents: Math.max(0, s.pendingIncidents - 1),
      };
    case "incident_rejected":
      say(e);
      return { ...s, thinking: null, pendingIncidents: Math.max(0, s.pendingIncidents - 1) };
    case "awaiting_approval":
      return { ...s, phase: "awaiting", thinking: null, awaitingVersion: e.payload.version };
    case "player_plan":
      return { ...s, player: e.payload.plan };
    case "approved":
      say(e);
      return { ...s, phase: "approved", thinking: null, awaitingVersion: null, approvedVersion: e.payload.version };
    case "result":
      return { ...s, phase: "result", thinking: null, outcomes: e.payload.outcomes };
    case "error":
      say(e);
      return { ...s, phase: "error", thinking: null, error: e.payload };
  }
}

/** The version a person may approve now, or null. */
export function approvable(s: RunState): number | null {
  const v = s.awaitingVersion;
  if (s.phase !== "awaiting" || s.pendingIncidents > 0 || v === null) return null;
  return s.plan?.version === v && s.check?.version === v && s.check.ok ? v : null;
}
