"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { Autosaver, type AutosaverOptions } from "./autosaver";
import { sendAutosave } from "./send";

/** Reads localStorage only when it is used, because it does not exist on the server. */
const browserStorage: AutosaverOptions<unknown>["storage"] = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
};

/**
 * Connects an Autosaver to a component. Give the component a `key` with the text's id, because
 * only `initial` may change while it is mounted.
 */
export function useAutosave<Draft>({
  url,
  ...options
}: Omit<AutosaverOptions<Draft>, "storage" | "save"> & {
  /** The route handler that saves this text. */
  url: string;
}) {
  const [saver] = useState(
    () =>
      new Autosaver<Draft>({
        ...options,
        storage: browserStorage,
        save: (version, draft) => sendAutosave(url, version, draft, options),
      }),
  );
  const state = useSyncExternalStore(saver.subscribe, saver.getState, saver.getState);

  useEffect(() => {
    // Phones often close a hidden tab without another event.
    const saveWhenHidden = () => {
      if (document.visibilityState === "hidden") saver.flush();
    };
    saver.start();
    window.addEventListener("online", saver.flush);
    document.addEventListener("visibilitychange", saveWhenHidden);
    return () => {
      window.removeEventListener("online", saver.flush);
      document.removeEventListener("visibilitychange", saveWhenHidden);
      saver.stop();
    };
  }, [saver]);

  const { initial } = options;
  useEffect(() => saver.receive(initial), [saver, initial]);

  return { ...state, saver };
}
