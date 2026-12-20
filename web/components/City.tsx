"use client";
import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";
import type { CityView } from "./city/types";

const CityScene = dynamic(() => import("./city/CityScene"), { ssr: false });
const FlatMap = dynamic(() => import("./city/FlatMap"), { ssr: false });

class Guard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function City({ view, flat, lowPower, onFail }: { view: CityView; flat: boolean; lowPower: boolean; onFail: () => void }) {
  return (
    <div className="fixed inset-0">
      {flat ? <FlatMap view={view} /> : <Guard onFail={onFail}><CityScene view={view} lowPower={lowPower} onLost={onFail} /></Guard>}
    </div>
  );
}
