"use client";
import { type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Rect } from "@/components/city/labels";

export function useMedia(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", notify);
      return () => m.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Window rectangle of an element, kept up to date. */
export function useRect(ref: RefObject<HTMLElement | null>, key: string): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setRect({ x: r.x, y: r.y, w: r.width, h: r.height });
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    window.addEventListener("resize", read);
    return () => { observer.disconnect(); window.removeEventListener("resize", read); };
  }, [ref, key]);
  return rect;
}

/** The hour shown on the timeline. It only moves through simulation results that already exist. */
export function useExerciseClock() {
  const [hour, setHour] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frame = useRef(0);
  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    setPlaying(false);
  }, []);
  const set = useCallback((h: number) => { stop(); setHour(h); }, [stop]);
  const play = useCallback((seconds: number, from: number, rest = 24) => {
    cancelAnimationFrame(frame.current);
    setPlaying(true);
    const start = performance.now();
    let shown = 0;
    const tick = (t: number) => {
      const h = Math.min(24, from + ((t - start) / 1000) * (24 / seconds));
      const ended = h >= 24;
      if (ended && rest !== 24 && t - start < (seconds * (24 - from)) / 24 * 1000 + 1500) {
        setHour(24);
        frame.current = requestAnimationFrame(tick);
        return;
      }
      if (ended) {
        setHour(rest);
        setPlaying(false);
        return;
      }
      if (t - shown > 60) { shown = t; setHour(h); }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return { hour, playing, set, play, stop };
}

let webgl: boolean | null = null;
export function hasWebGL() {
  if (webgl === null) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl = gl !== null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl = false;
    }
  }
  return webgl;
}
