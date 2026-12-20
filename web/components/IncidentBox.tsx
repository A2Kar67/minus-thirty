"use client";
import { type FormEvent, useState } from "react";
import { sendIncident } from "@/lib/api";
import type { FeedItem } from "@/lib/reducer";

const EXAMPLES = ["The bridge to Riverside is closed", "Two heaters broke down", "It gets 5 degrees colder"];
const LIMIT = 300;

export function IncidentBox({ runId, feed, pending }: { runId: string; feed: FeedItem[]; pending: number }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = feed.findLast((e) => e.type === "incident_applied" || e.type === "incident_rejected");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (value.length < 3) {
      setError("Write at least 3 characters.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendIncident(runId, value);
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The incident was not sent.");
    } finally {
      setSending(false);
    }
  }

  const status = error ? { tone: "text-danger", text: error }
    : sending ? { tone: "text-mist", text: "Sending." }
    : pending > 0 ? { tone: "text-ice", text: "Received. It is applied after the current step." }
    : last?.type === "incident_applied" ? { tone: "text-frost", text: `Applied: ${last.payload.summary}` }
    : last?.type === "incident_rejected" ? { tone: "text-danger", text: `Nothing changed. ${last.payload.reason}` }
    : null;

  return (
    <form onSubmit={submit} className="border-t border-line px-5 py-3 max-md:px-4 max-md:py-2">
      <label htmlFor="incident" className="text-sm font-semibold max-md:sr-only">Report an incident to the agents</label>
      <div className="flex gap-2 md:mt-1.5">
        <input id="incident" value={text} maxLength={LIMIT} onChange={(e) => setText(e.target.value)} autoComplete="off"
          aria-describedby="incident-status" placeholder="Report an incident" className="field" />
        <button type="submit" disabled={sending || text.trim() === ""} className="btn-quiet">Report</button>
      </div>
      <div className="chips" role="group" aria-label="Examples">
        {EXAMPLES.map((x) => <button key={x} type="button" onClick={() => { setText(x); setError(null); }}>{x}</button>)}
      </div>
      <p id="incident-status" role="status" className={`text-sm leading-snug max-md:line-clamp-2 ${status ? `mt-1.5 ${status.tone}` : ""}`}>
        {status?.text}{text.length > 240 && <span className="text-mist"> {LIMIT - text.length} characters left.</span>}
      </p>
    </form>
  );
}
