"use client";

import { useSyncExternalStore } from "react";

const MINUTE = 60_000;

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, MINUTE / 4);
  return () => clearInterval(timer);
}

const currentMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;

/**
 * The current time in milliseconds, rounded down to the minute, or null in the server's HTML.
 *
 * "Is this overdue?" and "what day is it?" depend on the visitor's clock and timezone, which the
 * server does not know. Wait for a value before showing anything that depends on them, or the
 * HTML will not match what the browser renders.
 */
export function useNow(): number | null {
  return useSyncExternalStore<number | null>(subscribe, currentMinute, () => null);
}
