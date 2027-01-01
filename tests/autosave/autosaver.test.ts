import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Autosaver, SAVE_DELAY_MS } from "@/lib/autosave/autosaver";
import { backupPlaces } from "@/lib/autosave/backup-key";
import type { SaveAnswer } from "@/lib/autosave/types";

const KEY = "draft:1";
const BESIDE = backupPlaces(KEY)[1];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function fakeStorage(entries: Record<string, string> = {}) {
  const items = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

const backupOf = (version: number, draft: unknown) => ({
  [KEY]: JSON.stringify({ version, draft }),
});

/** Each save waits in `calls` until the test answers it. */
function setup({ version = 1, draft = "", storage = fakeStorage() } = {}) {
  const calls: {
    version: number;
    draft: string;
    answer: (answer: SaveAnswer<string>) => Promise<void>;
    fail: () => Promise<void>;
  }[] = [];
  const settle = () => vi.advanceTimersByTimeAsync(0);

  const onSaved = vi.fn();
  const saver = new Autosaver<string>({
    onSaved,
    initial: { version, draft },
    storageKey: KEY,
    owner: "ada",
    day: "2026-12-31",
    session: "s1",
    storage,
    parseDraft: (value) => (typeof value === "string" ? value : null),
    isSame: (a, b) => a === b,
    save: (baseVersion, sent) =>
      new Promise((resolve, reject) => {
        calls.push({
          version: baseVersion,
          draft: sent,
          answer: async (answer) => (resolve(answer), void (await settle())),
          fail: async () => (reject(new Error("offline")), void (await settle())),
        });
      }),
  });
  return { saver, calls, storage, onSaved };
}

const pause = (ms = SAVE_DELAY_MS) => vi.advanceTimersByTimeAsync(ms);
/** Whose it is, its day and its focus session are in every backup, so they are checked here. */
const readBackup = (storage: ReturnType<typeof fakeStorage>) => {
  const backup = JSON.parse(storage.getItem(KEY) ?? "null");
  if (backup === null || !("owner" in backup)) return backup;
  const { owner, day, session, ...rest } = backup;
  expect({ owner, day, session }).toEqual({ owner: "ada", day: "2026-12-31", session: "s1" });
  return rest;
};

describe("typing", () => {
  it("backs up every change at once and saves once after the pause", async () => {
    const { saver, calls, storage } = setup();
    saver.start();

    saver.change("a");
    expect(readBackup(storage)).toEqual({ version: 1, draft: "a" });
    await pause(SAVE_DELAY_MS - 1);
    saver.change("ab");
    await pause(SAVE_DELAY_MS - 1);
    expect(calls).toHaveLength(0);
    expect(saver.getState().status).toBe("saving");

    await pause(1);
    expect(calls).toMatchObject([{ version: 1, draft: "ab" }]);
    await calls[0].answer({ status: "saved", version: 2 });

    expect(saver.getState().status).toBe("saved");
    expect(readBackup(storage)).toBeNull();
  });

  it("never has two saves running, and bases the next one on the new version", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("a");
    await pause();
    saver.change("ab");
    await pause();
    expect(calls).toHaveLength(1);

    await calls[0].answer({ status: "saved", version: 2 });

    expect(calls[1]).toMatchObject({ version: 2, draft: "ab" });
    expect(readBackup(storage)).toEqual({ version: 2, draft: "ab" });
    expect(saver.getState().status).toBe("saving");
    await calls[1].answer({ status: "saved", version: 3 });
    expect(saver.getState().status).toBe("saved");
  });
});

