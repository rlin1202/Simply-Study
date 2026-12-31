// @vitest-environment jsdom
import { expect, it } from "vitest";

import { followUndo } from "@/lib/focus-after-undo";

it("goes to the open column when the card that came back is in another one", () => {
  document.body.innerHTML = `<button id="other">Other</button><button id="tab">Complete</button>`;
  for (const button of document.querySelectorAll("button")) {
    Object.defineProperty(button, "offsetParent", { value: document.body });
  }
  followUndo()("card", "tab");
  expect(document.activeElement?.id).toBe("tab");
});
