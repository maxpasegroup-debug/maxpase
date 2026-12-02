"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";

/** Browse a chart one reporting period at a time with touch, pointer or keyboard. */
export function useChartCursor(count: number) {
  const [selected, select] = useState<number | null>(null);
  const last = Math.max(0, count - 1);
  const index = selected === null ? last : Math.min(selected, last);

  function browse(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft": case "ArrowDown": next = Math.max(0, index - 1); break;
      case "ArrowRight": case "ArrowUp": next = Math.min(last, index + 1); break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      case "Escape": select(null); return;
      default: return;
    }
    event.preventDefault();
    select(next);
  }

  return {
    selected: selected === null ? null : index,
    index,
    select,
    controls: {
      role: "slider",
      tabIndex: 0,
      "aria-valuemin": 1,
      "aria-valuemax": last + 1,
      "aria-valuenow": index + 1,
      onKeyDown: browse,
      onFocus: () => select(current => current ?? last),
      onBlur: () => select(null),
      onPointerLeave: (event: PointerEvent<HTMLDivElement>) => {
        if (document.activeElement !== event.currentTarget) select(null);
      },
    },
  };
}
