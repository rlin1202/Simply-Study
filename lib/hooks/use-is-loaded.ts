"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False in the server's HTML and until React has taken it over. A field that saves by itself must
 * be read-only until then: React puts its own text back, so anything typed earlier would be lost.
 */
export const useIsLoaded = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
