import type { DistrictId, Target } from "@/lib/types";
import { DISTRICTS } from "@/lib/labels";

/** Map units. x grows east, z grows south (towards the viewer). Shared by the 3D scene and the flat map. */
export type P2 = readonly [x: number, z: number];

export const PLACE: Record<Target, P2> = {
  northgate: [-7.6, -6.6],
  foundry: [2.6, -7.2],
  plant: [10.4, -7],
  university: [-10.4, 0.3],
  old_town: [-2.4, -0.4],
  hospital_hill: [5.4, -0.9],
  greenfield: [-7.2, 6.9],
  lakeside: [1.2, 6.6],
  riverside: [11, 5.2],
};
export const RADIUS: Record<Target, number> = {
  northgate: 2.7, foundry: 2.6, plant: 2.6, university: 2.6, old_town: 2.5,
  hospital_hill: 2.3, greenfield: 2.9, lakeside: 2.6, riverside: 2.7,
};
export const HILL_HEIGHT = 0.9;
export const groundY = (t: Target) => (t === "hospital_hill" ? HILL_HEIGHT : 0);

/** Equipment starts here. */
export const DEPOT: P2 = [1.6, 2.2];
export const BRIDGE: P2 = [7.25, 3.45];

/** Roads from the depot, as control points of a smooth line. */
export const ROAD: Record<Target, readonly P2[]> = {
  old_town: [DEPOT, [0, 1.4], [-1.6, 1.2]],
  hospital_hill: [DEPOT, [3, 1.6], [4.6, 0.8]],
  lakeside: [DEPOT, [1.5, 3.4], [1.4, 4.4]],
  riverside: [DEPOT, [4.4, 3.3], BRIDGE, [9.2, 4]],
  foundry: [DEPOT, [1.7, -1.5], [2.1, -4.9]],
  plant: [DEPOT, [1.9, -2.2], [4.8, -4], [8.2, -5.6]],
  northgate: [DEPOT, [-0.2, 1.5], [-5.2, -1.2], [-6.6, -4.3]],
  university: [DEPOT, [-1.6, 2.4], [-5.4, 2.4], [-8.4, 1.2]],
  greenfield: [DEPOT, [-1.6, 3.4], [-4.4, 5]],
};

export const RIVER: readonly P2[] = [
  [17, -3.4], [12.5, -1.6], [8.9, 0.6], [7.25, 3.45], [6.6, 6.2], [5.4, 9], [5.2, 14],
];
export const RIVER_WIDTH = 1.5;
export const LAKE: P2 = [1.2, 10.4];

/** Blackout reaches a district after this many seconds. */
export const blackoutDelay = (d: DistrictId) =>
  Math.hypot(PLACE[d][0] - PLACE.plant[0], PLACE[d][1] - PLACE.plant[1]) * 0.14;
export const BLACKOUT_SECONDS = Math.max(...DISTRICTS.map(blackoutDelay)) + 0.8;

/** Index into the light and temperature uniforms: districts first, then the plant, then open country. */
export const PLANT_INDEX = DISTRICTS.length;
export const COUNTRY_INDEX = PLANT_INDEX + 1;

export type Shape = "box" | "gable" | "cylinder" | "cone" | "dome" | "tower";
export interface Building {
  shape: Shape; x: number; y: number; z: number; w: number; h: number; d: number; turn: number;
  district: number; seed: number;
  /** Window storeys; 0 means a blank wall. */
  storeys: number;
}

