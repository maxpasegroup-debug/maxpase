"use client";

import { useId, useState, useTransition, type Ref } from "react";
import { useRouter } from "next/navigation";
import { PendingLabel } from "@client/components/ui/pending-label";
import { Button } from "@client/components/ui/primitives";
import type { FlagBounds } from "./journey-garden-flags";
import s from "./journey-flags.module.css";

export type JourneyFlagState = "completed" | "active" | "available" | "locked";
export type Milestone = {
  name: string;
  role: string;
  state: string;
  link: string | null;
  action: string;
  openOnSelect?: boolean;
  visualState: JourneyFlagState;
  progress?: number;
};

/** Position each native control over its projected flag and pole. */
export function positionJourneyFlags(layer: HTMLDivElement, bounds: FlagBounds[]) {
  for (const [i, rect] of bounds.entries()) {
    const control = layer.children.item(i) as HTMLElement | null;
    if (!control) continue;
    control.hidden = !rect.visible;
    if (!rect.visible) continue;
    control.style.left = rect.left + "px";
    control.style.top = rect.top + "px";
    control.style.width = rect.width + "px";
    control.style.height = rect.height + "px";
  }
}
export function JourneyFlags({
  layerRef,
  milestones,
  current,
  selected,
  onFocusFlag,
}: {
  layerRef: Ref<HTMLDivElement>;
  milestones: Milestone[];
  current: number;
  selected: number;
  onFocusFlag: (index: number, onArrival: () => void) => void;
}) {
  const id = useId();
  const router = useRouter();
  const [focusingLevel, setFocusingLevel] = useState<number | null>(null);
  const [navigating, startNavigation] = useTransition();
  const busyLevel = navigating ? selected : focusingLevel;
  return (
    <div ref={layerRef} className={s.layer} role="group" aria-label="Choose a milestone">
      {milestones.map((level, index) => {
        const title = `Level ${index + 1}: ${level.name}`,
          desc = `${id}-level-${index}`;
        const props = {
          className: s.target,
          "aria-label": title,
          "aria-describedby": desc,
          "aria-current": index === current ? ("step" as const) : undefined,
          title: `${title} · ${level.state}`,
          disableAnimation: true,
          disableRipple: true,
          variant: "light" as const,
        };
        return (
          <div
            key={level.link ?? index}
            className={s.anchor}
            data-state={level.visualState}
            data-level={index + 1}
          >
            <Button
              {...props}
              type="button"
              aria-busy={busyLevel === index || undefined}
              aria-pressed={level.openOnSelect ? undefined : index === selected}
              onPress={() => {
                if (navigating || focusingLevel === index) return;
                setFocusingLevel(index);
                onFocusFlag(index, () => {
                  setFocusingLevel(null);
                  const href = level.link;
                  if (level.openOnSelect && href) startNavigation(() => router.push(href));
                });
              }}
            >
              <span className="sr-only">{title}</span>
            </Button>
            <span id={desc} className="sr-only">
              {level.state}. {level.role}{level.progress !== undefined && `. ${level.progress}% complete`}
            </span>
          </div>
        );
      })}
      {busyLevel !== null && (
        <div role="status" className={navigating ? s.opening : "sr-only"}>
          {navigating ? <PendingLabel>Opening level {busyLevel + 1}…</PendingLabel> : `Focusing on level ${busyLevel + 1}…`}
        </div>
      )}
    </div>
  );
}
