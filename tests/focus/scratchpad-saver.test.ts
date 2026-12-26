import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createScratchpadSaver, type SaveState, type ScratchpadAnswer } from "@/lib/focus/scratchpad-saver";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** An saver whose saves stay pending until the test answers them. */
function setUp() {
  const sent: string[] = [];
  const states: SaveState[] = [];
  const answers: { resolve: (answer: ScratchpadAnswer) => void; reject: () => void }[] = [];
  const saver = createScratchpadSaver({
    save: (text) => {
      sent.push(text);
      return new Promise((resolve, reject) => answers.push({ resolve, reject }));
    },
    onState: (state) => states.push(state),
  });
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  return { ...saver, sent, states, answers, wait };
}

describe("createScratchpadSaver", () => {
  it("saves once, after typing stops", async () => {
    const { change, sent, states, answers, wait } = setUp();
    change("a");
    await wait(500);
    change("ab");
    await wait(799);
    expect(sent).toEqual([]);
    await wait(1);
    expect(sent).toEqual(["ab"]);

    answers[0].resolve("saved");
    await wait(0);
    expect(states.at(-1)).toBe("saved");
  });

  it("never sends older text after newer text, even when a slow save fails", async () => {
    const { change, flush, sent, states, answers, wait } = setUp();
    change("old");
    await wait(800);
    change("new");
    await wait(800);
    void flush();
    expect(sent).toEqual(["old"]);

    answers[0].reject();
    await wait(0);
    expect(states.at(-1)).toBe("retrying");
    await wait(5_000);
    answers[1].resolve("saved");
    await wait(60_000);
    expect(sent).toEqual(["old", "new"]);
    expect(states.at(-1)).toBe("saved");
  });

  it("retries the same text until it is saved", async () => {
    const { change, sent, answers, wait } = setUp();
    change("a");
    await wait(800);
    answers[0].reject();
    await wait(5_000);
    answers[1].reject();
    await wait(5_000);
    expect(sent).toEqual(["a", "a", "a"]);
  });

  it("saves at once on flush, and only if something changed", async () => {
    const { change, flush, sent, answers, wait } = setUp();
    void flush();
    change("a");
    void flush();
    answers[0].resolve("saved");
    await wait(60_000);
    void flush();
    expect(sent).toEqual(["a"]);
  });

  it("stops when the session has ended", async () => {
    const { change, sent, states, answers, wait } = setUp();
    change("a");
    await wait(800);
    change("ab");
    answers[0].resolve("ended");
    await wait(60_000);
    expect(states.at(-1)).toBe("ended");
    expect(sent).toEqual(["a"]);
  });

  it("keeps the text while the student is signed out, and saves it once they are back", async () => {
    const { change, sent, states, answers, wait } = setUp();
    change("a");
    await wait(800);
    answers[0].resolve("signed-out");
    await wait(0);
    expect(states.at(-1)).toBe("signed-out");
    await wait(5_000);
    answers[1].resolve("saved");
    await wait(60_000);
    expect(sent).toEqual(["a", "a"]);
    expect(states.at(-1)).toBe("saved");
  });

  it("tries once more when stopped, and does not retry", async () => {
    const { change, stop, sent, answers, wait } = setUp();
    change("a");
    await wait(800);
    answers[0].reject();
    await wait(0);
    void stop();
    expect(sent).toEqual(["a", "a"]);
    answers[1].reject();
    await wait(60_000);
    expect(sent).toEqual(["a", "a"]);
  });

  it("does not retry a save that was on its way when stopped", async () => {
    const { change, stop, sent, answers, wait } = setUp();
    change("a");
    await wait(800);
    void stop();
    answers[0].reject();
    await wait(60_000);
    expect(sent).toEqual(["a"]);
  });

  it("still sends text typed during the last save, once", async () => {
    const { change, stop, sent, answers, wait } = setUp();
    change("a");
    await wait(800);
    change("ab");
    void stop();
    answers[0].reject();
    await wait(0);
    expect(sent).toEqual(["a", "ab"]);
    answers[1].reject();
    await wait(60_000);
    expect(sent).toEqual(["a", "ab"]);
  });

  it("saves the text that failed, and retries again, after it starts again", async () => {
    const { change, start, stop, sent, answers, wait } = setUp();
    change("a");
    void stop();
    answers[0].reject();
    await wait(60_000);
    void start();
    expect(sent).toEqual(["a", "a"]);
    answers[1].reject();
    await wait(5_000);
    expect(sent).toEqual(["a", "a", "a"]);
  });
});
