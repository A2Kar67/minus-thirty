import type { UnitKind } from "@/lib/types";

const PATH: Record<UnitKind, string> = {
  heater: "M3 13h10M4 10V5M8 10V3M12 10V5",
  generator: "M9 2 4 9h4l-1 5 5-7H8z",
  crew: "M3 13 9 7M8.5 3.5a3 3 0 0 0 4 4L10.5 9.5 6.5 5.5z",
  bus: "M2 4h12v7H2zM2 8h12M5 11v2M11 11v2",
};

export function UnitIcon({ kind }: { kind: UnitKind }) {
  return (
    <svg viewBox="0 0 16 16" className="inline-block size-[1em] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d={PATH[kind]} />
    </svg>
  );
}
