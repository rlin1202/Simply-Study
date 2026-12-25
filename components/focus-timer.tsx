"use client";

import { useEffect, useState } from "react";

import { formatClock, remainingSeconds, type FocusPhase } from "@/lib/focus-timer";

function milestone(seconds: number): string {
  if (seconds === 300) return "5 minutes left";
  if (seconds === 60) return "1 minute left";
  return "";
}

export function FocusTimer({ plannedMinutes }: { plannedMinutes: number }) {
  const [phase, setPhase] = useState<FocusPhase | null>(null);
  const [seconds, setSeconds] = useState(plannedMinutes * 60);
  const [goal, setGoal] = useState("");

  useEffect(() => {
    if (!phase) return;
    const id = setInterval(() => setSeconds(remainingSeconds(phase, new Date())), 1000);
    return () => clearInterval(id);
  }, [phase]);

  return (
    <section className="rounded-lg border border-border bg-card p-6">
      <div role="timer" aria-live="polite" className="text-4xl tabular-nums">
        {formatClock(seconds)}
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {milestone(seconds)}
      </p>
      {seconds <= 60 && <p className="text-red-500">Almost done</p>}
      <label htmlFor="focus-goal" className="mt-4 block text-sm">
        Goal for this session
      </label>
      <input
        id="focus-goal"
        value={goal}
        onChange={(event) => setGoal(event.target.value)}
        className="h-9 w-full rounded-md border border-border px-3"
      />
      <button
        type="button"
        className="mt-4 h-9 rounded-md border border-input px-4"
        onClick={() => setPhase({ phaseStartedAt: new Date(), pausedAt: null, plannedMinutes })}
      >
        Start
      </button>
    </section>
  );
}
