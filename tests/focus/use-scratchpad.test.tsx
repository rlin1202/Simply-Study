// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { saveScratchpad } from "@/app/(app)/focus/actions";
import { useScratchpad } from "@/app/(app)/focus/use-scratchpad";
import { createScratchpadBackup } from "@/lib/focus/scratchpad-backup";

vi.mock("@/app/(app)/focus/actions", () => ({ saveScratchpad: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

it("stops retrying when the panel leaves the screen", async () => {
  const save = vi.mocked(saveScratchpad).mockRejectedValue(new Error("offline"));
  const { result, unmount } = renderHook(() => useScratchpad("session", ""));
  act(() => result.current.setText("mean = 4.2"));
  await act(() => vi.advanceTimersByTimeAsync(800));
  expect(result.current.state).toBe("retrying");

  // One last try on the way out. A later one could overwrite newer text from another tab.
  unmount();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(save).toHaveBeenCalledTimes(2);
});

it("says that the app was updated and keeps the text", async () => {
  vi.mocked(saveScratchpad).mockReset().mockRejectedValue(new UnrecognizedActionError("gone"));
  const { result } = renderHook(() => useScratchpad("session", ""));
  act(() => result.current.setText("mean = 4.2"));
  await act(() => vi.advanceTimersByTimeAsync(800));
  expect(result.current.state).toBe("app-updated");
  expect(result.current.text).toBe("mean = 4.2");
});

it("brings back what was typed before the tab was closed without a connection, and saves it", async () => {
  const save = vi.mocked(saveScratchpad).mockReset().mockRejectedValue(new Error("offline"));
  const first = renderHook(() => useScratchpad("session", "mean"));
  act(() => first.result.current.setText("mean = 4.2"));
  first.unmount();

  save.mockReset().mockResolvedValue("saved");
  const { result } = renderHook(() => useScratchpad("session", "mean"));
  await act(() => vi.advanceTimersByTimeAsync(800));
  expect(result.current).toMatchObject({ text: "mean = 4.2", isRestored: true, state: "saved" });
  expect(save).toHaveBeenCalledExactlyOnceWith("session", "mean = 4.2");
  expect(localStorage).toHaveLength(0);
});

it("keeps both texts when they are too long together, and saves once one is shorter", async () => {
  const save = vi.mocked(saveScratchpad).mockReset().mockResolvedValue("saved");
  const long = (letter: string) => letter.repeat(60_000);
  createScratchpadBackup("session", "").write(long("a"));
  const { result } = renderHook(() => useScratchpad("session", long("b")));
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(result.current.state).toBe("too-long");
  expect(result.current.text).toBe(`${long("b")}\n\n${long("a")}`);
  expect(save).not.toHaveBeenCalled();

  act(() => result.current.setText("short"));
  await act(() => vi.advanceTimersByTimeAsync(800));
  expect(result.current.state).toBe("saved");
});

it("forgets the text once the session is over", async () => {
  vi.mocked(saveScratchpad).mockReset().mockResolvedValue("ended");
  const { result } = renderHook(() => useScratchpad("session", ""));
  act(() => result.current.setText("mean = 4.2"));
  expect(localStorage).toHaveLength(1);
  await act(() => vi.advanceTimersByTimeAsync(800));
  expect(localStorage).toHaveLength(0);
});
