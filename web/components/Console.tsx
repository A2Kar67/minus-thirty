"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { getHealth } from "@/lib/api";
import type { Draft } from "@/lib/draft";
import { arrivalHour, heatLevel, pipes, tempAt } from "@/lib/forecast";
import { hasWebGL, useExerciseClock, useMedia, useRect } from "@/lib/hooks";
import { AGENT, DISTRICTS, isAre, OUTCOME_NAME } from "@/lib/labels";
import type { Phase } from "@/lib/reducer";
import type { Assignment, DistrictId, Health, Mode, Outcome } from "@/lib/types";
import { useRun } from "@/lib/useRun";
import { City } from "./City";
import { BLACKOUT_SECONDS, blackoutDelay } from "./city/layout";
import type { LabelRefs } from "./city/labels";
import type { CityView } from "./city/types";
import { Decision } from "./Decision";
import { Announcer, Feed } from "./Feed";
import { HowItWorks } from "./HowItWorks";
import { type LabelData, Labels } from "./Labels";
import { PlanPanel } from "./PlanPanel";
import { ResultPanel } from "./ResultPanel";
import { type Source, Timeline } from "./Timeline";
import { YourPlan } from "./YourPlan";

type Tab = "you" | "discussion" | "plan" | "result";
const TAB_NAME: Record<Tab, string> = { you: "Your plan", discussion: "Discussion", plan: "Plan", result: "Result" };
const NO_UNITS: Assignment[] = [];
const modeText = (mode: Mode, model: string | null) => (mode === "ai" ? `AI agents · ${model ?? "model not named"}` : "Demo mode · rule-based, no AI");

function defaultTab(phase: Phase, competing: boolean): Tab {
  if (phase === "result") return "result";
  if (!competing && (phase === "running" || phase === "awaiting")) return "you"; // the agents' plan would spoil the game
  return phase === "awaiting" || phase === "approved" ? "plan" : "discussion";
}

