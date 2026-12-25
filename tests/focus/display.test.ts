import { describe, expect, it } from "vitest";

import { announcement, formatRemaining } from "@/lib/focus/display";

import { minutes } from "./helpers";

describe("formatRemaining", () => {
  it.each([
    [minutes(90), "90:00"],
    [minutes(25) - 1, "25:00"],
    [minutes(5), "05:00"],
    [1, "00:01"],
    [0, "00:00"],
  ])("shows %i ms as %s", (ms, text) => {
    expect(formatRemaining(ms)).toBe(text);
  });
});

describe("announcement", () => {
  it("changes only at five minutes and one minute", () => {
    const started = { label: "Work phase started", remainingMs: minutes(25) };
    const spoken: string[] = [];
    for (let left = minutes(25); left >= 0; left -= 1000) {
      const text = announcement(started, left);
      if (text !== spoken.at(-1)) spoken.push(text);
    }
    expect(spoken).toEqual(["Work phase started", "5 minutes left", "1 minute left"]);
  });

  it("does not repeat a milestone that passed before the event", () => {
    const resumed = { label: "Timer resumed", remainingMs: minutes(3) };
    expect(announcement(resumed, minutes(3))).toBe("Timer resumed");
    expect(announcement(resumed, minutes(2))).toBe("Timer resumed");
    expect(announcement(resumed, minutes(1))).toBe("1 minute left");
  });
});
