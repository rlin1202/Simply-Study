/**
 * Scrolls up to the start of an element if that is above what can be seen, such as after a long text
 * was replaced by another. Its `scroll-margin-top` keeps it clear of a bar that stays at the top.
 */
export function showTop(element: Element | null) {
  if (!element) return;
  const margin = Number.parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
  if (element.getBoundingClientRect().top < margin) element.scrollIntoView({ block: "start" });
}
