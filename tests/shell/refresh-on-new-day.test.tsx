// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const probe = vi.fn();

beforeEach(() => {
  // 11 PM on March 10 in New York, which is already March 11 in UTC.
  vi.useFakeTimers({ now: new Date("2027-03-11T04:00:00Z") });
  router.refresh.mockReset();
  probe.mockReset().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", probe);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const page = (day = "2027-03-10") => (
  <>
    <RefreshOnNewDay day={day} timeZone="America/New_York" />
    <input aria-label="Title" />
  </>
);

it("refreshes once after midnight in the saved timezone", async () => {
  const { rerender } = render(page());
  await pass(59 * MINUTE);
  expect(router.refresh).not.toHaveBeenCalled();

  await pass(2 * MINUTE);
  expect(router.refresh).toHaveBeenCalledTimes(1);

  rerender(page("2027-03-11"));
  await pass(23 * HOUR + 58 * MINUTE);
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await pass(2 * MINUTE);
  expect(router.refresh).toHaveBeenCalledTimes(2);
});

it("does not go on when the server still says yesterday, as with a wrong clock", async () => {
  render(page());
  await pass(6 * HOUR);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("waits until the student has finished typing", async () => {
  render(page());
  screen.getByLabelText("Title").focus();
  await pass(3 * HOUR);
  expect(router.refresh).not.toHaveBeenCalled();

  screen.getByLabelText("Title").blur();
  await pass(MINUTE);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it.each([
  ["the computer is online again", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["the server has recovered", async () => new Response(null, { status: 503 })],
])("waits until %s, because a failed refresh loses the page", async (_name, answer) => {
  probe.mockImplementation(answer);
  render(page());
  await pass(3 * HOUR);
  expect(router.refresh).not.toHaveBeenCalled();

  probe.mockResolvedValue(new Response());
  await pass(MINUTE);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
