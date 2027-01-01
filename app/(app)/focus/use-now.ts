import { useEffect, useSyncExternalStore } from "react";

const TICK_MS = 250;

const listeners = new Set<() => void>();
const subscribe = (onTick: () => void) => {
  listeners.add(onTick);
  const id = setInterval(onTick, TICK_MS);
  return () => {
    clearInterval(id);
    listeners.delete(onTick);
  };
};
// Rounded down to a tick, because React needs the same value until something has changed.
const currentTick = () => Math.floor(Date.now() / TICK_MS);

/**
 * The current time, or null while the server renders, where it could never match the browser.
 *
 * The interval does not count anything. It only asks for the clock to be read again, so a late or
 * skipped tick costs smoothness and never accuracy.
 */
export function useNow(): Date | null {
  const tick = useSyncExternalStore(subscribe, currentTick, () => null);
  return tick === null ? null : new Date(tick * TICK_MS);
}

/**
 * Reads the clock on time in a tab in the background too: at each full minute before `end`, and at
 * `end`. Chrome lets the interval above run only once a minute there, so the sound could come
 * almost a minute late. Timers in a worker are not slowed down. Without workers nothing breaks.
 */
export function useWakeUps(end: number | null) {
  useEffect(() => {
    if (end === null || typeof Worker === "undefined") return;
    const worker = new Worker(new URL("./wake-up-worker.ts", import.meta.url));
    worker.onmessage = () => listeners.forEach((listener) => listener());
    // A tick later, because useNow() rounds down and would still show the time before.
    worker.postMessage(end + TICK_MS);
    return () => worker.terminate();
  }, [end]);
}