describe("when a save fails", () => {
  it("keeps the backup and tries again after 2, 4, 8, 16 and then every 30 seconds", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("a");
    await pause();

    for (const [i, seconds] of [2, 4, 8, 16, 30, 30].entries()) {
      await calls[i].fail();
      expect(saver.getState().status).toBe("retrying");
      await pause(seconds * 1000 - 1);
      expect(calls).toHaveLength(i + 1);
      await pause(1);
      expect(calls).toHaveLength(i + 2);
    }
    expect(readBackup(storage)).toEqual({ version: 1, draft: "a" });

    await calls[6].answer({ status: "saved", version: 2 });
    expect(saver.getState().status).toBe("saved");
  });

  it("does not mistake its own save for someone else's when the answer was lost", async () => {
    const { saver, calls } = setup();
    saver.start();
    saver.change("a");
    await pause();
    await calls[0].fail();
    saver.change("ab");
    await pause();

    // The first save did reach the server.
    await calls[1].answer({ status: "conflict", version: 2, draft: "a" });

    expect(calls[2]).toMatchObject({ version: 2, draft: "ab" });
  });

  it.each(["signed-out", "rejected"] as const)("waits for the next change when %s", async (status) => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("a");
    await pause();
    await calls[0].answer({ status });
    expect(saver.getState().status).toBe(status);
    await pause(60_000);
    expect(calls).toHaveLength(1);
    expect(readBackup(storage)).toEqual({ version: 1, draft: "a" });

    saver.change("ab");
    await pause();
    expect(calls).toHaveLength(2);
  });

  it("remembers a lost answer through more failed tries", async () => {
    const { saver, calls } = setup();
    saver.start();
    for (const [i, draft] of ["a", "ab", "abc"].entries()) {
      saver.change(draft);
      await pause();
      if (i < 2) await calls[i].fail();
    }

    // The first save reached the server, the second did not.
    await calls[2].answer({ status: "conflict", version: 2, draft: "a" });

    expect(calls[3]).toMatchObject({ version: 2, draft: "abc" });
  });

  it("sends a change that was made while the refused draft was on its way", async () => {
    const { saver, calls } = setup();
    saver.start();
    saver.change("too long");
    await pause();
    saver.change("short");
    await pause();
    expect(calls).toHaveLength(1);

    await calls[0].answer({ status: "rejected" });

    expect(calls[1]).toMatchObject({ version: 1, draft: "short" });
  });

  it("says so when the browser cannot keep a backup", async () => {
    const storage = fakeStorage();
    storage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    const { saver, calls } = setup({ storage });
    saver.start();
    saver.change("a");
    expect(saver.getState().hasBackup).toBe(false);
    await pause();
    expect(calls).toHaveLength(1);
  });
});

describe("a newer version on the server", () => {
  async function inConflict() {
    const test = setup();
    test.saver.start();
    test.saver.change("mine");
    await pause();
    await test.calls[0].answer({ status: "conflict", version: 5, draft: "theirs" });
    return test;
  }

  it("stops saving and keeps both texts until the student chooses", async () => {
    const { saver, calls, storage } = await inConflict();
    saver.change("mine, longer");
    await pause(60_000);

    expect(calls).toHaveLength(1);
    expect(saver.getState()).toMatchObject({
      status: "conflict",
      draft: "mine, longer",
      theirs: { version: 5, draft: "theirs" },
    });
    expect(readBackup(storage).draft).toBe("mine, longer");
  });

  it("saves over the version the student has seen when they keep their own", async () => {
    const { saver, calls } = await inConflict();
    saver.resolve("mine");
    expect(calls[1]).toMatchObject({ version: 5, draft: "mine" });
  });

  it("takes the server's text when they choose that", async () => {
    const { saver, calls, storage } = await inConflict();
    saver.resolve("theirs");

    expect(saver.getState()).toMatchObject({ draft: "theirs", status: "saved", theirs: null });
    expect(readBackup(storage)).toBeNull();
    saver.change("theirs, edited");
    await pause();
    expect(calls[1].version).toBe(5);
  });

  it("stops for good when the text was deleted, and keeps the backup", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("a");
    await pause();
    await calls[0].answer({ status: "missing" });
    saver.change("ab");
    await pause(60_000);

    expect(calls).toHaveLength(1);
    expect(readBackup(storage).draft).toBe("ab");
  });
});

