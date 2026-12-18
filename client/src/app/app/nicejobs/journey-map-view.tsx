"use client";

import { ArrowUpRight, Box, List } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAppearanceMode } from "@client/components/ui/appearance";
import { PendingLabel } from "@client/components/ui/pending-label";
import { Link } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { reducedMotionQuery } from "@client/components/ui/view-motion";
import { JourneyFlags, positionJourneyFlags, type Milestone } from "./journey-flags";
import type { FlagBounds } from "./journey-garden-flags";
import s from "./journey-map-view.module.css";

type TerrainHandle = Awaited<ReturnType<typeof import("./journey-terrain").mountJourneyTerrain>>;

function subscribeToMotion(update: () => void) {
  const preference = window.matchMedia(reducedMotionQuery);
  preference.addEventListener("change", update);
  return () => preference.removeEventListener("change", update);
}
const preferredView = () => window.matchMedia(reducedMotionQuery).matches ? "list" : "3d";
const serverView = () => null;

function Terrain({ milestones, current, selected, dark, onPick }: {
  milestones: Milestone[]; current: number; selected: number; dark: boolean;
  onPick: (index: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const flags = useRef<HTMLDivElement>(null);
  const terrain = useRef<TerrainHandle | null>(null);
  // The scene is keyed by level, palette and flag appearance. Route refreshes may send an equivalent array.
  const [flagData] = useState(() => ({
    startNumber: milestones[0]?.number ?? 1, states: milestones.map(m => m.visualState), progress: milestones.map(m => m.progress),
  }));
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const project = useCallback((bounds: FlagBounds[]) => {
    if (flags.current) positionJourneyFlags(flags.current, bounds);
  }, []);

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const abort = new AbortController();
    function fail() {
      if (!abort.signal.aborted) { terrain.current = null; setStatus("unavailable"); }
    }
    async function mount(element: HTMLCanvasElement) {
      const { mountJourneyTerrain } = await import("./journey-terrain");
      if (abort.signal.aborted) return;
      terrain.current = mountJourneyTerrain(element, {
        signal: abort.signal, dark, ...flagData,
        level: Math.max(0, current), onProject: project, onError: fail
      });
      setStatus("ready");
    }
    void mount(surface).catch(fail);
    return () => { abort.abort(); terrain.current = null; };
  }, [current, dark, flagData, project]);

  if (status === "unavailable") return <div>
    <p className={s.unavailable} role="status">3D rendering is unavailable in this browser. Choose a level below.</p>
    <MilestoneList milestones={milestones} current={current}/>
  </div>;
  return <div className={s.stage} role="group" aria-label="Cherry blossom mountain trail overlooking Mount Fuji" data-night={dark}>
    <canvas ref={canvas} aria-hidden="true" className={s.canvas}/>
    {status === "loading" && <div className={s.loading} role="status"><PendingLabel>Loading the mountain trail…</PendingLabel></div>}
    <div className={s.controls} hidden={status !== "ready"}>
      <JourneyFlags layerRef={flags} milestones={milestones} current={current} selected={selected}
        onFocusFlag={(index, onArrival) => {
          if (!terrain.current) return;
          onPick(index);
          terrain.current.focus(index, onArrival);
        }}/>
    </div>
  </div>;
}

function MilestoneList({ milestones, current }: { milestones: Milestone[]; current: number }) {
  return <ol className={s.list}>{milestones.map((item, i) => {
    const content = <><span className={s.listNumber} aria-label={`Level ${item.number ?? i + 1}`}>{item.number ?? i + 1}</span>
      <span className={s.listText}><strong>{item.name}</strong><span>{item.role}{item.role !== item.state && ` · ${item.state}`}{item.visualState === "active" && item.progress !== undefined && ` · ${item.progress}% complete`}</span></span>
      <ArrowUpRight size={16} aria-hidden="true"/></>;
    return <li key={item.link} aria-current={i === current ? "step" : undefined}>
      <Link href={item.link} prefetch={false}>{content}</Link>
    </li>;
  })}</ol>;
}

export function JourneyMapView({ milestones, current }: { milestones: Milestone[]; current: number }) {
  const defaultView = useSyncExternalStore(subscribeToMotion, preferredView, serverView);
  const dark = useAppearanceMode() === "dark";
  const [mode, setMode] = useState<"3d" | "list" | null>(null);
  const [selection, setSelection] = useState<{ level: number; selected: number }>({ level: current, selected: Math.max(0, current) });
  if (selection.level !== current) setSelection({ level: current, selected: Math.max(0, current) });
  const selected = selection.level === current ? selection.selected : Math.max(0, current);
  const mapVisible = (mode ?? defaultView) === "3d";
  const item = milestones[selected];

  if (!item) return null;
  return <section className={s.map} aria-label="Opportunity map">
    <header className={s.header}><h2>Opportunity map</h2>
      {defaultView && <div className={s.switcher} role="group" aria-label="Map view">
        <Button size="sm" variant="light" aria-pressed={mapVisible} onPress={() => setMode("3d")}><Box size={15} aria-hidden="true"/>3D view</Button>
        <Button size="sm" variant="light" aria-pressed={!mapVisible} onPress={() => setMode("list")}>
          <List size={15} aria-hidden="true"/>List view</Button>
      </div>}
    </header>
    {mapVisible ? <>
      <Terrain key={`${dark}/${current}/${milestones.map(m => m.visualState + (m.progress ?? "")).join(",")}`} milestones={milestones} current={current} selected={selected} dark={dark}
        onPick={index => setSelection({ level: current, selected: index })}/>
      <div className={s.details}>
        <div className={s.detail} aria-live="polite" aria-atomic="true"><div>
          <span className={s.eyebrow}>Level {item.number ?? selected + 1}{selected === current && " · Your current level"}</span>
          <h3>{item.name}</h3><p>{item.role}{item.role !== item.state && ` · ${item.state}`}{item.visualState === "active" && item.progress !== undefined && ` · ${item.progress}% complete`}</p>
        </div>
        <Link href={item.link} prefetch={false} className={s.action}>{item.action}<ArrowUpRight size={15}/></Link>
        </div>
      </div>
    </> : <MilestoneList milestones={milestones} current={current}/>}
  </section>;
}
