// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AttemptScreen } from "@/app/(app)/flashcards/quizzes/[quizId]/attempts/[attemptId]/attempt-screen";
import type { Attempt } from "@/db/queries/quiz-attempts";
import type { AttemptQuestion } from "@/lib/flashcards/attempt";

const actions = vi.hoisted(() => ({ answer: vi.fn(), finish: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/flashcards/quizzes/attempt-actions", () => ({
  answerQuestionAction: actions.answer,
  finishAttemptAction: actions.finish,
  startAttemptAction: vi.fn(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: actions.refresh, push: vi.fn() }),
}));
vi.mock("@/components/shell/app-page", () => ({ AppPage: ({ children }: { children: React.ReactNode }) => children }));
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

const open = (position: number): AttemptQuestion => ({
  position, kind: "choice", questionMd: `Ask ${position + 1}`, options: ["Yes", "No"], hasSeveral: false, answer: null, correct: null,
});
const graded = (question: AttemptQuestion, place = 0): AttemptQuestion => ({
  ...question, answer: { chosen: [place], isCorrect: place === 0 }, correct: [0],
});
const view = (questions: AttemptQuestion[], finished?: number) => (
  <AttemptScreen
    quiz={{ id: "quiz", title: "Midterm" } as never}
    attempt={{ id: "attempt", questions, finishedAt: finished === undefined ? null : new Date(), correctCount: finished ?? null } as Attempt}
  />
);
const saves = (question: AttemptQuestion) => ({ ok: true, data: { question } });
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const pick = (name: string) => userEvent.click(screen.getByRole("radio", { name }));
const focused = () => document.activeElement?.textContent;

it.each([
  ["is refused", () => actions.answer.mockResolvedValueOnce({ ok: false, error: "Too late." }), "Too late."],
  ["gets lost", () => actions.answer.mockRejectedValueOnce(new Error("offline")), "Check your connection and try again."],
])("an answer that %s stays chosen and can be sent again", async (_, fail, message) => {
  fail();
  render(view([open(0), open(1)]));
  await pick("No");
  await press("Check answer");
  expect(screen.getByRole("alert").textContent).toContain(message);
  expect(screen.getByRole<HTMLInputElement>("radio", { name: "No" }).checked).toBe(true);
  expect(focused()).toBe("Check answer");
  actions.answer.mockResolvedValueOnce(saves(graded(open(0), 1)));
  await press("Check answer");
  expect(actions.answer).toHaveBeenLastCalledWith("attempt", 0, { chosen: [1] });
  expect(screen.getByText("Not correct")).toBeTruthy();
  expect(focused()).toBe("Next question");
});

it("what is clicked while an answer is on its way changes nothing", async () => {
  const { promise, resolve } = Promise.withResolvers();
  actions.answer.mockReturnValue(promise);
  render(view([open(0), open(1)]));
  await pick("No");
  await press("Check answer");
  await pick("Yes");
  await press("Check answer");
  await press("Skip");
  expect(screen.getByText("Ask 1")).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>("radio", { name: "No" }).checked).toBe(true);
  await act(async () => resolve(saves(graded(open(0), 1))));
  expect(actions.answer).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/another tab/)).toBeNull();
});

it("the last answer can be read before the result, also when the finished quiz arrives with it", async () => {
  actions.answer.mockResolvedValue(saves(graded(open(0), 1)));
  const { rerender } = render(view([open(0)]));
  await pick("No");
  await press("Check answer");
  rerender(view([graded(open(0), 1)], 0));
  expect(screen.getByText("Not correct")).toBeTruthy();
  expect(screen.queryByText("0 of 1 right")).toBeNull();
  await press("See your result");
  expect(focused()).toBe("0 of 1 right");
  expect(actions.refresh).not.toHaveBeenCalled();
});

it("a result that got lost is fetched", async () => {
  actions.answer.mockResolvedValue(saves(graded(open(0))));
  const { rerender } = render(view([open(0)]));
  await pick("Yes");
  await press("Check answer");
  await press("See your result");
  expect(actions.refresh).toHaveBeenCalledOnce();
  rerender(view([graded(open(0))], 1));
  expect(focused()).toBe("1 of 1 right");
});

