import { describe, expect, it, vi } from "vitest";

import { createActivityLog } from "@/lib/focus/activity";

import { minutes } from "./helpers";

function setUp() {
  const report = vi.fn(async () => {});
  return { report, ...createActivityLog(0, report) };
}

describe("createActivityLog", () => {
  it("reports at most every five minutes", () => {
    const { report, seen } = setUp();
    for (let second = 0; second < 12 * 60; second += 1) seen(second * 1000);
    expect(report).toHaveBeenCalledTimes(2);
  });

  it("tries again after a minute when a report fails, not with every key", async () => {
    const { report, seen } = setUp();
    report.mockRejectedValueOnce(new Error("offline"));
    seen(minutes(6));
    await Promise.resolve();
    await Promise.resolve();
    seen(minutes(6) + 1);
    expect(report).toHaveBeenCalledTimes(1);
    seen(minutes(7));
    expect(report).toHaveBeenCalledTimes(2);
  });

  it("remembers a long silence although the press that ends it is an activity", () => {
    const { report, seen, awaySince } = setUp();
    seen(minutes(4));
    seen(minutes(60));
    expect(awaySince(minutes(60))).toBe(minutes(4));
    // Scrolling first changes nothing. The server isn't told either, or a reload would forget it.
    seen(minutes(62));
    expect(awaySince(minutes(62))).toBe(minutes(4));
    expect(report).not.toHaveBeenCalled();
  });

  it("forgets the silence once the student works again", () => {
    const { report, seen, awaySince } = setUp();
    seen(minutes(60));
    seen(minutes(65));
    expect(awaySince(minutes(66))).toBeNull();
    expect(report).toHaveBeenCalledOnce();
  });

  it("doesn't ask after a short silence, and counts one that no activity has ended", () => {
    const { seen, awaySince } = setUp();
    seen(minutes(15));
    expect(awaySince(minutes(30))).toBeNull();
    expect(awaySince(minutes(31))).toBe(minutes(15));
  });

  it("still knows the silence after the student was asked about it and went on", () => {
    const { report, seen, wentOn, awaySince } = setUp();
    seen(minutes(4));
    seen(minutes(60));
    // They wrote for 20 minutes before they closed the dialog.
    wentOn(minutes(80));
    seen(minutes(81));
    expect(awaySince(minutes(82))).toBe(minutes(4));
    expect(report).not.toHaveBeenCalled();

    seen(minutes(86));
    expect(awaySince(minutes(86))).toBeNull();
    expect(report).toHaveBeenCalledOnce();
  });

  it.each([
    { name: "moves the start of a silence", time: 30, since: minutes(30) },
    { name: "ends a silence that was short", time: 50, since: null },
    { name: "changes nothing if it is older", time: 2, since: minutes(4) },
  ])("$name when the server knows of an activity", ({ time, since }) => {
    const { seen, noted, awaySince } = setUp();
    seen(minutes(4));
    seen(minutes(60));
    noted(minutes(time));
    expect(awaySince(minutes(61))).toBe(since);
  });
});
