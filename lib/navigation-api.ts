/** The part of the browser's Navigation API that the app uses. TypeScript doesn't know it yet. */
type NavigationApi = {
  currentEntry: { index: number; key: string } | null;
  entries: () => { url: string | null }[];
};

/** Undefined in browsers from before 2026, so whatever uses it needs a way without it. */
export const navigationApi = () => (window as Window & { navigation?: NavigationApi }).navigation;
