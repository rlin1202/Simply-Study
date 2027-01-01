// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createScratchpadBackup, mergeScratchpad } from "@/lib/focus/scratchpad-backup";

const KEY = "simply-study:scratchpad:";

beforeEach(() => localStorage.clear());
afterEach(() => void vi.restoreAllMocks());

describe("mergeScratchpad", () => {
  const backup = (base: string, text: string) => ({ base, text });
  it.each([
    ["nothing was kept", "server", null, "server"],
    ["only this browser changed it", "a", backup("a", "b"), "b"],
    ["only this browser emptied it", "a", backup("a", ""), ""],
    ["it was emptied here and changed elsewhere", "b", backup("a", ""), "b"],
    ["only the server changed it", "b", backup("a", "a"), "b"],
    ["the answer to a save got lost", "a b", backup("a", "a b c"), "a b c"],
    ["the server has more", "a b c", backup("a", "a b"), "a b c"],
    ["both changed it", "phone", backup("a", "laptop"), "phone\n\nlaptop"],
  ])("%s", (_, server, kept, merged) => {
    expect(mergeScratchpad(server, kept)).toBe(merged);
  });
});

describe("createScratchpadBackup", () => {
  it("gives the text back until the server has it", () => {
    const first = createScratchpadBackup("one", "a");
    first.write("a b");
    expect(createScratchpadBackup("one", "a").restore()).toBe("a b");
    expect(createScratchpadBackup("two", "a").restore()).toBe("a");
    first.saved("a b");
    expect(localStorage).toHaveLength(0);
  });

  it("keeps what was typed while a save was on its way", () => {
    const backup = createScratchpadBackup("one", "a");
    backup.write("b");
    backup.write("b c");
    backup.saved("b");
    // The server had "b", so only this browser has changed since.
    expect(createScratchpadBackup("one", "b").restore()).toBe("b c");
    expect(JSON.parse(localStorage.getItem(`${KEY}one`)!).base).toBe("b");
  });

  it("doesn't bring back a text that the server had, after another device emptied it", () => {
    // The save arrived, but its answer didn't.
    createScratchpadBackup("one", "a").write("a b");
    expect(createScratchpadBackup("one", "a b").restore()).toBe("a b");
    expect(createScratchpadBackup("one", "").restore()).toBe("");
  });

  it("keeps the text of the open session, however old it is", () => {
    vi.useFakeTimers({ now: 0 });
    createScratchpadBackup("one", "a").write("a b");
    vi.setSystemTime(3 * 24 * 60 * 60_000);
    const text = createScratchpadBackup("one", "a").restore();
    vi.useRealTimers();
    expect(text).toBe("a b");
  });

  it("removes backups of other sessions after a day, and nothing else", () => {
    vi.useFakeTimers({ now: 0 });
    createScratchpadBackup("old", "").write("x");
    vi.setSystemTime(60_000);
    createScratchpadBackup("new", "").write("y");
    localStorage.setItem("simply-study:note:1", "not ours");
    localStorage.setItem(`${KEY}broken`, "{");
    vi.setSystemTime(24 * 60 * 60_000 + 30_000);
    createScratchpadBackup("current", "").restore();
    vi.useRealTimers();
    expect(Object.keys(localStorage).sort()).toEqual(["simply-study:note:1", `${KEY}new`]);
  });

  it("does nothing when the browser's storage is turned off", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("off"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    const backup = createScratchpadBackup("one", "a");
    backup.write("b");
    backup.saved("b");
    expect(backup.restore()).toBe("b");
  });
});
