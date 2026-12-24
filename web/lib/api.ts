import type { Health, Order, RunView } from "./types";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export const UNREACHABLE = "The exercise server is not answering. Check that it is running, then try again.";

async function call<T>(path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, body === undefined ? { cache: "no-store" } : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(UNREACHABLE, 0);
  }
  const data: unknown = await res.json().catch(() => null);
  if (res.ok) return data as T;
  const detail = typeof data === "object" && data !== null && "detail" in data && typeof data.detail === "string" ? data.detail : null;
  // The proxy answers a bare 500 when nothing listens behind it.
  throw new ApiError(detail ?? (res.status >= 500 ? UNREACHABLE : "The request was refused."), detail ? res.status : res.status >= 500 ? 0 : res.status);
}

export const getHealth = () => call<Health>("/api/health");
export const startRun = () => call<RunView>("/api/runs", {});
export const getRun = (id: string) => call<RunView>(`/api/runs/${encodeURIComponent(id)}`);
const post = (id: string, action: string, body: object) => call<{ ok: boolean }>(`/api/runs/${encodeURIComponent(id)}/${action}`, body);
export const sendIncident = (id: string, text: string) => post(id, "incidents", { text });
export const savePlan = (id: string, assignments: Order[]) => post(id, "my-plan", { assignments });
export const approve = (id: string, version: number) => post(id, "approve", { version });
export const retry = (id: string) => post(id, "retry", {});
