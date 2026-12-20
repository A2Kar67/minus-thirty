"use client";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import * as api from "./api";
import { initialState, reducer } from "./reducer";
import type { RunEvent } from "./types";

export type Connection = "off" | "live" | "reconnecting";
export type Load = "checking" | "none" | "starting" | "open" | "missing" | "unreachable";

const readId = () => new URLSearchParams(window.location.search).get("run");
function writeId(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("run", id);
  else url.searchParams.delete("run");
  window.history.pushState(null, "", url);
}
const text = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export function useRun() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [id, setId] = useState<string | null>(null);
  const [load, setLoad] = useState<Load>("checking");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connection, setConnection] = useState<Connection>("off");
  /** Events up to this number were already there when the page opened; they are shown without animation. */
  const [historySeq, setHistorySeq] = useState(0);
  const lastSeq = useRef(0);
  useEffect(() => { lastSeq.current = state.lastSeq; }, [state.lastSeq]);

  const open = useCallback(async (runId: string | null) => {
    setLoadError(null);
    setConnection("off");
    if (!runId) {
      dispatch({ type: "reset" });
      lastSeq.current = 0;
      setId(null);
      setLoad("none");
      return;
    }
    setLoad("checking");
    try {
      const view = await api.getRun(runId);
      const last = view.events.at(-1)?.seq ?? 0;
      dispatch({ type: "reset" });
      dispatch({ type: "events", events: view.events });
      lastSeq.current = last;
      setHistorySeq(last);
      setId(runId);
      setLoad("open");
    } catch (e) {
      setLoadError(text(e));
      setLoad(e instanceof api.ApiError && e.status === 404 ? "missing" : "unreachable");
    }
  }, []);

  useEffect(() => {
    const sync = () => void open(readId());
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [open]);

  const finished = state.phase === "result";
  useEffect(() => {
    if (!id || finished) return;
    let source: EventSource | null = null;
    let timer: number | undefined;
    let tries = 0;
    const connect = () => {
      source = new EventSource(`/api/runs/${encodeURIComponent(id)}/stream?after=${lastSeq.current}`);
      source.onopen = () => { tries = 0; setConnection("live"); };
      source.onmessage = (m: MessageEvent<string>) => {
        const event = JSON.parse(m.data) as RunEvent;
        lastSeq.current = Math.max(lastSeq.current, event.seq);
        dispatch({ type: "events", events: [event] });
      };
      source.onerror = () => {
        // Own back-off, because the browser gives up for good after an HTTP error.
        source?.close();
        setConnection("reconnecting");
        timer = window.setTimeout(connect, Math.min(8000, 800 * 2 ** tries++));
      };
    };
    connect();
    return () => {
      source?.close();
      window.clearTimeout(timer);
      setConnection("off");
    };
  }, [id, finished]);

  const starting = useRef(false);
  const start = useCallback(async () => {
    if (starting.current) return; // a second click must not pay for a second run
    starting.current = true;
    setLoad("starting");
    setLoadError(null);
    try {
      const view = await api.startRun();
      dispatch({ type: "reset" });
      lastSeq.current = 0;
      setHistorySeq(0);
      dispatch({ type: "events", events: view.events });
      lastSeq.current = view.events.at(-1)?.seq ?? 0;
      writeId(view.id);
      setId(view.id);
      setLoad("open");
    } catch (e) {
      setLoadError(text(e));
      setLoad("none");
    } finally {
      starting.current = false;
    }
  }, []);

  const leave = useCallback(() => { writeId(null); void open(null); }, [open]);
  const reload = useCallback(() => void open(readId()), [open]);
  return { state, id, load, loadError, connection, historySeq, start, leave, reload };
}
