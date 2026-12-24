import type { AgentId, DistrictId, Outcome, RunEvent, Target, UnitKind } from "./types";

export const DISTRICTS: readonly DistrictId[] = [
  "northgate", "university", "old_town", "hospital_hill",
  "foundry", "greenfield", "lakeside", "riverside",
];

export const DISTRICT_NAME: Record<DistrictId, string> = {
  riverside: "Riverside",
  hospital_hill: "Hospital Hill",
  old_town: "Old Town",
  northgate: "Northgate",
  university: "University",
  lakeside: "Lakeside",
  foundry: "Foundry",
  greenfield: "Greenfield",
};
export const placeName = (t: Target) => (t === "plant" ? "Heating plant" : DISTRICT_NAME[t]);

/** Agent colours avoid red (danger), amber (heat) and pale ice (cold). */
export const AGENT: Record<AgentId, { name: string; color: string }> = {
  medical: { name: "Medical", color: "#7fe0b0" },
  heat: { name: "Heat and power", color: "#e9dc6b" },
  transport: { name: "Transport", color: "#7fa8ff" },
  residents: { name: "Residents", color: "#f29ac4" },
  dispatcher: { name: "Dispatcher", color: "#f1f4f7" },
};

type Message = Extract<RunEvent, { type: "agent_message" }>["payload"];
const STANCE: Record<Message["stance"], [one: string, many: string]> = {
  need: ["needs help", "need help"],
  object: ["objects", "object"],
  concede: ["gives way", "give way"],
  support: ["agrees", "agree"],
};
export const stanceText = (agent: AgentId | null, stance: Message["stance"]) => STANCE[stance][agent === "residents" ? 1 : 0];

export const isAre = (agent: AgentId) => (agent === "residents" ? "are" : "is");

const UNIT: Record<UnitKind, [string, string]> = {
  heater: ["heater", "heaters"],
  generator: ["generator", "generators"],
  crew: ["crew", "crews"],
  bus: ["bus", "buses"],
};
export const unitText = (kind: UnitKind, n: number) => `${n} ${UNIT[kind][n === 1 ? 0 : 1]}`;

export const OUTCOME_NAME: Record<Outcome["label"], string> = {
  agents: "Agents' plan",
  you: "Your plan",
  first_come: "First come, first served",
  largest_first: "Largest district first",
  no_action: "Nothing done",
};

export const temp = (c: number) => `${(Math.round(c * 10) / 10 || 0).toFixed(1).replace("-", "−")} °C`;
export const hours = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
export const whole = (n: number) => Math.round(n).toLocaleString("en-US");
export const clock = (h: number) =>
  `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 >= 0.5 ? "30" : "00"}`;
