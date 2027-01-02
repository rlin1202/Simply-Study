// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Result } from "@/app/(app)/flashcards/result";
import { QuestionDialog } from "@/app/(app)/flashcards/quizzes/[quizId]/question-dialog";
import { createQuestionAction, createQuizAction, updateQuestionAction } from "@/app/(app)/flashcards/quizzes/actions";
import { NewQuizDialog } from "@/app/(app)/flashcards/quizzes/new-quiz-dialog";

vi.mock("@/app/(app)/flashcards/quizzes/actions", () => ({
  createQuizAction: vi.fn(), createQuestionAction: vi.fn(), updateQuestionAction: vi.fn(),
}));
vi.mock("@/app/(app)/tasks/description-field", () => import("./plain-field"));

const saved: Result = { ok: true, data: undefined };
const create = vi.mocked(createQuestionAction);
// Radix needs these for its lists and checkboxes, and jsdom has none of them.
beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

const field = (name: string) => screen.getByLabelText<HTMLTextAreaElement>(name);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const tick = (place: number) => userEvent.click(screen.getByRole("checkbox", { name: `Option ${place} is correct` }));
function open(question: React.ComponentProps<typeof QuestionDialog>["question"] = null) {
  const onClose = vi.fn();
  return { onClose, ...render(<QuestionDialog quizId="quiz" question={question} onClose={onClose} returnFocus={() => {}} />) };
}
const option = (textMd: string, isCorrect = false) => ({ textMd, isCorrect });

it("options can be added and removed, and the others keep their text and tick", async () => {
  open();
  await userEvent.type(field("Question"), "Which are prime?");
  await userEvent.type(field("Option 1"), "1");
  await userEvent.type(field("Option 2"), "2");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Remove option 1" }).disabled).toBe(true);
  await press("Add option");
  expect(document.activeElement).toBe(field("Option 3"));
  await userEvent.keyboard("3");
  await tick(2);
  await tick(3);
  await press("Remove option 1");
  // What moved up has the focus, and the page doesn't jump.
  expect(document.activeElement).toBe(field("Option 1"));
  create.mockResolvedValue(saved);
  await press("Add question");
  expect(create).toHaveBeenCalledWith("quiz", expect.any(String), {
    kind: "choice", questionMd: "Which are prime?", options: [option("2", true), option("3", true)],
  });
});

it("there is room for six options", async () => {
  open();
  for (let n = 3; n <= 6; n++) await press("Add option");
  const full = screen.getByRole("button", { name: "6 options at most" });
  await userEvent.click(full);
  expect(screen.getAllByRole("checkbox")).toHaveLength(6);
});

it("the other kind of question has one answer, and switching back loses nothing", async () => {
  open();
  await userEvent.type(field("Question"), "Osmosis?");
  await userEvent.type(field("Option 1"), "Typed before");
  await press("Check yourself");
  await userEvent.type(field("Answer"), "Water");
  await press("Options");
  expect(field("Option 1").value).toBe("Typed before");
  await press("Check yourself");
  create.mockResolvedValue(saved);
  await press("Add and write another");
  expect(create).toHaveBeenCalledWith("quiz", expect.any(String), {
    kind: "self_check", questionMd: "Osmosis?", options: [option("Water", true)],
  });
  // The next one is of the same kind, and empty.
  await waitFor(() => expect(field("Question").value).toBe(""));
  expect(field("Answer").value).toBe("");
  // Once saving has ended, which is one render later.
  await waitFor(() => expect(document.activeElement).toBe(field("Question")));
});

it.each([
  { about: "options.1", focus: "Option 2" },
  { about: "options", focus: "Option 1" },
  { about: "questionMd", focus: "Question" },
])("a message about $about shows, and $focus gets the focus", async ({ about, focus }) => {
  open();
  create.mockResolvedValue({ ok: false, error: "Not like this", field: about });
  await press("Add question");
  expect(await screen.findByText("Not like this")).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(field(focus)));
});

it("a question is compared with the one that the form was opened with", async () => {
  const question = { id: "question", version: "v1", kind: "choice" as const, questionMd: "Old", options: [option("Yes", true), option("No")] };
  const { rerender } = open(question);
  rerender(<QuestionDialog quizId="quiz" question={{ ...question, questionMd: "Newer", version: "v2" }} onClose={() => {}} returnFocus={() => {}} />);
  vi.mocked(updateQuestionAction).mockResolvedValue({ ok: false, error: "Changed in another tab." });
  await press("Save");
  expect(updateQuestionAction).toHaveBeenCalledWith("question", "v1", { kind: "choice", questionMd: "Old", options: question.options });
  expect(await screen.findByText("Changed in another tab.")).toBeTruthy();
});

