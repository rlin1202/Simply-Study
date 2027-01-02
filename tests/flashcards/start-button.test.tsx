// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";

import { StartButton } from "@/app/(app)/flashcards/quizzes/start-button";

const { start, push } = vi.hoisted(() => ({ start: vi.fn(), push: vi.fn() }));
vi.mock("@/app/(app)/flashcards/quizzes/attempt-actions", () => ({ startAttemptAction: start }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push }) }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const page = (mode: "visible" | "hidden") => (
  <Activity mode={mode}>
    <StartButton quizId="quiz" label="Start quiz" />
  </Activity>
);
const button = () => screen.getByRole("button", { name: "Start quiz" });

it("says that the quiz didn't start, and can be pressed again", async () => {
  start.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ ok: true, data: { attemptId: "attempt" } });
  render(page("visible"));
  await userEvent.click(button());
  expect(screen.getByRole("alert").textContent).toContain("The quiz didn't start. Check your connection");
  expect(document.activeElement).toBe(button());
  await userEvent.click(button());
  expect(screen.queryByRole("alert")).toBeNull();
  expect(push).toHaveBeenCalledExactlyOnceWith("/flashcards/quizzes/quiz/attempts/attempt");
});

it("doesn't pull back a student who has gone to another page", async () => {
  const { promise, resolve } = Promise.withResolvers();
  start.mockReturnValue(promise);
  const { rerender } = render(page("visible"));
  await userEvent.click(button());
  rerender(page("hidden"));
  await act(async () => resolve({ ok: true, data: { attemptId: "attempt" } }));
  expect(push).not.toHaveBeenCalled();
});

it("says it where the student is now when the quiz didn't start", async () => {
  const { promise, reject } = Promise.withResolvers();
  start.mockReturnValue(promise);
  const said = vi.spyOn(toast, "error");
  const { rerender } = render(page("visible"));
  await userEvent.click(button());
  rerender(page("hidden"));
  await act(async () => reject(new TypeError("Failed to fetch")));
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("The quiz didn't start."));
  rerender(page("visible"));
  expect(screen.queryByRole("alert")).toBeNull();
});
