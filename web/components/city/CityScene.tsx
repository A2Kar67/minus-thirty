"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { AGENT, DISTRICTS } from "@/lib/labels";
import type { Target } from "@/lib/types";
import {
  blackoutDelay, buildCity, type Building, COUNTRY_INDEX, DEPOT, groundY, HILL_HEIGHT, LAKE, type P2, PLACE, PLANT_INDEX,
  RADIUS, RIVER, RIVER_WIDTH, ROAD, type Shape,
} from "./layout";
import { placeLabels } from "./labels";
import {
  beamFragment, buildingFragment, buildingVertex, groundFragment, groundVertex, ribbonVertex, roadFragment,
  smokeFragment, smokeVertex, snowFragment, snowVertex, waterFragment,
} from "./shaders";
import type { CityView } from "./types";

type ViewRef = { readonly current: CityView };
const TARGETS = Object.keys(PLACE) as Target[];

/** Shared uniforms: one write per frame updates buildings, ground, roads, snow and smoke. */
function createUniforms() {
  const places = [...DISTRICTS, "plant" as const].map((t) => new THREE.Vector3(PLACE[t][0], PLACE[t][1], RADIUS[t]));
  return {
    uLight: { value: new Array<number>(10).fill(1) },
    uCold: { value: new Array<number>(10).fill(0) },
    uRisk: { value: new Array<number>(10).fill(0) },
    uPlace: { value: [...places, new THREE.Vector3(0, 0, 0.001)] },
    uTime: { value: 0 },
    uPixel: { value: 1 },
    uPlant: { value: 1 },
    uFar: { value: 40 },
  };
}
type Uniforms = ReturnType<typeof createUniforms>;