export function Console() {
  const run = useRun();
  const { state, id, load, historySeq } = run;
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const small = useMedia("(max-width: 767px)");
  const coarse = useMedia("(pointer: coarse)");
  const intro = !state.city;

  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState(false);
  useEffect(() => {
    if (!intro || health) return;
    let timer: number | undefined, stopped = false;
    const ask = () => getHealth().then(
      (h) => { if (!stopped) { setHealth(h); setHealthError(false); } },
      () => { if (!stopped) { setHealthError(true); timer = window.setTimeout(ask, 4000); } },
    );
    void ask();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [intro, health]);

  const [how, setHow] = useState(false);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [flatChoice, setFlatChoice] = useState(false);
  useEffect(() => { setWebgl(hasWebGL()); }, []);
  const flat = webgl === false || flatChoice;

  // Outage and playback. Events that were already there on load are shown without animation.
  const clock = useExerciseClock();
  const { set: setHour, play } = clock;
  const [outageAt, setOutageAt] = useState<number | null>(null);
  const [chosen, setChosen] = useState<Outcome["label"] | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const started = id !== null && state.city !== null;
  const liveStart = started && historySeq === 0;
  useEffect(() => {
    setChosen(null);
    setSweeping(false);
    setHour(0);
    if (!started) { setOutageAt(null); return; }
    if (!liveStart || reduced) { setOutageAt(-Infinity); return; }
    setOutageAt(performance.now());
    const timer = window.setTimeout(() => { setSweeping(true); play(8, 0, 0); }, (BLACKOUT_SECONDS + 0.6) * 1000);
    return () => window.clearTimeout(timer);
    // Reduced motion is read once per run on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, started, liveStart]);

  const approvedSeq = state.feed.findLast((e) => e.type === "approved")?.seq ?? null;
  useEffect(() => {
    if (approvedSeq === null) return;
    setChosen(null);
    setSweeping(false);
    if (approvedSeq <= historySeq || reduced) setHour(24);
    else play(14, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approvedSeq]);

  // The person's own plan in the making. A reload brings back the last one that was locked in.
  const [draft, setDraft] = useState<Draft>([]);
  const lockedPlan = state.player;
  useEffect(() => { setDraft([]); }, [id]);
  useEffect(() => { if (lockedPlan) setDraft(lockedPlan.assignments); }, [lockedPlan]);

  // A chosen tab holds until the run enters another phase.
  const [tabChoice, setTabChoice] = useState<{ tab: Tab; phase: Phase } | null>(null);
  const tab = tabChoice?.phase === state.phase ? tabChoice.tab : defaultTab(state.phase, lockedPlan !== null);
  const placing = tab === "you";

  // What the timeline and the city show.
  const sources = useMemo<Source[]>(() => {
    if (state.outcomes) return state.outcomes.map((o) => ({ key: o.label, name: OUTCOME_NAME[o.label], outcome: o }));
    const list: Source[] = [];
    if (state.preview && state.plan) list.push({ key: "agents", name: `Plan ${state.plan.version}`, outcome: state.preview });
    if (state.noAction) list.push({ key: "no_action", name: OUTCOME_NAME.no_action, outcome: state.noAction });
    return list;
  }, [state.outcomes, state.preview, state.plan, state.noAction]);
  const wanted = placing || (sweeping && clock.playing) ? "no_action" : chosen;
  const source = sources.find((s) => s.key === wanted) ?? sources[0] ?? null;
  const approved = approvedSeq !== null;
  const hour = clock.hour;

  const stage = useRef<HTMLDivElement>(null);
  const free = useRect(stage, `${intro}`);
  const labelRefs = useRef<LabelRefs>(new Map());

  const closed = useMemo<DistrictId[]>(() => state.city?.districts.filter((d) => d.road_closed).map((d) => d.id) ?? [], [state.city]);
  const arguing = useMemo(() => {
    if (state.phase !== "running" && state.phase !== "error") return [];
    const slots = new Map<DistrictId, number>();
    const last = state.arguing.at(-1);
    return state.arguing.toReversed().flatMap((a) => a.districts.map((district) => {
      const slot = slots.get(district) ?? 0;
      slots.set(district, slot + 1);
      return { agent: a.agent, district, strong: a === last, slot };
    }));
  }, [state.arguing, state.phase]);
  const focus = arguing.find((a) => a.strong)?.district ?? null;

  const city = state.city;
  const units = placing ? draft : source?.outcome.plan.assignments ?? NO_UNITS;
  const vehicles = useMemo(() => (city ? units.map((a) => ({
    kind: a.kind, count: a.count, target: a.target, arrival: arrivalHour(city, a),
  })) : []), [city, units]);

  const view = useMemo<CityView | null>(() => {
    if (!free) return null;
    const o = source?.outcome;
    const temps = DISTRICTS.map((d) => (o && city ? tempAt(o, d, hour, city.step_minutes) : 20));
    const restored = o?.plant_restored_hour ?? null;
    return {
      free, intro, outageAt, temps, closed, arguing, focus, vehicles, hour, reduced,
      heat: DISTRICTS.map((d) => (o && city ? heatLevel(o, d, hour, city) : 0)),
      risk: DISTRICTS.map((d) => {
        if (!o || !city) return false;
        const p = pipes(o, d, city);
        return p.kind === "risk" && p.hour <= hour;
      }),
      plantOn: !started || (restored !== null && hour >= restored),
      labels: labelRefs.current,
    };
  }, [free, intro, outageAt, source, city, hour, closed, arguing, focus, vehicles, reduced, started]);

  const labels = useMemo<LabelData[]>(() => {
    const o = source?.outcome;
    if (!city || !o) return [];
    const speaker = state.phase === "running" ? state.arguing.at(-1) : undefined;
    const live = liveStart && !reduced;
    const restored = o.plant_restored_hour;
    return [
      ...DISTRICTS.map((d): LabelData => ({
        id: d, temp: tempAt(o, d, hour, city.step_minutes), pipes: pipes(o, d, city), closed: closed.includes(d),
        units: small ? NO_UNITS : units.filter((a) => a.target === d),
        by: speaker?.districts.includes(d) ? { agent: speaker.agent, stance: speaker.stance } : null,
        delay: live ? blackoutDelay(d) : 0,
      })),
      {
        id: "plant", temp: null, pipes: null, closed: false, by: null, delay: 0,
        units: small ? NO_UNITS : units.filter((a) => a.target === "plant"),
        note: restored === null ? "Shut down" : hour >= restored ? "Running again" : small ? "Shut down" : `Back in ${Math.round((restored - hour) * 10) / 10} h`,
      },
    ];
  }, [source, city, hour, closed, state.arguing, state.phase, liveStart, reduced, small, units]);

  const tabs: Tab[] = state.outcomes ? ["result", "plan", "discussion"] : approved ? ["discussion", "plan"] : ["you", "discussion", "plan"];

  // The pressed button disappears when the run starts or a plan is approved, so move focus on.
  const liveApproval = approvedSeq !== null && approvedSeq > historySeq;
  useEffect(() => {
    const at = document.activeElement;
    if ((liveStart || liveApproval) && (at === document.body || (at?.getAttribute("role") === "tab" && at.id !== `tab-${tab}`))) {
      document.getElementById(`tab-${tab}`)?.focus();
    }
  }, [liveStart, liveApproval, tab]);

  const caption = !source ? "" : placing ? "Forecast if nobody acts. Your units are on the map; their effect stays hidden." : approved
    ? (state.outcomes ? `Simulated day: ${source.name.toLowerCase()}` : "Simulated day with the approved plan")
    : source.key === "no_action" ? "Forecast if nobody acts. Drag to look ahead."
    : `Forecast with ${source.name.toLowerCase()}. Nothing has moved yet.`;

  return (
    <main className={intro ? "console is-intro" : "console"} data-wide={state.phase === "result" || undefined} data-placing={(!intro && placing) || undefined}>
      {view && webgl !== null && <City view={view} flat={flat} lowPower={small || coarse} onFail={() => setWebgl(false)} />}
      {!intro && <Labels items={labels} hour={hour} refs={labelRefs.current} />}
      <div ref={stage} className="stage" />

      {intro ? (
        <div className="intro">
          <h1>Minus Thirty</h1>
          {load === "missing" || load === "unreachable" ? (
            <div role="alert" className="max-w-[34rem]">
              <p className="text-xl leading-snug">{load === "missing" ? "This run no longer exists on the server." : run.loadError}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                {load === "unreachable" && <button type="button" className="btn-main" onClick={run.reload}>Try again</button>}
                <button type="button" className={load === "missing" ? "btn-main" : "btn-quiet"} onClick={run.leave}>Start from the beginning</button>
              </div>
            </div>
          ) : (
            <>
              <p className="max-w-[33rem] text-xl leading-snug text-pretty max-md:text-lg">
                Rehearse the night a city&apos;s only heating plant fails at −30 °C: AI agents argue over too little equipment. You get the same equipment. Can you save more people than they do?
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
                <button type="button" className="btn-main btn-big" disabled={load === "checking" || load === "starting"} onClick={() => void run.start()}>
                  {load === "starting" ? "Shutting down" : "Shut down the plant"}
                </button>
                <p className="font-semibold" role="status">
                  {health ? modeText(health.mode, health.model) : healthError ? <span className="text-danger">The exercise server is not answering. Trying again.</span> : "Connecting"}
                </p>
              </div>
              {run.loadError && <p role="alert" className="mt-3 max-w-[33rem] text-danger">{run.loadError}</p>}
              <p className="mt-6 text-mist">The city is fictional and its numbers are illustrative. <button type="button" className="link" onClick={() => setHow(true)}>How it works</button></p>
            </>
          )}
        </div>
      ) : (
        <>
          <header className="topbar">
            <h1 className="font-display text-[1.7rem] leading-none font-extrabold max-md:text-2xl">Minus Thirty</h1>
            {state.mode && <p className="mode">{modeText(state.mode, state.model)}</p>}
            <p className="ml-auto text-sm text-mist tabular-nums">{state.budget && <>Calls used <span className="text-frost">{state.budget.calls_used} / {state.budget.limit}</span></>}</p>
            <button type="button" className="link text-sm" onClick={() => setHow(true)}>How it works</button>
          </header>

          {run.connection === "reconnecting" && <p role="status" className="lost">Connection lost. Reconnecting; nothing will be missed.</p>}

          {source && (
            <Timeline sources={placing ? [source] : sources} source={source} hour={hour} playing={clock.playing} caption={caption} short={approved ? "" : sources.length > 1 ? "Forecast" : "Forecast if nobody acts"}
              onSource={(k) => { setSweeping(false); setChosen(k); }}
              onHour={(h) => { setSweeping(false); setHour(h); }}
              onPlay={() => {
                setSweeping(false);
                if (clock.playing) clock.stop();
                else play(12, hour >= 24 ? 0 : hour);
              }} />
          )}

          <section className="rail" aria-label="Run">
            <div role="tablist" aria-label="Side panel" className="tabs" onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              const next = tabs[(tabs.indexOf(tab) + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]!;
              setTabChoice({ tab: next, phase: state.phase });
              document.getElementById(`tab-${next}`)?.focus();
            }}>
              {tabs.map((t) => (
                <button key={t} id={`tab-${t}`} role="tab" type="button" aria-selected={t === tab} aria-controls="panel" tabIndex={t === tab ? 0 : -1}
                  onClick={() => setTabChoice({ tab: t, phase: state.phase })}>
                  {TAB_NAME[t]}{t === "plan" && state.plan ? ` ${state.plan.version}` : ""}
                </button>
              ))}
              {state.thinking && tab !== "discussion" && <span className="ml-auto min-w-0 self-center truncate text-sm text-mist max-md:hidden">{AGENT[state.thinking].name} {isAre(state.thinking)} thinking</span>}
            </div>
            <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
              {placing && id && <YourPlan state={state} runId={id} draft={draft} onDraft={setDraft} onLocked={() => setTabChoice(state.phase === "awaiting" ? null : { tab: "discussion", phase: state.phase })} />}
              {tab === "discussion" && <Feed items={state.feed} thinking={state.thinking} />}
              {tab === "plan" && <PlanPanel state={state} />}
              {tab === "result" && state.outcomes && source && <ResultPanel outcomes={state.outcomes} shown={source.key} onShow={setChosen} />}
            </div>
            {id && <Decision state={state} placing={placing} runId={id} onLeave={run.leave} />}
            <Announcer feed={state.feed} from={historySeq} />
          </section>
        </>
      )}
      <HowItWorks open={how} onClose={() => setHow(false)} flat={flat} onFlat={setFlatChoice} canFlat={webgl === true} />
    </main>
  );
}