function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every district has its own silhouette, so it can be told apart without reading. */
export function buildCity(): Building[] {
  const out: Building[] = [];
  const r = random(30);
  const add = (
    d: DistrictId, shape: Shape, dx: number, dz: number, w: number, h: number, depth: number,
    opts: { turn?: number; y?: number; storeys?: number } = {},
  ) => out.push({
    shape, x: PLACE[d][0] + dx, z: PLACE[d][1] + dz, y: groundY(d) + (opts.y ?? 0), w, h, d: depth,
    turn: opts.turn ?? 0, district: DISTRICTS.indexOf(d), seed: r(), storeys: opts.storeys ?? Math.max(1, Math.round(h / 0.17)),
  });

  // Northgate: high towers in two staggered rows.
  for (let i = 0; i < 10; i++) {
    const row = i % 2;
    add("northgate", "box", -2.1 + Math.floor(i / 2) * 1.02 + row * 0.4, row ? 0.85 : -0.85, 0.52, 1.7 + r() * 1.25, 0.52);
  }
  add("northgate", "box", -0.2, 2, 1.8, 0.3, 0.4);

  // Foundry: long sheds with saw-tooth roofs and chimneys.
  for (let i = 0; i < 3; i++) {
    const z = -1.25 + i * 1.15;
    add("foundry", "box", -0.2, z, 3.2, 0.42, 0.85, { storeys: 1 });
    for (let k = 0; k < 5; k++) add("foundry", "gable", -1.48 + k * 0.64, z, 0.64, 0.3, 0.85, { y: 0.42, storeys: 0 });
  }
  add("foundry", "cylinder", 1.95, -1, 0.22, 2.3, 0.22, { storeys: 0 });
  add("foundry", "cylinder", 2.05, 0.1, 0.22, 1.8, 0.22, { storeys: 0 });
  add("foundry", "box", 1.95, 1.2, 0.7, 0.7, 0.7);

  // University: courtyards around a domed hall.
  for (const [cx, cz] of [[-1.35, -0.9], [-1.35, 1.15], [1.35, 1.15]] as const) {
    add("university", "box", cx, cz - 0.62, 1.5, 0.62, 0.3);
    add("university", "box", cx, cz + 0.62, 1.5, 0.62, 0.3);
    add("university", "box", cx - 0.6, cz, 0.3, 0.62, 0.94);
    add("university", "box", cx + 0.6, cz, 0.3, 0.62, 0.94);
  }
  add("university", "box", 1.2, -0.85, 1.5, 0.85, 1.2);
  add("university", "cylinder", 1.2, -0.85, 0.84, 0.28, 0.84, { y: 0.85 });
  add("university", "dome", 1.2, -0.85, 0.84, 0.42, 0.84, { y: 1.13, storeys: 0 });

  // Old Town: tight gabled lanes around a spire.
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996, q = 0.62 + Math.sqrt(i / 46) * 1.75;
    const w = 0.3 + r() * 0.14, h = 0.28 + r() * 0.24, dd = 0.36 + r() * 0.16, turn = -a + (r() - 0.5) * 0.3;
    add("old_town", "box", Math.cos(a) * q, Math.sin(a) * q, w, h, dd, { turn, storeys: 2 });
    add("old_town", "gable", Math.cos(a) * q, Math.sin(a) * q, w * 1.08, 0.22, dd * 1.05, { turn, y: h, storeys: 0 });
  }
  add("old_town", "box", 0, 0, 0.42, 1.35, 0.42, { storeys: 4 });
  add("old_town", "cone", 0, 0, 0.5, 1.15, 0.5, { y: 1.35, storeys: 0 });

  // Hospital Hill: one large cross-shaped block on a rise.
  add("hospital_hill", "box", 0, 0, 2.7, 0.95, 0.72);
  add("hospital_hill", "box", 0, 0, 0.72, 0.95, 2.4);
  add("hospital_hill", "box", 0, 0, 0.95, 1.65, 0.95);
  add("hospital_hill", "box", -1.35, 1.1, 0.75, 0.4, 0.6);
  add("hospital_hill", "box", 1.3, 1.1, 0.75, 0.4, 0.6);

  // Greenfield: scattered small houses on a loose grid.
  for (let i = 0; i < 6; i++) for (let k = 0; k < 5; k++) {
    const x = -2.4 + i * 0.95 + (r() - 0.5) * 0.25, z = -1.9 + k * 0.95 + (r() - 0.5) * 0.25;
    if (Math.hypot(x, z) > 2.75) continue;
    const turn = r() < 0.5 ? 0 : Math.PI / 2;
    add("greenfield", "box", x, z, 0.36, 0.2, 0.44, { turn, storeys: 1 });
    add("greenfield", "gable", x, z, 0.42, 0.2, 0.48, { turn, y: 0.2, storeys: 0 });
  }

  // Lakeside: terraces curved around the shore.
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 7; i++) {
    const a = Math.PI * (1.08 + (i / 6) * 0.84), q = 1.1 + ring * 0.72;
    add("lakeside", "box", Math.cos(a) * q, 1 + Math.sin(a) * q, 0.3, 0.38 + ring * 0.2, 0.34 + ring * 0.14, { turn: -a });
  }

  // Riverside: long five-storey slabs along the water.
  for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) {
    add("riverside", "box", -1.55 + i * 1.02, -1.1 + k * 2.1, 0.36, 0.82, 1.7, { turn: -0.22 });
  }

  const [px, pz] = PLACE.plant;
  const plant = (shape: Shape, dx: number, dz: number, w: number, h: number, d: number, storeys = 0) =>
    out.push({ shape, x: px + dx, y: 0, z: pz + dz, w, h, d, turn: 0, district: PLANT_INDEX, seed: r(), storeys });
  plant("tower", -1.1, -0.9, 2.1, 2.9, 2.1);
  plant("tower", 1.2, -1.1, 2.1, 2.9, 2.1);
  plant("box", 0, 1.1, 3.6, 1.15, 1.1, 5);
  plant("box", -1.1, 1.9, 1.2, 0.6, 0.6, 3);
  plant("cylinder", 2.3, 1.1, 0.3, 4.3, 0.3);

  // Pines outside the districts, roads and water.
  for (let k = 0; k < 520; k++) {
    const x = -19 + r() * 40, z = -17 + r() * 30;
    const taken = (Object.keys(PLACE) as Target[]).some((t) => Math.hypot(x - PLACE[t][0], z - PLACE[t][1]) < RADIUS[t] + 0.5);
    const nearRoad = Object.values(ROAD).some((road) => distance([x, z], road) < 0.6);
    if (taken || nearRoad || distance([x, z], RIVER) < 1.4 || Math.hypot(x - LAKE[0], (z - LAKE[1]) * 1.7) < 4.4) continue;
    const h = 0.45 + r() * 0.5;
    out.push({ shape: "cone", x, y: 0, z, w: h * 0.5, h, d: h * 0.5, turn: 0, district: COUNTRY_INDEX, seed: r(), storeys: 0 });
  }
  return out;
}

function distance([x, z]: P2, line: readonly P2[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
  }
  return best;
}
