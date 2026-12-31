// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

/** A new copy of the module, as after loading the page again. */
async function reload() {
  vi.resetModules();
  return import("@/lib/focus/open-note");
}

it("remembers the note of one session only", async () => {
  (await reload()).rememberOpenNote("a", "note");
  const { recallOpenNote, rememberOpenNote } = await reload();
  expect(recallOpenNote("a")).toBe("note");
  expect(recallOpenNote("b")).toBeNull();
  rememberOpenNote("a", null);
  expect((await reload()).recallOpenNote("a")).toBeNull();
});

it("works until the page is closed when the browser blocks its storage", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const { recallOpenNote, rememberOpenNote } = await reload();
  rememberOpenNote("a", "note");
  expect(recallOpenNote("a")).toBe("note");
});

it("ignores anything else under its key", async () => {
  const { recallOpenNote } = await reload();
  for (const value of ["{", "null", "[]", '{"sessionId":"a","noteId":5}']) {
    localStorage.setItem("simply-study:focus-note", value);
    expect(recallOpenNote("a")).toBeNull();
  }
});

it("knows after a reload that the note may not exist yet", async () => {
  (await reload()).rememberOpenNote("a", "note", true);
  const { isOpenNoteNew, rememberOpenNote } = await reload();
  expect(isOpenNoteNew("a")).toBe(true);
  expect(isOpenNoteNew("b")).toBe(false);
  rememberOpenNote("a", "other");
  expect((await reload()).isOpenNoteNew("a")).toBe(false);
});
