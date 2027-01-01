import { useSyncExternalStore } from "react";

/*
 * What happens when a phase ends, saved in this browser. A laptop in the library and a computer at
 * home need different answers, and the permission for notifications belongs to the browser too.
 */

const KEY = "simply-study:focus-alert";

export type AlertSettings = { chime: boolean; notification: boolean };
const DEFAULTS: AlertSettings = { chime: true, notification: false };

/** What this tab chose while nothing could be stored. */
let unstored: string | null = null;
/** React needs the same object until something has changed. */
let latest: { text: string | null; settings: AlertSettings } | null = null;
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

function read(): string | null {
  if (unstored !== null) return unstored;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * Reads the browser's storage every time, because another tab can have changed it. A running session
 * shows no settings, so nothing here would hear of that change.
 */
export function alertSettings(): AlertSettings {
  const text = read();
  if (!latest || latest.text !== text) latest = { text, settings: parse(text) };
  return latest.settings;
}

export function changeAlertSettings(change: Partial<AlertSettings>) {
  const text = JSON.stringify({ ...alertSettings(), ...change });
  try {
    localStorage.setItem(KEY, text);
    unstored = null;
  } catch {
    // The choice still counts until the page is closed.
    unstored = text;
  }
  tellListeners();
}

const tellListeners = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", tellListeners);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", tellListeners);
  };
}

/** The saved choice, or the usual one while the server renders. */
export const useAlertSettings = (): AlertSettings =>
  useSyncExternalStore(subscribe, alertSettings, () => DEFAULTS);
