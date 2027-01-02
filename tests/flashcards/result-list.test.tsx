// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";

import { ResultList } from "@/app/(app)/flashcards/quizzes/[quizId]/result-list";

const remove = vi.hoisted(() => vi.fn());
vi.mock("@/app/(app)/flashcards/quizzes/attempt-actions", () => ({ deleteAttemptAction: remove }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const result = (n: number) => ({ id: `id-${n}`, when: `Jan ${n}, 2027, 9:00 AM`, correctCount: 199, questionCount: 200 });
const view = (...days: number[]) => (
  <>
    <button id="start">Start quiz</button>
    <ResultList quizId="quiz" results={days.map(result)} buttons={["start"]} />
  </>
);
const links = () => screen.getAllByRole("link").map((link) => link.textContent);

it("shows the newest five, and then all of them with the focus on the first new one", async () => {
  render(view(7, 6, 5, 4, 3, 2, 1));
  expect(links()).toHaveLength(5);
  expect(links()[0]).toBe("199 of 200 right (99%) Jan 7, 2027, 9:00 AM");
  await userEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(links()).toHaveLength(7);
  expect(document.activeElement?.getAttribute("href")).toBe("/flashcards/quizzes/quiz/attempts/id-2");
});

it("says so on the page when the student has left and the delete fails", async () => {
  const { promise, reject } = Promise.withResolvers<never>();
  remove.mockReturnValue(promise);
  const message = vi.spyOn(toast, "error");
  const { unmount } = render(view(1));
  await userEvent.click(screen.getByRole("button", { name: /^Delete/ }));
  await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
  unmount();
  reject(new TypeError("Failed to fetch"));
  await waitFor(() => expect(message).toHaveBeenCalledWith(expect.stringContaining("The result wasn't deleted.")));
});

it("doesn't jump again when Next.js shows the page a second time", async () => {
  const page = (mode: "visible" | "hidden") => <Activity mode={mode}>{view(7, 6, 5, 4, 3, 2, 1)}</Activity>;
  const { rerender } = render(page("visible"));
  await userEvent.click(screen.getByRole("button", { name: "Show all" }));
  (document.activeElement as HTMLElement).blur();
  rerender(page("hidden"));
  rerender(page("visible"));
  expect(links()).toHaveLength(7);
  expect(document.activeElement).toBe(document.body);
});

it("asks before deleting, says at the result when that fails, and keeps a place for the focus", async () => {
  // jsdom has no layout, and focusFirst skips what has no offsetParent.
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  const { rerender } = render(view(2, 1));
  const press = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Delete the result from Jan 1, 2027, 9:00 AM, 199 of 200 right" }));
    expect(remove).not.toHaveBeenCalledWith("id-2");
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
  };
  remove.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await press();
  const row = screen.getAllByRole("listitem")[1];
  expect((await within(row).findByRole("alert")).textContent).toContain("The result wasn't deleted.");
  remove.mockResolvedValue({ ok: true });
  await press();
  expect(remove).toHaveBeenLastCalledWith("id-1");
  expect(screen.queryByRole("alert")).toBeNull();
  rerender(view(2));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Delete/ }));
  rerender(view());
  expect(screen.queryByText("Your results")).toBeNull();
  expect(document.activeElement).toBe(screen.getByText("Start quiz"));
});
