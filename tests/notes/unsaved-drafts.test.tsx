// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { UnsavedDrafts } from "@/components/editor/unsaved-drafts";
import { type Backup, backupKey, backupPlaces, type DocumentKind } from "@/lib/autosave/backup-key";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const store = (kind: DocumentKind, id: string, backup: Partial<Backup>) =>
  localStorage.setItem(backupKey(kind, id), JSON.stringify({ draft: {}, ...backup }));
/** Where the page leads Ada, or null if it says nothing. */
function linkFor(kind: DocumentKind, blank: { id: string }[] = []) {
  render(<UnsavedDrafts kind={kind} blank={blank} owner="ada" />);
  return screen.queryByRole("link")?.getAttribute("href") ?? null;
}

it("finds a new note and a new entry that only this browser has", () => {
  store("note", "n1", { version: 0, owner: "ada" });
  store("journal entry", "j1", { version: 0, owner: "ada", day: "2026-12-25" });
  expect(linkFor("note")).toBe("/notes/n1?new=");
  cleanup();
  expect(linkFor("journal entry")).toBe("/journal/j1?new=2026-12-25");
});

it("still knows the folder in which a new note was started", () => {
  store("note", "n1", { version: 0, owner: "ada", folder: "f1" });
  expect(linkFor("note")).toBe("/notes/n1?new=&folder=f1");
});

it("still knows which focus session a new entry is about", () => {
  store("journal entry", "j1", { version: 0, owner: "ada", day: "2026-12-25", session: "s1" });
  expect(linkFor("journal entry")).toBe("/journal/j1?new=2026-12-25&session=s1");
});

it("says nothing about another student's text, or about a note that the list shows", () => {
  store("note", "theirs", { version: 0, owner: "bob" });
  store("note", "listed", { version: 3, owner: "ada" });
  localStorage.setItem(backupKey("note", "broken"), "{");
  expect(linkFor("note")).toBeNull();
});

it("still finds text of a blank note from when opening one created it", () => {
  store("note", "old", { version: 1 });
  expect(linkFor("note", [{ id: "blank" }, { id: "old" }])).toBe("/notes/old");
});

it.each([1, 2, 3])("finds text that a second tab kept in place %i, after the first tab deleted its own", (place) => {
  for (const [kind, id, day] of [["note", "n1", ""], ["journal entry", "j1", "2026-12-25"]] as const) {
    store(kind, id, { version: 0, owner: "ada", day });
    const usual = backupKey(kind, id);
    localStorage.setItem(backupPlaces(usual)[place], localStorage.getItem(usual) ?? "");
    localStorage.removeItem(usual);
  }
  expect(linkFor("note")).toBe("/notes/n1?new=");
  cleanup();
  expect(linkFor("journal entry")).toBe("/journal/j1?new=2026-12-25");
  cleanup();
  expect(linkFor("note", [{ id: "n1" }])).toBe("/notes/n1");
});

it("says nothing if the browser blocks its storage", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  expect(linkFor("note", [{ id: "old" }])).toBeNull();
});
