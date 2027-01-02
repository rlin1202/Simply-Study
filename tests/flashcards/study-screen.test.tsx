// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { StudyScreen } from "@/app/(app)/flashcards/[deckId]/study/study-screen";

vi.mock("@/components/shell/app-page", () => ({ AppPage: ({ children }: { children: React.ReactNode }) => children }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const card = (n: number, front = `Question ${n}`) => ({ id: `card-${n}`, frontMd: front, backMd: `Answer ${n}`, version: front });
const deck = { id: "deck", name: "Biology" };
const view = (...cards: ReturnType<typeof card>[]) => <StudyScreen deck={deck} cards={cards} />;
const shown = () => screen.getByText(/^(Question|Answer|Typo)/).textContent;
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const key = (name: string) => userEvent.keyboard(`{${name}}`);

it("the next card opens with its front, and the arrows stop at both ends", async () => {
  render(view(card(1), card(2)));
  await key("ArrowLeft");
  expect(shown()).toBe("Question 1");
  await press("Show the back");
  expect(shown()).toBe("Answer 1");
  await key("ArrowRight");
  expect(shown()).toBe("Question 2");
  await key("ArrowLeft");
  expect(shown()).toBe("Question 1");
  await key("ArrowRight");
  await press("Finish");
  expect(screen.getByText("You went through 2 cards.")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Study again" }));
  await key("ArrowRight");
  await key("ArrowLeft");
  expect(shown()).toBe("Question 2");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Show the back" }));
});

it("Back in the browser, with Alt and an arrow, doesn't change the card", async () => {
  render(view(card(1), card(2)));
  await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
  expect(shown()).toBe("Question 1");
});

it("Shuffle starts again in another order, and a second press brings the first one back", async () => {
  // Always the last of those that are left.
  vi.spyOn(Math, "random").mockReturnValue(0.99);
  render(view(card(1), card(2), card(3)));
  await key("ArrowRight");
  await press("Shuffle");
  expect(screen.getByRole("button", { name: "Shuffle" }).ariaPressed).toBe("true");
  const order = [shown()];
  for (let n = 0; n < 2; n++) {
    await key("ArrowRight");
    order.push(shown());
  }
  expect(order).toEqual(["Question 3", "Question 1", "Question 2"]);
  await press("Shuffle");
  expect(shown()).toBe("Question 1");
  await key("ArrowRight");
  expect(shown()).toBe("Question 2");
});

it("a round goes on at the same card when an earlier one is deleted, and at the next one when it is gone itself", async () => {
  const { rerender } = render(view(card(1), card(2), card(3), card(4)));
  await key("ArrowRight");
  await key("ArrowRight");
  rerender(view(card(2), card(3), card(4)));
  expect(shown()).toBe("Question 3");
  rerender(view(card(2), card(4)));
  expect(shown()).toBe("Question 4");
  await key("ArrowLeft");
  expect(shown()).toBe("Question 2");
});

it("another side or card starts at its top, if that was scrolled away", async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const top = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 200 } as DOMRect);
  render(view(card(1), card(2)));
  await press("Show the back");
  expect(scroll).not.toHaveBeenCalled();
  top.mockReturnValue({ top: -200 } as DOMRect);
  await key("ArrowRight");
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "start" });
});

it("a card that was changed, deleted or added in another tab doesn't lose the place", async () => {
  const { rerender } = render(view(card(1, "Typo 1"), card(2), card(3)));
  rerender(view(card(1), card(2), card(3)));
  expect(shown()).toBe("Question 1");
  await press("Show the back");
  // The next card takes its place, and must not show its answer.
  rerender(view(card(2), card(3), card(4)));
  expect(shown()).toBe("Question 2");
  await key("ArrowRight");
  await key("ArrowRight");
  expect(shown()).toBe("Question 4");
  rerender(view(card(2)));
  expect(screen.getByText("You reached the end")).toBeTruthy();
  rerender(view());
  expect(screen.getByText("No cards to study")).toBeTruthy();
});
