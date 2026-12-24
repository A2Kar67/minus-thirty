import { arrivalHour } from "./forecast";
import { DISTRICTS, hours, placeName, unitText } from "./labels";
import type { Assignment, CityState, Order, Target, UnitKind } from "./types";

export const KINDS: readonly UnitKind[] = ["heater", "generator", "crew", "bus"];
/** The person's own plan while it is being made. The server checks it when it is saved. */
export type Draft = Assignment[];

export const countOf = (draft: Draft, kind: UnitKind, target: Target) => draft.find((a) => a.kind === kind && a.target === target)?.count ?? 0;
export const left = (draft: Draft, kind: UnitKind, city: CityState) =>
  city.fleet[kind] - draft.reduce((n, a) => n + (a.kind === kind ? a.count : 0), 0);

export function change(draft: Draft, kind: UnitKind, target: Target, by: 1 | -1): Draft {
  const count = countOf(draft, kind, target) + by;
  const rest = draft.filter((a) => a.kind !== kind || a.target !== target);
  return count > 0 ? [...rest, { kind, target, count, why: "" }] : rest;
}

const roadClosed = (city: CityState, t: Target) => city.districts.some((d) => d.id === t && d.road_closed);
export const blocked = (city: CityState, kind: UnitKind, t: Target) => (kind === "heater" || kind === "generator") && roadClosed(city, t);
export const places = (kind: UnitKind): Target[] => (kind === "crew" ? ["plant", ...DISTRICTS] : [...DISTRICTS]);

const signature = (plan: Assignment[]) => plan.map((a) => `${a.kind}:${a.target}:${a.count}`).sort().join();
export const samePlan = (a: Assignment[], b: Assignment[]) => signature(a) === signature(b);
export const toOrders = (draft: Draft): Order[] => draft.map(({ kind, count, target }) => ({ kind, count, target }));

/** The one rule a person can forget. The server checks it too. */
export function hospitalDark(draft: Draft, city: CityState): string | null {
  const reach = arrivalHour(city, { kind: "generator", target: "hospital_hill" });
  const possible = city.fleet.generator > 0 && !roadClosed(city, "hospital_hill") && reach <= city.hospital_battery_hours;
  return possible && countOf(draft, "generator", "hospital_hill") === 0
    ? `The hospital battery lasts ${hours(city.hospital_battery_hours)}. Send at least one generator to Hospital Hill.` : null;
}

/** What an incident has broken in a plan that was fine before. */
export function broken(plan: Assignment[], city: CityState): string[] {
  const stuck = plan.filter((a) => blocked(city, a.kind, a.target))
    .map((a) => `The road to ${placeName(a.target)} is closed: ${unitText(a.kind, a.count)} cannot get there.`);
  const over = KINDS.filter((k) => left(plan, k, city) < 0).map((k) => `The city now has only ${unitText(k, city.fleet[k])}.`);
  return [...stuck, ...over];
}

/** The public rules of the simulation for one kind of unit in one place. */
export function effect(city: CityState, kind: UnitKind, t: Target): string {
  if (t === "plant") return "4 crews restore heat in 12 h, 3 in 16 h, 2 in 24 h";
  if (blocked(city, kind, t)) return "Road closed";
  const d = city.districts.find((x) => x.id === t);
  const there = `arrives in ${hours(arrivalHour(city, { kind, target: t }))}`;
  if (kind === "heater") return `+${d?.heater_gain_c} °C each, ${there}`;
  if (kind === "generator") return t === "hospital_hill" ? `Keeps the hospital powered, ${there}` : `Warm room for 1,200 people, ${there}`;
  if (kind === "crew") return `Pipes drained by hour ${arrivalHour(city, { kind, target: t }) + 4}`;
  return `Shelter for 300 people each, ${there}`;
}