describe("opening", () => {
  it("restores and saves text that never reached the server", () => {
    const { saver, calls } = setup({ draft: "old", storage: fakeStorage(backupOf(1, "newer")) });
    saver.start();

    expect(saver.getState()).toMatchObject({ draft: "newer", status: "saving" });
    expect(calls).toMatchObject([{ version: 1, draft: "newer" }]);
  });

  it("restores a text that was cleared", () => {
    const { saver, calls } = setup({ draft: "old", storage: fakeStorage(backupOf(1, "")) });
    saver.start();

    expect(saver.getState().draft).toBe("");
    expect(calls).toMatchObject([{ version: 1, draft: "" }]);
  });

  it("asks when the server has moved on since the backup", () => {
    const { saver, calls } = setup({
      version: 3,
      draft: "server",
      storage: fakeStorage(backupOf(1, "local")),
    });
    saver.start();

    expect(calls).toHaveLength(0);
    expect(saver.getState()).toMatchObject({
      draft: "local",
      status: "conflict",
      theirs: { version: 3, draft: "server" },
    });
  });

  it("removes a backup that the server already has", () => {
    const storage = fakeStorage(backupOf(1, "same"));
    const { saver, calls } = setup({ version: 2, draft: "same", storage });
    saver.start();

    expect(saver.getState().status).toBe("saved");
    expect(calls).toHaveLength(0);
    expect(readBackup(storage)).toBeNull();
  });

  it.each(["{", "null", '{"version":1}', '{"version":"1","draft":"x"}', '{"version":1,"draft":{}}'])(
    "ignores the unusable backup %s",
    (value) => {
      const { saver } = setup({ draft: "server", storage: fakeStorage({ [KEY]: value }) });
      saver.start();
      expect(saver.getState()).toMatchObject({ draft: "server", status: "saved" });
    },
  );

  it("takes newer text from a reload only when there are no own changes", async () => {
    const { saver } = setup({ version: 2, draft: "old" });
    saver.start();
    saver.receive({ version: 1, draft: "older" });
    expect(saver.getState().draft).toBe("old");
    saver.receive({ version: 3, draft: "new" });
    expect(saver.getState().draft).toBe("new");

    saver.change("typing");
    saver.receive({ version: 4, draft: "newest" });
    expect(saver.getState().draft).toBe("typing");
  });
});

