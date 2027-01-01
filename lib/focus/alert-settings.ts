import { useSyncExternalStore } from "react";

/*
 * What happens when a phase ends, saved in this browser. A laptop in the library and a computer at
 * home need different answers, and the permission for notifications belongs to the browser too.
 */

const KEY = "simply-study:focus-alert";

export type AlertSettings = { chime: boolean; notification: boolean };
const DEFAULTS: AlertSettings = { chime: true, notification: false };

/** Wins over localStorage, which can be blocked. */
let latest: AlertSettings | null = null;
const listeners = new Set<() => void>();

function parse(stored: string | null): AlertSettings {
  try {
    const value: unknown = JSON.parse(stored ?? "null");
    if (typeof value !== "object" || !value) return DEFAULTS;
    return {
      chime: "chime" in value && typeof value.chime === "boolean" ? value.chime : DEFAULTS.chime,
      notification: "notification" in value && value.notification === true,
    };
  } catch {
    return DEFAULTS;
  }
}

export function alertSettings(): AlertSettings {
  if (latest) return latest;
  try {
    latest = parse(localStorage.getItem(KEY));
  } catch {
    latest = DEFAULTS;
  }
  return latest;
}

export function changeAlertSettings(change: Partial<AlertSettings>) {
  latest = { ...alertSettings(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(latest));
  } catch {
    // The choice still counts until the page is closed.
  }
  for (const listener of listeners) listener();
}

/** Takes over a change from another tab, such as the Settings beside a running session. */
function onStorage({ key, newValue }: StorageEvent) {
  // Null means that everything was cleared.
  if (key !== KEY && key !== null) return;
  latest = parse(newValue);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** The saved choice, or the usual one while the server renders. */
export const useAlertSettings = (): AlertSettings =>
  useSyncExternalStore(subscribe, alertSettings, () => DEFAULTS);
