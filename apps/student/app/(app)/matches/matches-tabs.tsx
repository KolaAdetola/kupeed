"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { copy } from "@campus/shared";
import { cx } from "@/components/ui";
import { ActivityView } from "@/components/activity/activity-view";
import { MatchesList } from "./matches-list";

const t = copy.activity.tabs;
const VIEWS = ["chats", "activity"] as const;
type View = (typeof VIEWS)[number];

/** Matches has two views: your chats, and Activity (what you've sent). A segmented switch, not another tab in the bar. */
export function MatchesTabs() {
  const [view, setView] = useState<View>("chats");
  const refs = useRef<Record<View, HTMLButtonElement | null>>({ chats: null, activity: null });

  function onKey(e: KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = view === "chats" ? "activity" : "chats";
    setView(next);
    refs.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label={t.label} className="grid grid-cols-2 gap-1 rounded-full bg-sunk p-1" onKeyDown={onKey}>
        {VIEWS.map((v) => (
          <button
            key={v}
            ref={(el) => {
              refs.current[v] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${v}`}
            aria-selected={view === v}
            aria-controls={`panel-${v}`}
            tabIndex={view === v ? 0 : -1}
            onClick={() => setView(v)}
            className={cx("min-h-11 rounded-full text-sm font-bold", view === v ? "bg-card text-ink shadow-soft" : "text-muted")}
          >
            {t[v]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${view}`} aria-labelledby={`tab-${view}`}>
        {view === "chats" ? <MatchesList /> : <ActivityView />}
      </div>
    </div>
  );
}