describe("leaving", () => {
  it("saves at once, and stops retrying until the editor comes back", async () => {
    const { saver, calls } = setup();
    saver.start();
    saver.change("a");
    saver.stop();
    expect(calls).toHaveLength(1);

    await calls[0].fail();
    await pause(60_000);
    expect(calls).toHaveLength(1);

    saver.start();
    expect(calls).toHaveLength(2);
  });

  it("still reports a save that ends after the editor has gone", async () => {
    const { saver, calls, onSaved } = setup();
    saver.start();
    saver.change("a");
    saver.stop();
    expect(onSaved).not.toHaveBeenCalled();
    await calls[0].answer({ status: "saved", version: 2 });

    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("saves nothing more and keeps no backup of a text that was deleted here", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("a");
    await saver.delete(async () => {});
    saver.stop();
    await pause(60_000);

    expect(calls).toHaveLength(0);
    expect(readBackup(storage)).toBeNull();
  });

  it.each(["saved", "lost"])("ignores an answer that arrives after deleting (%s)", async (kind) => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("a");
    await pause();
    saver.change("ab");
    // The save could still create the text on the server, so deleting has to come after it.
    const onServer = vi.fn(async () => {});
    const deleted = saver.delete(onServer);
    await pause(0);
    expect(onServer).not.toHaveBeenCalled();
    await (kind === "saved" ? calls[0].answer({ status: "saved", version: 2 }) : calls[0].fail());
    await deleted;
    expect(onServer).toHaveBeenCalledOnce();
    await pause(60_000);

    expect(calls).toHaveLength(1);
    expect(readBackup(storage)).toBeNull();
    expect(saver.getState().status).toBe("missing");
  });

  it("saves nothing while the server deletes, and goes on if that fails", async () => {
    const { saver, calls, storage } = setup({ version: 0 });
    saver.start();
    saver.change("a");
    let fail = () => {};
    const deleted = saver.delete(() => new Promise((_, reject) => (fail = () => reject(new Error("offline")))));
    saver.change("ab");
    await pause(60_000);
    expect(calls).toHaveLength(0);

    fail();
    await expect(deleted).rejects.toThrow("offline");
    expect(calls).toMatchObject([{ version: 0, draft: "ab" }]);
    expect(readBackup(storage)).toEqual({ version: 0, draft: "ab" });
  });

  it("goes on after Undo, with what the server never got", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("a");
    await pause();
    await calls[0].answer({ status: "saved", version: 2 });
    saver.change("ab");
    const { hasUnsaved, putBack } = await saver.delete(async () => {});
    saver.stop();
    expect(hasUnsaved).toBe(true);
    expect(readBackup(storage)).toBeNull();

    putBack();
    expect(readBackup(storage)).toEqual({ version: 2, draft: "ab" });
    await pause(60_000);
    expect(calls).toHaveLength(1);
    // The page that Next.js kept is opened again.
    saver.start();
    expect(calls[1]).toMatchObject({ version: 2, draft: "ab" });
    await calls[1].answer({ status: "saved", version: 3 });
    expect(saver.getState()).toMatchObject({ status: "saved", draft: "ab" });
  });

  it("has nothing for Undo to put back if everything was saved, and can be typed in again", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    const { hasUnsaved, putBack } = await saver.delete(async () => {});
    putBack();
    expect(hasUnsaved).toBe(false);
    expect(readBackup(storage)).toBeNull();
    expect(saver.getState().status).toBe("saved");
    saver.change("a");
    await pause();
    expect(calls).toMatchObject([{ version: 1, draft: "a" }]);
  });

  it("doesn't overwrite the text of another tab on Undo, and saves its own instead", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("mine");
    const { putBack } = await saver.delete(async () => {});
    saver.stop();
    const theirs = JSON.stringify({ version: 1, draft: "typed in the other tab" });
    storage.setItem(KEY, theirs);

    putBack();
    expect(storage.getItem(KEY)).toBe(theirs);
    expect(calls).toMatchObject([{ version: 1, draft: "mine" }]);
    await calls[0].answer({ status: "saved", version: 2 });
    expect(storage.getItem(KEY)).toBe(theirs);
    expect(storage.getItem(BESIDE)).toBeNull();
  });

  it.each(["no answer", "conflict", "signed-out"] as const)(
    "keeps both texts if that save ends with %s, and asks about the second one after a reload",
    async (problem) => {
      const { saver, calls, storage } = setup();
      saver.start();
      saver.change("mine");
      const { putBack } = await saver.delete(async () => {});
      saver.stop();
      storage.setItem(KEY, JSON.stringify({ version: 1, draft: "theirs" }));
      putBack();
      if (problem === "no answer") await calls[0].fail();
      else if (problem === "conflict") await calls[0].answer({ status: "conflict", version: 2, draft: "newer" });
      else await calls[0].answer({ status: problem });
      expect(saver.getState().hasBackup).toBe(true);

      const reloaded = setup({ storage });
      reloaded.saver.start();
      expect(reloaded.calls).toMatchObject([{ version: 1, draft: "theirs" }]);
      await reloaded.calls[0].answer({ status: "saved", version: 3 });

      const again = setup({ version: 3, draft: "theirs", storage });
      again.saver.start();
      expect(again.saver.getState()).toMatchObject({
        status: "conflict",
        draft: "mine",
        theirs: { version: 3, draft: "theirs" },
      });
      again.saver.resolve("mine");
      await again.calls[0].answer({ status: "saved", version: 4 });
      expect(storage.getItem(KEY)).toBeNull();
      expect(storage.getItem(BESIDE)).toBeNull();
    },
  );

  it("never writes over the text of another tab, also when typing goes on before that save ends", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("mine");
    const { putBack } = await saver.delete(async () => {});
    saver.stop();
    const theirs = JSON.stringify({ version: 1, draft: "typed in the other tab" });
    storage.setItem(KEY, theirs);
    const beside = () => JSON.parse(storage.getItem(BESIDE) ?? "null");

    putBack();
    saver.start();
    saver.change("mine, longer");
    expect(beside()).toMatchObject({ version: 1, draft: "mine, longer" });
    await calls[0].answer({ status: "saved", version: 2 });
    expect(beside()).toMatchObject({ version: 2, draft: "mine, longer" });
    await pause();
    await calls[1].answer({ status: "conflict", version: 3, draft: "newer" });
    saver.resolve("mine");
    expect(beside()).toMatchObject({ version: 3, draft: "mine, longer" });
    await calls[2].answer({ status: "saved", version: 4 });
    expect(beside()).toBeNull();
    saver.change("more");
    expect(beside()).toMatchObject({ version: 4, draft: "more" });
    expect(storage.getItem(KEY)).toBe(theirs);
  });

  it("gives every tab with unsaved text its own place, and says so when there is none left", () => {
    const storage = fakeStorage();
    const savers = ["a", "b", "c", "d", "e"].map((text) => {
      const { saver } = setup({ storage });
      return { saver, text };
    });
    for (const { saver } of savers) saver.start();
    for (const { saver, text } of savers) saver.change(text);
    expect(backupPlaces(KEY).map((place) => JSON.parse(storage.getItem(place) ?? "null").draft)).toEqual(["a", "b", "c", "d"]);
    expect(savers.map(({ saver }) => saver.getState().hasBackup)).toEqual([true, true, true, true, false]);
  });

  it("doesn't show such a text to another student, whose own typing is still kept", async () => {
    const storage = fakeStorage();
    const theirs = JSON.stringify({ version: 1, draft: "private", owner: "grace" });
    storage.setItem(BESIDE, theirs);
    const { saver, calls } = setup({ storage });
    saver.start();
    expect(saver.getState()).toMatchObject({ status: "saved", draft: "" });
    saver.change("a");
    expect(readBackup(storage)).toEqual({ version: 1, draft: "a" });
    await pause();
    await calls[0].answer({ status: "saved", version: 2 });
    expect(storage.getItem(BESIDE)).toBe(theirs);
  });

  it.each([
    ["with text that wasn't saved", "a"],
    ["with everything saved", ""],
  ])("keeps what was typed between the delete and Undo, %s before", async (_, before) => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change(before);
    const { putBack } = await saver.delete(async () => {});
    saver.change("typed after the delete");
    putBack();
    expect(saver.getState()).toMatchObject({ status: "saving", draft: "typed after the delete" });
    expect(readBackup(storage)).toEqual({ version: 1, draft: "typed after the delete" });
    expect(calls).toMatchObject([{ version: 1, draft: "typed after the delete" }]);
    await calls[0].answer({ status: "saved", version: 2 });
    expect(saver.getState()).toMatchObject({ status: "saved", draft: "typed after the delete" });
    expect(readBackup(storage)).toBeNull();
  });

  it("still asks which version to keep after Undo, with what was typed after the delete", async () => {
    const { saver, calls } = setup();
    saver.start();
    saver.change("a");
    await pause();
    await calls[0].answer({ status: "conflict", version: 2, draft: "theirs" });
    const { putBack } = await saver.delete(async () => {});
    saver.change("ab");
    putBack();
    expect(saver.getState()).toMatchObject({ status: "conflict", draft: "ab", theirs: { version: 2, draft: "theirs" } });
    saver.resolve("mine");
    expect(calls[1]).toMatchObject({ version: 2, draft: "ab" });
  });

  it("saves again after Undo if it had already heard that the text is gone", async () => {
    const { saver, calls } = setup({ version: 2 });
    saver.start();
    saver.change("a");
    await saver.delete(() => Promise.reject(new Error("offline"))).catch(() => {});
    await calls[0].answer({ status: "missing" });
    const { putBack } = await saver.delete(async () => {});
    putBack();
    expect(calls[1]).toMatchObject({ version: 2, draft: "a" });
    await calls[1].answer({ status: "saved", version: 3 });
    expect(saver.getState()).toMatchObject({ status: "saved", draft: "a" });
  });

  it("tells a delete on this page from one somewhere else, until someone comes back or types", async () => {
    const { saver, calls } = setup();
    saver.start();
    await saver.delete(async () => {});
    expect(saver.getState()).toMatchObject({ status: "missing", isDeletedHere: true });
    saver.stop();
    saver.start();
    expect(saver.getState()).toMatchObject({ status: "missing", isDeletedHere: false });

    const typing = setup();
    typing.saver.start();
    await typing.saver.delete(async () => {});
    typing.saver.change("a");
    expect(typing.saver.getState()).toMatchObject({ status: "missing", isDeletedHere: false });
    expect(calls).toHaveLength(0);
  });

  it("does not remove a backup that another tab has written since", async () => {
    const { saver, calls, storage } = setup();
    saver.start();
    saver.change("a");
    await pause();
    storage.setItem(KEY, JSON.stringify({ version: 1, draft: "other tab" }));
    await calls[0].answer({ status: "saved", version: 2 });

    expect(readBackup(storage).draft).toBe("other tab");
  });
});

