// Mirror of api/models.py; change both together.
export type DistrictId =
  | "riverside" | "hospital_hill" | "old_town" | "northgate"
  | "university" | "lakeside" | "foundry" | "greenfield";
export type Target = DistrictId | "plant";
export type UnitKind = "heater" | "generator" | "crew" | "bus";
export type AgentId = "medical" | "heat" | "transport" | "residents" | "dispatcher";
export type Mode = "ai" | "demo";
export type Status = "running" | "awaiting_approval" | "approved" | "error";

export interface District {
  id: DistrictId; name: string; population: number; building_type: string;
  tau_hours: number; start_temp_c: number; heater_gain_c: number;
  travel_hours: number; road_closed: boolean;
}
export type Fleet = Record<UnitKind, number>;
export interface CityState {
  outdoor_c: number; horizon_hours: number; step_minutes: number;
  districts: District[]; fleet: Fleet; hospital_battery_hours: number;
}
export interface Assignment { kind: UnitKind; count: number; target: Target; why: string }
export type Order = Omit<Assignment, "why">;
export interface Plan { version: number; summary: string; assignments: Assignment[] }
export interface Violation {
  code: "over_fleet" | "road_closed" | "hospital_power" | "bad_target";
  message: string; target: Target | null;
}
export interface Forecast {
  district: DistrictId; heaters: number;
  hours_to_pipe_risk: number | null; temp_at_end_c: number;
}
export interface Effect {
  kind: "road_closed" | "equipment_change" | "weather_change" | "urgent_need";
  district: DistrictId | null; unit: UnitKind | null; amount: number | null; note: string;
}
export interface Outcome {
  label: "agents" | "you" | "first_come" | "largest_first" | "no_action";
  title: string; plan: Plan; cold_person_hours: number; pipe_risk_districts: number;
  hospital_hours_without_power: number; temperatures: Record<DistrictId, number[]>;
  plant_restored_hour: number | null;
}

interface Base<T extends string, P> {
  seq: number; type: T; agent: AgentId | null; payload: P; created_at: string;
}
export type RunEvent =
  | Base<"run_started", { mode: Mode; model: string | null; state: CityState; no_action: Outcome }>
  | Base<"round_started", { round: number; reason: "opening" | "objections" | "incident" | "rejected" }>
  | Base<"agent_thinking", Record<string, never>>
  | Base<"forecast", Forecast>
  | Base<"agent_message", {
      text: string; stance: "need" | "object" | "concede" | "support";
      to: AgentId | null; districts: DistrictId[]; requests: Assignment[];
    }>
  | Base<"plan_proposed", { plan: Plan; preview: Outcome }>
  | Base<"plan_checked", { version: number; ok: boolean; violations: Violation[] }>
  | Base<"incident_received", { text: string }>
  | Base<"incident_applied", { summary: string; effects: Effect[]; state: CityState; no_action: Outcome }>
  | Base<"incident_rejected", { reason: string }>
  | Base<"budget", { calls_used: number; limit: number }>
  | Base<"awaiting_approval", { version: number }>
  | Base<"player_plan", { plan: Plan }>
  | Base<"approved", { version: number }>
  | Base<"result", { outcomes: Outcome[] }>
  | Base<"error", { message: string; retryable: boolean }>;

export interface RunView { id: string; mode: Mode; status: Status; events: RunEvent[] }
export interface Health { ok: boolean; mode: Mode; model: string | null }