function geometryFor(shape: Shape): THREE.BufferGeometry {
  switch (shape) {
    case "box": return new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    case "cylinder": return new THREE.CylinderGeometry(0.5, 0.5, 1, 14).translate(0, 0.5, 0);
    case "cone": return new THREE.ConeGeometry(0.5, 1, 7).translate(0, 0.5, 0);
    case "dome": return new THREE.SphereGeometry(0.5, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1);
    case "tower": {
      const points = Array.from({ length: 13 }, (_, i) => {
        const y = i / 12;
        return new THREE.Vector2(0.29 + 0.46 * (y - 0.68) ** 2, y);
      });
      return new THREE.LatheGeometry(points, 28);
    }
    case "gable": {
      const tri = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
      return new THREE.ExtrudeGeometry(tri, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
    }
  }
}

function Buildings({ uniforms }: { uniforms: Uniforms }) {
  const { meshes, dispose } = useMemo(() => {
    const groups = new Map<Shape, Building[]>();
    for (const b of buildCity()) groups.set(b.shape, [...(groups.get(b.shape) ?? []), b]);
    const material = new THREE.ShaderMaterial({ vertexShader: buildingVertex, fragmentShader: buildingFragment, uniforms, side: THREE.DoubleSide });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const list = [...groups].map(([shape, items]) => {
      const geometry = geometryFor(shape);
      const info = new Float32Array(items.length * 4), size = new Float32Array(items.length * 3);
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach((b, i) => {
        info.set([b.district, b.seed, b.storeys, 0], i * 4);
        size.set([b.w, b.h, b.d], i * 3);
        m.compose(new THREE.Vector3(b.x, b.y, b.z), q.setFromAxisAngle(up, b.turn), new THREE.Vector3(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
      });
      geometry.setAttribute("aInfo", new THREE.InstancedBufferAttribute(info, 4));
      geometry.setAttribute("aSize", new THREE.InstancedBufferAttribute(size, 3));
      mesh.frustumCulled = false;
      return mesh;
    });
    return { meshes: list, dispose: () => { list.forEach((x) => { x.geometry.dispose(); x.dispose(); }); material.dispose(); } };
  }, [uniforms]);
  useEffect(() => dispose, [dispose]);
  return <>{meshes.map((x) => <primitive key={x.uuid} object={x} />)}</>;
}

/** A flat strip along a smooth line; u runs with its length. */
function ribbon(points: readonly P2[], width: number, y: number) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
  const n = 48, length = curve.getLength();
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n);
    for (const s of [-1, 1]) {
      position.push(p.x - t.z * s * width * 0.5, y, p.z + t.x * s * width * 0.5);
      uv.push((i / n) * length, (s + 1) / 2);
    }
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

function Land({ uniforms, view }: { uniforms: Uniforms; view: ViewRef }) {
  const parts = useMemo(() => {
    const ground = new THREE.ShaderMaterial({ vertexShader: groundVertex, fragmentShader: groundFragment, uniforms });
    const water = new THREE.ShaderMaterial({ vertexShader: ribbonVertex, fragmentShader: waterFragment, uniforms, side: THREE.DoubleSide });
    const roads = TARGETS.map((t) => ({
      t,
      geometry: ribbon(ROAD[t], 0.3, 0.025),
      material: new THREE.ShaderMaterial({
        vertexShader: ribbonVertex, fragmentShader: roadFragment, side: THREE.DoubleSide,
        uniforms: { uClosed: { value: 0 }, uLit: { value: 1 }, uFar: uniforms.uFar },
      }),
    }));
    return { ground, water, roads, river: ribbon(RIVER, RIVER_WIDTH, 0.012) };
  }, [uniforms]);
  useFrame(() => {
    for (const r of parts.roads) {
      const i = r.t === "plant" ? PLANT_INDEX : DISTRICTS.indexOf(r.t);
      r.material.uniforms.uLit!.value = uniforms.uLight.value[i];
      r.material.uniforms.uClosed!.value = r.t !== "plant" && view.current.closed.includes(r.t) ? 1 : 0;
    }
  });
  const hill = PLACE.hospital_hill;
  return (
    <>
      <mesh material={parts.ground} rotation-x={-Math.PI / 2}><planeGeometry args={[500, 500]} /></mesh>
      <mesh material={parts.ground} position={[hill[0], HILL_HEIGHT / 2, hill[1]]}>
        <cylinderGeometry args={[RADIUS.hospital_hill * 0.86, RADIUS.hospital_hill * 1.4, HILL_HEIGHT, 40]} />
      </mesh>
      <mesh geometry={parts.river} material={parts.water} />
      <mesh material={parts.water} rotation-x={-Math.PI / 2} position={[LAKE[0], 0.01, LAKE[1]]} scale={[3.8, 2.1, 1]}>
        <circleGeometry args={[1, 48]} />
      </mesh>
      {parts.roads.map((r) => <mesh key={r.t} geometry={r.geometry} material={r.material} />)}
      <Bridge />
    </>
  );
}

function Bridge() {
  const beam = useMemo(() => new THREE.MeshBasicMaterial({ color: "#39506b" }), []);
  // Follows the Riverside road where it meets the river.
  return (
    <group position={[7.25, 0, 3.45]} rotation-y={-0.2}>
      {[-0.22, 0.22].map((z) => (
        <group key={z}>
          <mesh material={beam} position={[0, 0.1, z]}><boxGeometry args={[2.5, 0.05, 0.05]} /></mesh>
          <mesh material={beam} position={[0, 0.48, z]}><boxGeometry args={[1.3, 0.05, 0.05]} /></mesh>
          {[-0.95, 0.95].map((x) => (
            <mesh key={x} material={beam} position={[x, 0.29, z]} rotation-z={x < 0 ? 0.56 : -0.56}><boxGeometry args={[0.72, 0.05, 0.05]} /></mesh>
          ))}
          {[-0.65, 0, 0.65].map((x) => (
            <mesh key={x} material={beam} position={[x, 0.29, z]}><boxGeometry args={[0.04, 0.4, 0.04]} /></mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function Snow({ uniforms, count }: { uniforms: Uniforms; count: number }) {
  const geometry = useMemo(() => {
    const p = new Float32Array(count * 3), s = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      p.set([(Math.random() - 0.5) * 44, Math.random() * 14, (Math.random() - 0.5) * 40 + 4], i * 3);
      s[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
    return g;
  }, [count]);
  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={3}>
      <shaderMaterial vertexShader={snowVertex} fragmentShader={snowFragment} uniforms={uniforms} transparent depthWrite={false} />
    </points>
  );
}

function Smoke({ uniforms }: { uniforms: Uniforms }) {
  const geometry = useMemo(() => {
    const n = 72, p = new Float32Array(n * 3), s = new Float32Array(n * 2);
    const [px, pz] = PLACE.plant;
    for (let i = 0; i < n; i++) {
      p.set(i % 3 === 2 ? [px + 2.3, 4.3, pz + 1.1] : i % 3 ? [px - 1.1, 2.8, pz - 0.9] : [px + 1.2, 2.8, pz - 1.1], i * 3);
      s.set([Math.random(), Math.random()], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 2));
    return g;
  }, []);
  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={2}>
      <shaderMaterial vertexShader={smokeVertex} fragmentShader={smokeFragment} uniforms={uniforms} transparent depthWrite={false} />
    </points>
  );
}

/** A shaft of light in the agent's colour marks the district it is arguing about. */
function Beams({ view }: { view: ViewRef }) {
  const pool = useMemo(() => Array.from({ length: 14 }, () => {
    const material = new THREE.ShaderMaterial({
      vertexShader: ribbonVertex, fragmentShader: beamFragment, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color() }, uStrength: { value: 0 } },
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 6.5, 8, 1, true).translate(0, 3.25, 0), material);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    const group = new THREE.Group();
    group.add(shaft, ring);
    group.visible = false;
    group.renderOrder = 4;
    return { group, shaft, ring, material };
  }), []);
  useFrame((_, dt) => {
    const list = view.current.arguing;
    pool.forEach((b, i) => {
      const a = list[i];
      const strength = b.material.uniforms.uStrength!;
      const goal = a ? (a.strong ? 0.95 : 0.22) : 0;
      if (a) {
        const [x, z] = PLACE[a.district], r = RADIUS[a.district] * (1.08 + a.slot * 0.07);
        b.group.position.set(x, 0, z);
        b.shaft.position.set((a.slot - 0.5) * 0.4, groundY(a.district), 0);
        b.ring.position.y = 0.05;
        b.ring.scale.setScalar(r);
        (b.material.uniforms.uColor!.value as THREE.Color).set(AGENT[a.agent].color);
        b.ring.material.color.set(AGENT[a.agent].color);
      }
      strength.value = THREE.MathUtils.damp(strength.value as number, goal, view.current.reduced ? 60 : 5, dt);
      b.ring.material.opacity = strength.value as number;
      b.group.visible = (strength.value as number) > 0.01;
    });
  });
  return <>{pool.map((b) => <primitive key={b.group.uuid} object={b.group} />)}</>;
}

const VEHICLE_COLOR = { heater: "#ffb04a", generator: "#e9dc6b", crew: "#f1f4f7", bus: "#7fa8ff" } as const;

function Vehicles({ view }: { view: ViewRef }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const curves = useMemo(() => new Map(TARGETS.map((t) => [t, new THREE.CatmullRomCurve3(
    ROAD[t].map(([x, z]) => new THREE.Vector3(x, 0.1, z)), false, "centripetal")])), []);
  const tmp = useMemo(() => ({ o: new THREE.Object3D(), c: new THREE.Color(), p: new THREE.Vector3(), t: new THREE.Vector3() }), []);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const { vehicles, hour } = view.current;
    let n = 0;
    const perTarget = new Map<Target, number>();
    for (const v of vehicles) for (let i = 0; i < v.count && n < 64; i++) {
      const place = perTarget.get(v.target) ?? 0;
      perTarget.set(v.target, place + 1);
      const curve = curves.get(v.target)!;
      const goal = Math.max(0.05, Math.min(1, hour / Math.max(0.5, v.arrival)));
      const u = Math.max(0, Math.min(1, goal - place * 0.045));
      curve.getPointAt(u, tmp.p);
      curve.getTangentAt(u, tmp.t);
      const size = v.kind === "bus" ? 0.5 : v.kind === "crew" ? 0.26 : 0.34;
      const lane = place % 2 ? 0.11 : -0.11;
      tmp.o.position.set(tmp.p.x - tmp.t.z * lane, 0.12, tmp.p.z + tmp.t.x * lane);
      tmp.o.rotation.y = Math.atan2(-tmp.t.z, tmp.t.x);
      tmp.o.scale.set(size, 0.18, 0.16);
      tmp.o.updateMatrix();
      m.setMatrixAt(n, tmp.o.matrix);
      m.setColorAt(n, tmp.c.set(VEHICLE_COLOR[v.kind]));
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, 64]} frustumCulled={false}>
      <boxGeometry /><meshBasicMaterial />
    </instancedMesh>
  );
}

const FREE_FOV = THREE.MathUtils.degToRad(26);
const LABEL_LIFT: Partial<Record<Target, number>> = { northgate: 3.2, plant: 3.9, hospital_hill: 2.9, old_town: 2.6, foundry: 2.3 };

/** Fits the city into the uncovered part of the window and moves gently when the subject changes. */
function Rig({ view, uniforms }: { view: ViewRef; uniforms: Uniforms }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const now = useRef<{ x: number; z: number; pitch: number; yaw: number; dist: number; cx: number; cy: number; h: number } | null>(null);
  const v = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.25), c = view.current;
    // A reloaded run opens in its final state instead of replaying the blackout.
    const fast = c.reduced || (now.current === null && c.outageAt === -Infinity) ? 1000 : 0;
    const damp = (from: number, to: number, speed: number) => THREE.MathUtils.damp(from, to, fast || speed, dt);

    // State of every place.
    const seconds = c.outageAt === null ? -1 : (performance.now() - c.outageAt) / 1000;
    DISTRICTS.forEach((d, i) => {
      const dark = c.outageAt !== null && (c.reduced || seconds > blackoutDelay(d));
      const light = dark ? c.heat[i] ?? 0 : 1;
      uniforms.uLight.value[i] = damp(uniforms.uLight.value[i]!, light, 4);
      uniforms.uCold.value[i] = damp(uniforms.uCold.value[i]!, dark ? THREE.MathUtils.clamp(1 - ((c.temps[i] ?? 20) + 4) / 24, 0.12, 1) : 0, 4);
      uniforms.uRisk.value[i] = damp(uniforms.uRisk.value[i]!, dark && c.risk[i] ? 1 : 0, 4);
    });
    uniforms.uLight.value[PLANT_INDEX] = damp(uniforms.uLight.value[PLANT_INDEX]!, c.plantOn ? 1 : 0, 5);
    uniforms.uLight.value[COUNTRY_INDEX] = 0;
    uniforms.uPlant.value = damp(uniforms.uPlant.value, c.plantOn ? 1 : 0, 0.9);
    if (!c.reduced) uniforms.uTime.value += dt;
    uniforms.uPixel.value = state.viewport.dpr * (size.height / 900);

    // Camera.
    const { free } = c;
    const aspect = free.w / free.h;
    const t = Math.tan(FREE_FOV / 2);
    const narrow = aspect < 1.1;
    const focus = c.focus ? PLACE[c.focus] : null;
    const pitch = THREE.MathUtils.degToRad(c.intro ? (narrow ? 26 : 21) : narrow ? 52 : 40);
    const halfW = narrow ? 13.4 : 14.6;
    const fit = Math.max(halfW / (t * aspect) + 5, (narrow ? 8.4 : 9.6) * Math.sin(pitch) / t + 5);
    const goal = c.intro
      ? { x: narrow ? 3.5 : 0.6, z: narrow ? -3 : -0.5, pitch, yaw: narrow ? 0.12 : -0.2, dist: narrow ? 11 / (t * aspect) : Math.max(25, 14 / (t * aspect) + 5) }
      : { x: 0.4 + (focus ? focus[0] * 0.07 : 0), z: -0.3 + (focus ? focus[1] * 0.07 : 0), pitch, yaw: focus ? focus[0] * 0.006 : 0, dist: fit * (focus ? 0.97 : 1) };
    const k = now.current ??= { ...goal, cx: free.x + free.w / 2, cy: free.y + free.h / 2, h: free.h };
    k.x = damp(k.x, goal.x, 1.4); k.z = damp(k.z, goal.z, 1.4);
    k.pitch = damp(k.pitch, goal.pitch, 1.4); k.yaw = damp(k.yaw, goal.yaw, 1.4); k.dist = damp(k.dist, goal.dist, 1.4);
    k.cx = damp(k.cx, free.x + free.w / 2, 2.2); k.cy = damp(k.cy, free.y + free.h / 2, 2.2); k.h = damp(k.h, free.h, 2.2);

    camera.position.set(
      k.x + Math.sin(k.yaw) * Math.cos(k.pitch) * k.dist, Math.sin(k.pitch) * k.dist, k.z + Math.cos(k.yaw) * Math.cos(k.pitch) * k.dist);
    camera.lookAt(k.x, c.intro ? 1.6 : 0.4, k.z);
    camera.aspect = size.width / size.height;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(t * (size.height / k.h)));
    camera.setViewOffset(size.width, size.height, size.width / 2 - k.cx, size.height / 2 - k.cy, size.width, size.height);
    camera.updateMatrixWorld();
    uniforms.uFar.value = k.dist;

    placeLabels(c.labels, TARGETS.map((place) => {
      v.set(PLACE[place][0], LABEL_LIFT[place] ?? 1.2, PLACE[place][1]).project(camera);
      return { t: place, x: (v.x * 0.5 + 0.5) * size.width, y: (0.5 - v.y * 0.5) * size.height };
    }), free);
  }, -1);
  return null;
}

/** Draws only while the tab is visible, and more slowly on phones or with reduced motion. */
function Clock({ fps }: { fps: number }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let frame = 0, last = 0;
    const tick = (t: number) => {
      frame = requestAnimationFrame(tick);
      if (t - last < 1000 / fps - 2) return;
      last = t;
      invalidate();
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(tick);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("visibilitychange", sync); };
  }, [fps, invalidate]);
  return null;
}

