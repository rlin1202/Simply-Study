import { useSyncExternalStore } from "react";

const TICK_MS = 250;

const subscribe = (onTick: () => void) => {
  const id = setInterval(onTick, TICK_MS);
  return () => clearInterval(id);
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
