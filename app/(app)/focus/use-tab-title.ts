import { useEffect } from "react";

/** Shows `text` as the title of the browser's tab, or the page's own title for null. */
export function useTabTitle(text: string | null) {
  const isShown = text !== null;
  useEffect(() => {
    if (!isShown) return;
    // The element, not document.title: when the next page is open already, that one is not ours.
    const element = document.querySelector("title");
    const own = element?.textContent;
    return () => {
      if (element) element.textContent = own ?? null;
    };
  }, [isShown]);

  useEffect(() => {
    const element = document.querySelector("title");
    if (text !== null && element) element.textContent = text;
  }, [text]);
}