const decks = [
  { id: "deck-1", name: "Biology", cardCount: 12 },
  { id: "deck-2", name: "Spanish", cardCount: 300 },
  { id: "deck-3", name: "Empty", cardCount: 0 },
];
function openNew(startsWith: (typeof decks)[number] | null = null) {
  const [onClose, onSaved] = [vi.fn(), vi.fn()];
  const view = render(
    <NewQuizDialog decks={decks} startsWith={startsWith} onClose={onClose} onSaved={onSaved} returnFocus={() => {}} />,
  );
  return { onClose, onSaved, ...view };
}
const sent = () => vi.mocked(createQuizAction).mock.lastCall?.[1];
const list = (name: string) => screen.getByRole("combobox", { name });
async function choose(name: string, item: string | RegExp) {
  await userEvent.click(list(name));
  await userEvent.click(await screen.findByRole("option", { name: item }));
}

it("the title follows the deck until one is typed, and the number of questions fits the deck", async () => {
  openNew();
  vi.mocked(createQuizAction).mockResolvedValue({ ok: false, error: "Not now" });
  expect(screen.queryByRole("combobox", { name: "Number of questions" })).toBeNull();
  await userEvent.click(list("Questions from"));
  expect(screen.getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["No deck, I'll write them", "Biology", "Spanish"]);
  await userEvent.click(screen.getByRole("option", { name: "Biology" }));
  await press("Add quiz");
  expect(sent()).toEqual({ title: "Biology", deckId: "deck-1", count: 12 });
  await choose("Questions from", "Spanish");
  await press("Add quiz");
  expect(sent()).toEqual({ title: "Spanish", deckId: "deck-2", count: 20 });
  await choose("Number of questions", "50");
  await userEvent.type(screen.getByLabelText("Title"), " verbs");
  await choose("Questions from", "Biology");
  await press("Add quiz");
  expect(sent()).toEqual({ title: "Spanish verbs", deckId: "deck-1", count: 12 });
});

it("another deck or number after a lost answer makes another quiz, and the same ones don't", async () => {
  const { onSaved } = openNew(decks[1]);
  const create = vi.mocked(createQuizAction);
  create.mockClear();
  create.mockRejectedValue(new TypeError("Failed to fetch"));
  const tries = () => create.mock.calls.map(([id]) => id);
  await press("Add quiz");
  await userEvent.type(screen.getByLabelText("Title"), " verbs");
  await press("Add quiz");
  expect(tries()[1]).toBe(tries()[0]);
  // The server may have made the questions already, and would keep them for the same id.
  await choose("Number of questions", "5");
  create.mockResolvedValue({ ok: true, data: undefined });
  await press("Add quiz");
  expect(tries()[2]).not.toBe(tries()[0]);
  expect(onSaved).toHaveBeenCalledWith(tries()[2]);
});

it("a refused title gets the focus, and after another problem the button has it again", async () => {
  openNew(decks[0]);
  vi.mocked(createQuizAction).mockResolvedValueOnce({ ok: false, error: "Enter a title", field: "title" });
  await press("Add quiz");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Title")));
  expect(screen.getByText("Enter a title")).toBeTruthy();
  vi.mocked(createQuizAction).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await press("Add quiz");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add quiz" })));
});

it("an error goes away with its option, and isn't carried to the other kind", async () => {
  open();
  await press("Add option");
  const refuse = () => vi.mocked(createQuestionAction).mockResolvedValue({ ok: false, error: "Write something here", field: "options.0" });
  refuse();
  await press("Add question");
  expect(await screen.findByText("Write something here")).toBeTruthy();
  await press("Remove option 1");
  expect(screen.queryByText("Write something here")).toBeNull();
  await press("Add question");
  expect(await screen.findByText("Write something here")).toBeTruthy();
  await userEvent.click(screen.getByText("Check yourself"));
  expect(screen.queryByText("Write something here")).toBeNull();
});

it("asks before it drops what was typed for the other kind of question", async () => {
  const { onClose } = open();
  await userEvent.click(screen.getByText("Check yourself"));
  await userEvent.type(field("Answer"), "Water");
  await userEvent.click(screen.getByText("Options"));
  await userEvent.keyboard("{Escape}");
  expect(screen.getByRole("alertdialog", { name: "Discard your changes?" })).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});

it("a quiz that can't be saved keeps its form, and says so on the page once that is closed", async () => {
  const { onClose, onSaved, unmount } = openNew(decks[0]);
  vi.mocked(createQuizAction).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await press("Add quiz");
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
  expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe("Biology");

  const { promise, resolve } = Promise.withResolvers<Result>();
  vi.mocked(createQuizAction).mockReturnValue(promise);
  const message = vi.spyOn(toast, "error");
  await press("Add quiz");
  unmount();
  resolve({ ok: false, error: "Too many." });
  await waitFor(() => expect(message).toHaveBeenCalledWith("The quiz wasn't saved. Too many."));
  expect([onClose, onSaved].map(({ mock }) => mock.calls.length)).toEqual([0, 0]);
});
