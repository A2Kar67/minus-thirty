import type { AgentId, Assignment, DistrictId } from "@/lib/types";
import type { LabelRefs, Rect } from "./labels";

/** Everything the city shows. Both the 3D scene and the flat map draw from this. */
export interface CityView {
  /** Part of the window not covered by panels, in CSS pixels. */
  free: Rect;
  intro: boolean;
  /** performance.now() when the blackout wave began; null while the plant runs; -Infinity when it is long over. */
  outageAt: number | null;
  /** Per district, in DISTRICTS order. */
  heat: number[];
  temps: number[];
  risk: boolean[];
  plantOn: boolean;
  closed: DistrictId[];
  arguing: { agent: AgentId; district: DistrictId; strong: boolean; slot: number }[];
  focus: DistrictId | null;
  vehicles: { kind: Assignment["kind"]; count: number; target: Assignment["target"]; arrival: number }[];
  hour: number;
  reduced: boolean;
  labels: LabelRefs;
}
