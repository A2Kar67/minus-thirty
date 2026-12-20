"use client";
import { memo, useMemo } from "react";
import { clock, DISTRICTS } from "@/lib/labels";
import type { Outcome } from "@/lib/types";

const TOP = 23;
const scale = (bottom: number) => (t: number) => ((TOP - t) / (TOP - bottom)) * 100;

/** A strip-chart recorder: one trace per district, straight from the simulation. */
const Traces = memo(function Traces({ outcome, bottom }: { outcome: Outcome; bottom: number }) {
  const y = scale(bottom);
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
      {[4, 8, 12, 16, 20].map((h) => <path key={h} d={`M${(h / 24) * 100} 0V100`} className="chart-grid" />)}
      <path d={`M0 ${y(12)}H100`} className="chart-limit" />
      <path d={`M0 ${y(5)}H100`} className="chart-limit chart-danger" />
      {DISTRICTS.map((d) => {
        const s = outcome.temperatures[d];
        const at = (t: number, i: number) => `${((i / (s.length - 1)) * 100).toFixed(2)} ${y(t).toFixed(2)}`;
        const below = s.map((t, i) => (t < 5 ? `${i > 0 && (s[i - 1] ?? 5) < 5 ? "L" : "M"}${at(t, i)}` : "")).join("");
        return (
          <g key={d}>
            <path d={`M${s.map(at).join("L")}`} className="chart-trace" />
            {below && <path d={below} className="chart-trace chart-danger" />}
          </g>
        );
      })}
    </svg>
  );
});

export interface Source { key: Outcome["label"]; name: string; outcome: Outcome }

export function Timeline({ sources, source, onSource, hour, onHour, playing, onPlay, caption, short }: {
  sources: Source[]; source: Source; onSource: (k: Outcome["label"]) => void;
  hour: number; onHour: (h: number) => void; playing: boolean; onPlay: () => void; caption: string; short: string;
}) {
  const step = Math.round(hour * 2) / 2;
  // One scale for every plan, so switching plans stays comparable.
  const bottom = useMemo(() => Math.min(0, ...sources.flatMap((s) => Object.values(s.outcome.temperatures).flat())) - 2, [sources]);
  const y = scale(bottom);
  return (
    <section aria-label="24-hour timeline" className="timeline">
      <div className="flex items-center gap-x-3 gap-y-1">
        <span className="font-display text-[2rem] leading-none font-bold tabular-nums max-md:text-2xl">{clock(hour)}</span>
        <p className="min-w-0 flex-1 text-sm leading-tight text-mist max-md:hidden">{caption}</p>
        <p className="min-w-0 flex-1 text-sm leading-tight text-mist md:hidden" aria-hidden>{short}</p>
        <div className="flex min-w-0 items-center gap-1">
          {sources.length > 1 && (
            <select aria-label="Plan shown in the city" className="seg" value={source.key} onChange={(e) => {
              const next = sources.find((s) => s.key === e.target.value);
              if (next) onSource(next.key);
            }}>
              {sources.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </select>
          )}
          <button type="button" onClick={onPlay} className="seg">{playing ? "Pause" : "Play 24 h"}</button>
        </div>
      </div>
      <div className="chart">
        <Traces outcome={source.outcome} bottom={bottom} />
        <span className="chart-tag" style={{ top: `${y(12)}%` }}>12 °C</span>
        <span className="chart-tag text-danger" style={{ top: `${y(5)}%` }}>5 °C</span>
        <span className="chart-cursor" style={{ left: `${(hour / 24) * 100}%` }} />
        <input type="range" min={0} max={24} step={0.5} value={step} onChange={(e) => onHour(Number(e.target.value))}
          aria-label="Hour of the exercise" aria-valuetext={`${step} hours after shutdown, ${source.name}`} />
      </div>
      <div className="flex justify-between text-xs text-mist tabular-nums" aria-hidden>
        {[0, 4, 8, 12, 16, 20, 24].map((h) => <span key={h}>{h} h</span>)}
      </div>
    </section>
  );
}
