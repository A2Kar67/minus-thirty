"use client";
import { memo, useLayoutEffect, useMemo } from "react";
import { AGENT, DISTRICTS } from "@/lib/labels";
import type { Target } from "@/lib/types";
import { placeLabels } from "./labels";
import { buildCity, type Building, LAKE, type P2, PLACE, PLANT_INDEX, RADIUS, RIVER, RIVER_WIDTH, ROAD } from "./layout";
import type { CityView } from "./types";

const BOUNDS = { x: -14.5, z: -10.8, w: 29.5, h: 21.6 };
const PLACES = Object.keys(PLACE) as Target[];
const line = (points: readonly P2[]) => `M${points.map(([x, z]) => `${x} ${z}`).join("L")}`;

const Footprints = memo(function Footprints({ items }: { items: Building[] }) {
  return (
    <>
      {items.map((b, i) => (
        <rect key={i} x={-b.w / 2} y={-b.d / 2} width={b.w} height={b.d} rx={b.shape === "box" ? 0 : b.w / 2}
          transform={`translate(${b.x} ${b.z}) rotate(${(-b.turn * 180) / Math.PI})`} />
      ))}
    </>
  );
});

/** The same city without WebGL: footprints, roads, river, labels. */
export default function FlatMap({ view }: { view: CityView }) {
  const { free } = view;
  const groups = useMemo(() => {
    const all = buildCity().filter((b) => b.shape === "box" || b.shape === "cylinder" || b.shape === "tower");
    return [...DISTRICTS, "plant" as const].map((_, i) => all.filter((b) => b.district === i));
  }, []);
  const scale = Math.max(0.1, Math.min(free.w / BOUNDS.w, free.h / BOUNDS.h));
  const ox = free.x + (free.w - BOUNDS.w * scale) / 2 - BOUNDS.x * scale;
  const oy = free.y + (free.h - BOUNDS.h * scale) / 2 - BOUNDS.z * scale;
  const dark = view.outageAt !== null;

  useLayoutEffect(() => {
    placeLabels(view.labels, PLACES.map((t) => ({
      t, x: ox + PLACE[t][0] * scale, y: oy + (PLACE[t][1] - RADIUS[t] * 0.35) * scale,
    })), free);
  });

  return (
    <svg className="h-full w-full" aria-hidden>
      <g transform={`translate(${ox} ${oy}) scale(${scale})`} fill="none">
        <path d={line(RIVER)} stroke="#12304a" strokeWidth={RIVER_WIDTH} strokeLinejoin="round" />
        <ellipse cx={LAKE[0]} cy={LAKE[1]} rx={3.8} ry={1.4} fill="#12304a" />
        {PLACES.map((t) => {
          const closed = t !== "plant" && view.closed.includes(t);
          return <path key={t} d={line(ROAD[t])} stroke={closed ? "#ff6a5c" : "#38506b"} strokeWidth={0.2} strokeDasharray={closed ? "0.4 0.3" : undefined} />;
        })}
        {groups.map((items, i) => {
          const t = DISTRICTS[i] ?? "plant";
          const heat = i === PLANT_INDEX ? (view.plantOn ? 1 : 0) : dark ? view.heat[i] ?? 0 : 1;
          return (
            <g key={t}>
              <circle cx={PLACE[t][0]} cy={PLACE[t][1]} r={RADIUS[t]} strokeWidth={0.08}
                fill={heat > 0 ? "#ffa63d" : "#9fd0ec"} fillOpacity={heat > 0 ? 0.06 + heat * 0.12 : 0.08}
                stroke={view.risk[i] ? "#ff6a5c" : heat > 0 ? "#b97a32" : "#4f7894"} />
              <g fill={heat > 0 ? "#ffb04a" : "#6f95ae"} fillOpacity={heat > 0 ? 0.35 + heat * 0.5 : 0.5}><Footprints items={items} /></g>
            </g>
          );
        })}
        {view.arguing.map((a, i) => (
          <circle key={i} cx={PLACE[a.district][0]} cy={PLACE[a.district][1]} r={RADIUS[a.district] * (1.08 + a.slot * 0.07)}
            stroke={AGENT[a.agent].color} strokeOpacity={a.strong ? 1 : 0.35} strokeWidth={a.strong ? 0.16 : 0.08} />
        ))}
      </g>
    </svg>
  );
}
