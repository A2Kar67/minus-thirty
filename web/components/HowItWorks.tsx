"use client";
import { useEffect, useRef } from "react";

export function HowItWorks({ open, onClose, flat, onFlat, canFlat }: {
  open: boolean; onClose: () => void; flat: boolean; onFlat: (v: boolean) => void; canFlat: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="how-title" className="how"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="p-7 max-md:p-5">
        <div className="flex items-start justify-between gap-4">
          <h2 id="how-title" className="font-display text-4xl leading-none font-bold">How it works</h2>
          <button type="button" className="btn-quiet" onClick={onClose}>Close</button>
        </div>
        <p className="mt-4">This is a rehearsal, not a control system. The city is fictional and its numbers are illustrative: they were chosen to make the choices hard, not measured anywhere.</p>
        <dl className="mt-4">
          <dt>What is AI</dt>
          <dd>Four services and a dispatcher. Each service sees its own facts, asks for equipment and objects. The dispatcher writes the plan. In Demo mode the same roles follow fixed rules and no AI is used; the screen says so.</dd>
          <dt>What is code</dt>
          <dd>Every temperature, forecast and check. Anything marked &ldquo;Simulation check&rdquo; is calculated, never written by an agent. Before each turn the code also tests single changes to the plan and tells the agents what each would cost; they choose what to argue for.</dd>
          <dt>How a building cools</dt>
          <dd>
            <code>T<sub>next</sub> = T<sub>eq</sub> + (T − T<sub>eq</sub>) × e<sup>−Δt / τ</sup></code>
            T<sub>eq</sub> is the temperature the building would settle at: outdoor air plus any working heaters. τ, in hours, says how slowly the building cools: the larger it is, the longer the warmth lasts. Steps are 30 minutes over 24 hours.
          </dd>
          <dt>Limits used</dt>
          <dd>People count as cold below 12 °C. Pipes are at risk below 5 °C unless a crew has drained them.</dd>
          <dt>You against the agents</dt>
          <dd>Your plan follows the same rules and goes through the same simulation. The agents never see it. You get one point for each of the four measures where you do better, and so do they. If the points are level, the plan with fewer person-hours in the cold wins.</dd>
          <dt>Who decides</dt>
          <dd>You. No equipment moves until you approve a plan that passed the check.</dd>
        </dl>
        {canFlat && (
          <label className="mt-5 flex items-center gap-2.5">
            <input type="checkbox" className="size-5 accent-sodium" checked={flat} onChange={(e) => onFlat(e.target.checked)} />
            Use the flat map instead of the 3D city
          </label>
        )}
      </div>
    </dialog>
  );
}