describe("a new text that the server doesn't have", () => {
  it("is created by the first save, and only then", async () => {
    const { saver, calls } = setup({ version: 0 });
    saver.start();
    saver.stop();
    await pause(60_000);
    expect(calls).toHaveLength(0);

    saver.start();
    saver.change("a");
    await pause();
    expect(calls).toMatchObject([{ version: 0, draft: "a" }]);
    await calls[0].answer({ status: "saved", version: 2 });
    saver.change("ab");
    await pause();
    expect(calls[1]).toMatchObject({ version: 2, draft: "ab" });
  });

  it("isn't created if what was typed is gone again before the first save", async () => {
    const { saver, calls, storage } = setup({ version: 0 });
    saver.start();
    saver.change("a");
    saver.change("");
    await pause(60_000);
    expect(calls).toHaveLength(0);
    expect(saver.getState().status).toBe("saved");
    expect(readBackup(storage)).toBeNull();
  });

  it("is emptied if the server may have it after all", async () => {
    const { saver, calls } = setup({ version: 0 });
    saver.start();
    saver.change("a");
    await pause();
    saver.change("");
    await calls[0].fail();
    await pause();
    expect(calls[1]).toMatchObject({ version: 0, draft: "" });
    await calls[1].answer({ status: "conflict", version: 2, draft: "a" });
    expect(calls[2]).toMatchObject({ version: 2, draft: "" });
  });

  it("stays in the browser if there is no room, and is tried again", async () => {
    const { saver, calls, storage } = setup({ version: 0 });
    saver.start();
    saver.change("a");
    await pause();
    await calls[0].answer({ status: "full" });
    await pause(60_000);
    expect(calls).toHaveLength(1);
    expect(saver.getState()).toMatchObject({ status: "full", draft: "a", hasBackup: true });
    expect(readBackup(storage)).toEqual({ version: 0, draft: "a" });
    saver.flush();
    expect(calls[1]).toMatchObject({ version: 0, draft: "a" });
  });

  it("is sent again after a reload", async () => {
    const { calls, saver } = setup({ version: 0, storage: fakeStorage(backupOf(0, "typed offline")) });
    saver.start();
    expect(calls).toMatchObject([{ version: 0, draft: "typed offline" }]);
  });
});

it("neither shows nor overwrites the text of another student in the same browser", async () => {
  const theirs = JSON.stringify({ version: 0, draft: "private", owner: "bob" });
  const { saver, calls, storage } = setup({ version: 0, storage: fakeStorage({ [KEY]: theirs }) });
  saver.start();
  await pause(60_000);
  expect(calls).toHaveLength(0);
  expect(saver.getState().draft).toBe("");

  saver.change("mine");
  expect(saver.getState().hasBackup).toBe(false);
  await pause();
  await calls[0].answer({ status: "saved", version: 2 });
  expect(storage.getItem(KEY)).toBe(theirs);
});
