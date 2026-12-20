import type { Assignment, CityState, DistrictId, Outcome, Target } from "./types";

/** Reads the simulation's series at any hour. Nothing here predicts temperatures. */
export function tempAt(o: Outcome, d: DistrictId, hour: number, stepMinutes: number): number {
  const series = o.temperatures[d];
  const x = Math.max(0, Math.min(series.length - 1, (hour * 60) / stepMinutes));
  const i = Math.floor(x);
  const a = series[i] ?? 0;
  return a + ((series[i + 1] ?? a) - a) * (x - i);
}

const closed = (city: CityState, t: Target) => city.districts.find((d) => d.id === t)?.road_closed ?? false;

/** Hour a unit reaches its place, as the contract states it. Used only to draw vehicles and lights. */
export function arrivalHour(city: CityState, a: Pick<Assignment, "kind" | "target">): number {
  const d = city.districts.find((x) => x.id === a.target);
  if (!d) return 0.5;
  return d.travel_hours + (d.road_closed && (a.kind === "crew" || a.kind === "bus") ? 4 : 0);
}

export type Pipes = { kind: "safe" } | { kind: "drained" } | { kind: "risk"; hour: number };

/** Hour the series crosses 5 °C, read between two samples, unless a crew drained the pipes first. */
export function pipes(o: Outcome, d: DistrictId, city: CityState): Pipes {
  const series = o.temperatures[d];
  const i = series.findIndex((t) => t < 5);
  if (i < 0) return { kind: "safe" };
  const before = series[i - 1] ?? 5, after = series[i] ?? 5;
  const hour = ((i - (before > after ? (5 - after) / (before - after) : 0)) * city.step_minutes) / 60;
  const crew = o.plan.assignments.find((a) => a.kind === "crew" && a.target === d && a.count > 0);
  if (crew && arrivalHour(city, crew) + 4 <= hour) return { kind: "drained" };
  return { kind: "risk", hour };
}

/** 0 = no heat source working, 1 = full heat. Drives window light, not numbers. */
export function heatLevel(o: Outcome, d: DistrictId, hour: number, city: CityState): number {
  if (o.plant_restored_hour !== null && hour >= o.plant_restored_hour) return 1;
  const heaters = o.plan.assignments
    .filter((a) => a.kind === "heater" && a.target === d && !closed(city, d) && hour >= arrivalHour(city, a))
    .reduce((n, a) => n + a.count, 0);
  return heaters === 0 ? 0 : Math.min(0.9, 0.35 + heaters * 0.18);
}
