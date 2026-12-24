"use client";
import { useState } from "react";
import { approve, retry } from "@/lib/api";
import { AGENT, isAre } from "@/lib/labels";
import { approvable, type RunState } from "@/lib/reducer";
import { IncidentBox } from "./IncidentBox";

/** The fixed foot of the side panel: the one thing a person can decide right now. */
export function Decision({ state, placing, runId, onLeave }: { state: RunState; placing: boolean; runId: string; onLeave: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ seq: number; text: string } | null>(null);
  const version = approvable(state);

  async function act(run: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await run();
    } catch (e) {
      setProblem({ seq: state.lastSeq, text: e instanceof Error ? e.message : "That did not work." });
    } finally {
      setBusy(false);
    }
  }
  const fault = problem?.seq === state.lastSeq && <p role="alert" className="mt-2 text-sm text-danger">{problem.text}</p>;

  if (state.phase === "approved" || state.phase === "result") {
    return (
      <div className="flex items-center justify-between gap-4 border-t border-line px-5 py-4 max-md:px-4 max-md:py-3">
        <p className="text-sm leading-snug text-mist">{state.phase === "result" ? "Report a different incident next time and compare." : "Equipment is on its way. Calculating the result."}</p>
        <button type="button" className="btn-main" onClick={onLeave}>Run again</button>
      </div>
    );
  }
  if (state.phase === "error") {
    return (
      <div className="border-t border-line px-5 py-4 max-md:px-4" role="alert">
        <p className="leading-snug">{state.error?.message}</p>
        <div className="mt-3 flex gap-2">
          {state.error?.retryable && <button type="button" className="btn-main" disabled={busy} onClick={() => void act(() => retry(runId))}>{busy ? "Retrying" : "Retry"}</button>}
          <button type="button" className={state.error?.retryable ? "btn-quiet" : "btn-main"} onClick={onLeave}>Run again</button>
        </div>
        {fault}
      </div>
    );
  }
  if (placing && version === null) return null; // the person is busy with their own plan
  return (
    <div>
      <div className={`flex min-h-[4.5rem] items-center justify-between gap-4 border-t border-line px-5 py-3 max-md:min-h-0 max-md:px-4 max-md:py-2 ${version === null ? "max-md:hidden" : ""}`}>
        {version !== null ? (
          <>
            <p className="text-sm leading-snug">{state.player ? `The agents' plan ${version} is ready. Approve it to see who planned better.`
              : placing ? "The agents are ready. Lock in your plan first, or approve theirs without competing."
              : `Plan ${version} passed the check. Nothing moves until you approve it.`}</p>
            <button type="button" className="btn-main" disabled={busy} onClick={() => void act(() => approve(runId, version))}>{busy ? "Approving" : `Approve plan ${version}`}</button>
          </>
        ) : (
          <p className="text-sm leading-snug text-mist">
            {state.pendingIncidents > 0 ? "The city is taking in your report."
              : state.thinking ? <>{AGENT[state.thinking].name} {isAre(state.thinking)} thinking. You approve the plan at the end.</>
              : "The services are working on a plan. You approve it at the end."}
          </p>
        )}
      </div>
      {fault && <div className="px-5 pb-3">{fault}</div>}
      {!placing && <IncidentBox runId={runId} feed={state.feed} pending={state.pendingIncidents} />}
    </div>
  );
}