export default function CityScene({ view, lowPower, onLost }: { view: CityView; lowPower: boolean; onLost: () => void }) {
  const ref = useRef(view);
  useEffect(() => { ref.current = view; }, [view]);
  const uniforms = useMemo(createUniforms, []);
  return (
    <Canvas
      flat frameloop="demand" dpr={[1, lowPower ? 1.5 : 1.75]} camera={{ near: 1, far: 160 }}
      gl={{ antialias: true, powerPreference: lowPower ? "low-power" : "default" }}
      onCreated={({ gl }) => {
        gl.setClearColor("#0f1a2a");
        // Removing the scene also drops its context; only a loss on a visible canvas is a failure.
        gl.domElement.addEventListener("webglcontextlost", () => { if (gl.domElement.isConnected) onLost(); });
      }}
      aria-hidden
    >
      <Clock fps={view.reduced ? 12 : lowPower ? 30 : 60} />
      <Rig view={ref} uniforms={uniforms} />
      <Land uniforms={uniforms} view={ref} />
      <Buildings uniforms={uniforms} />
      <Vehicles view={ref} />
      <Beams view={ref} />
      <Smoke uniforms={uniforms} />
      <Snow uniforms={uniforms} count={lowPower ? 450 : 1300} />
    </Canvas>
  );
}
