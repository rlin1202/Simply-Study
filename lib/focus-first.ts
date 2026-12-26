/**
 * Focuses the first of these elements that is on the page and visible. Without it, closing a
 * dialog or removing a card can leave keyboard focus nowhere, and Tab starts again at the top.
 */
export function focusFirst(...ids: string[]) {
  for (const id of ids) {
    const element = document.getElementById(id);
    if (element?.offsetParent) return element.focus();
  }
}
