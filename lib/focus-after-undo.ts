import { focusFirst } from "./focus-first";

/**
 * Undo sits in a message that closes, and the keyboard focus is lost with it. Call this when Undo is
 * pressed, and the function it returns once the element is back, to hand the focus to it. It stays
 * where it is if the person has gone on to something else meanwhile.
 */
export function followUndo() {
  let hasGoneOn = false;
  const goOn = () => {
    hasGoneOn = true;
  };
  // The place of the focus alone doesn't tell. A message that closes before the server has answered
  // hands the focus to what had it before, without the person doing anything.
  for (const type of ["keydown", "pointerdown"]) {
    document.addEventListener(type, goOn, { capture: true, once: true });
  }

  /** On a phone the element can be in a column that isn't open, so there is a second choice. */
  return (id: string, otherwise = id) => {
    const { activeElement } = document;
    const isLost = activeElement === document.body || activeElement?.closest("[data-sonner-toaster]");
    if (hasGoneOn && !isLost) return;
    focusFirst(id, otherwise);
    // When the focus leaves a message, Sonner gives it to what had it before, but only once.
    if (![id, otherwise].includes(document.activeElement?.id ?? "")) focusFirst(id, otherwise);
  };
}
