// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { saveScratchpad } from "@/app/(app)/focus/actions";
import { useScratchpad } from "@/app/(app)/focus/use-scratchpad";

vi.mock("@/app/(app)/focus/actions", () => ({ saveScratchpad: vi.fn() }));

beforeEach(() => void vi.useFakeTimers());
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