it("skipped questions come back, and answered ones don't", async () => {
  actions.answer.mockResolvedValue(saves(graded(open(1))));
  render(view([open(0), open(1), open(2)]));
  await press("Skip");
  expect(focused()).toBe("Question 2 of 3");
  await pick("Yes");
  await press("Check answer");
  await press("Next question");
  expect(focused()).toBe("Question 3 of 3");
  await press("Skip");
  expect(focused()).toBe("Question 1 of 3");
  await press("Skip");
  expect(focused()).toBe("Question 3 of 3");
});

it("says that the quiz didn't end, and keeps the question", async () => {
  actions.finish.mockRejectedValueOnce(new Error("offline"));
  render(view([open(0), open(1)]));
  await press("Finish now");
  expect(screen.getByRole("alert").textContent).toContain("The quiz didn't end.");
  expect(screen.getByText("Ask 1")).toBeTruthy();
});

it("a question to check alone shows its answer first, and then takes a yes or no", async () => {
  const alone: AttemptQuestion = { ...open(0), kind: "self_check", options: ["Water"] };
  actions.answer.mockResolvedValue(saves({ ...alone, answer: { chosen: [], isCorrect: false }, correct: [0] }));
  render(view([alone, open(1)]));
  expect(screen.queryByText("Water")).toBeNull();
  await press("Show answer");
  expect(screen.getByText("Water")).toBeTruthy();
  expect(focused()).toBe("I knew it");
  await press("I didn't know it");
  expect(actions.answer).toHaveBeenCalledWith("attempt", 0, { knewIt: false });
  expect(focused()).toBe("Next question");
});

it("a held key and a double click on Show answer don't grade it", async () => {
  const alone: AttemptQuestion = { ...open(0), kind: "self_check", options: ["Water"] };
  actions.answer.mockResolvedValue(saves({ ...alone, answer: { chosen: [], isCorrect: true }, correct: [0] }));
  render(view([alone, open(1)]));
  screen.getByRole("button", { name: "Show answer" }).focus();
  // userEvent repeats the key on what has the focus by then, as a browser does.
  await userEvent.keyboard("{Enter>5/}");
  expect(focused()).toBe("I knew it");
  const knew = screen.getByRole("button", { name: "I knew it" });
  fireEvent.click(knew, { detail: 2 });
  expect(actions.answer).not.toHaveBeenCalled();
  await userEvent.keyboard("{Enter>5/}");
  expect(actions.answer).toHaveBeenCalledOnce();
  expect(focused()).toBe("Next question");
});

it("the verdict comes into view, a wrong first try can be explained, and an old error goes away", async () => {
  const scrolled: Element[] = [];
  Element.prototype.scrollIntoView = function () {
    scrolled.push(this);
  };
  actions.finish.mockResolvedValueOnce({ ok: false, error: "You're signed out." });
  render(view([open(0), open(1)]));
  await press("Finish now");
  expect(screen.getByText("You're signed out.")).toBeTruthy();
  const top = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: -99 } as DOMRect);
  actions.answer.mockResolvedValueOnce(saves(graded(open(0), 0)));
  await pick("No");
  await press("Check answer");
  top.mockRestore();
  expect(scrolled.map(({ textContent }) => textContent)).toEqual([expect.stringMatching(/^Correct/)]);
  expect(screen.getByText("You had already answered this, and the first answer counts.")).toBeTruthy();
  expect(screen.queryByText("You're signed out.")).toBeNull();
});

it("says every time that an answer is missing, and looks chosen only when it is", async () => {
  render(view([{ ...open(0), options: ["- [x] done", "No"] }]));
  await press("Check answer");
  const first = screen.getByRole("alert");
  expect(screen.getByRole("radiogroup").getAttribute("aria-describedby")).toBe(first.parentElement!.id);
  await press("Check answer");
  // A new one, or a screen reader would stay silent.
  expect(screen.getByRole("alert")).not.toBe(first);
  const row = screen.getByText("done").closest(".border-input")!;
  expect(row.className).not.toContain("border-primary");
  await userEvent.click(screen.getByText("done"));
  expect(row.className).toContain("border-primary");
  // Also the only question can be left without an answer.
  expect(screen.getByRole("button", { name: "Finish now" })).toBeTruthy();
});
