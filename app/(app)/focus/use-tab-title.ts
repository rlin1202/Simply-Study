import { useEffect } from "react";

/**
 * Shows `text` as the title of the browser's tab, or the page's own title for null.
 *
 * Next.js writes its title again whenever it loads the page anew, such as for the week in a break. So
 * this watches the title while `text` is shown. Each element keeps what Next.js last wrote into it,
 * because on the way to another page there are two of them for a moment.
 */
export function useTabTitle(text: string | null) {
  useEffect(() => {
    if (text === null) return;
    const own = new Map<Element, string | null>();
    const show = () => {
      // The element, not document.title: when the next page is open already, that one is not ours.
      const element = document.querySelector("title");
      if (!element || element.textContent === text) return;
      own.set(element, element.textContent);
      element.textContent = text;
    };
    show();
    const observer = new MutationObserver(show);
    observer.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const [element, title] of own) {
        if (element.textContent === text) element.textContent = title;
      }
    };
  }, [text]);
}
