// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createCardAction, updateCardAction } from "@/app/(app)/flashcards/actions";
import { CardDialog } from "@/app/(app)/flashcards/[deckId]/card-dialog";
import { NameDialog } from "@/app/(app)/flashcards/name-dialog";
import type { Result } from "@/app/(app)/flashcards/result";

vi.mock("@/app/(app)/flashcards/actions", () => ({ createCardAction: vi.fn(), updateCardAction: vi.fn() }));
// The real editor needs a browser, and has its tests there.
vi.mock("@/app/(app)/tasks/description-field", () => import("./plain-field"));

const saved: Result = { ok: true, data: undefined };
const create = vi.mocked(createCardAction);
beforeEach(() => void vi.resetAllMocks());
afterEach(cleanup);

const front = () => screen.getByLabelText<HTMLTextAreaElement>("Front");
const back = () => screen.getByLabelText<HTMLTextAreaElement>("Back");
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
function open(card: React.ComponentProps<typeof CardDialog>["card"] = null) {
  const onClose = vi.fn();
  return { onClose, ...render(<CardDialog deckId="deck" card={card} onClose={onClose} returnFocus={() => {}} />) };
}
async function write() {
  await userEvent.type(front(), "Mitochondria");
  await userEvent.type(back(), "Make ATP");
}

it("the same card is sent again after a lost answer, and another one after a saved one", async () => {
  const { onClose } = open();
  await write();
  create.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(saved);
  await press("Add and write another");
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
  expect([front().value, back().value]).toEqual(["Mitochondria", "Make ATP"]);

  await press("Add and write another");
  await waitFor(() => expect(front().value).toBe(""));
  expect(back().value).toBe("");
  // Once saving has ended, which is one render later.
  await waitFor(() => expect(document.activeElement).toBe(front()));
  expect(onClose).not.toHaveBeenCalled();

  await write();
  await press("Add card");
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  const ids = create.mock.calls.map(([, id]) => id);
  expect(ids[1]).toBe(ids[0]);
  expect(ids[2]).not.toBe(ids[0]);
});

it("a refused side gets the message and the focus", async () => {
  open();
  await write();
  create.mockResolvedValue({ ok: false, error: "Write something on the back", field: "backMd" });
  await press("Add card");
  expect((await screen.findByRole("alert")).textContent).toContain("Write something on the back");
  await waitFor(() => expect(document.activeElement).toBe(back()));
});

it("an edited card is compared with the one that the form was opened with", async () => {
  const card = { id: "card", frontMd: "Old", backMd: "Back", version: "v1" };
  const { rerender } = open(card);
  // Another tab has saved, and the page behind the form loaded again.
  rerender(<CardDialog deckId="deck" card={{ ...card, frontMd: "Newer", version: "v2" }} onClose={() => {}} returnFocus={() => {}} />);
  expect(front().value).toBe("Old");
  vi.mocked(updateCardAction).mockResolvedValue({ ok: false, error: "Changed in another tab." });
  await press("Save");
  expect(updateCardAction).toHaveBeenCalledWith("card", "v1", { frontMd: "Old", backMd: "Back" });
  expect((await screen.findByRole("alert")).textContent).toContain("Changed in another tab.");
});

it("the question whether to discard goes away once the card is saved", async () => {
  const { promise, resolve } = Promise.withResolvers<Result>();
  create.mockReturnValue(promise);
  open();
  await write();
  await press("Add and write another");
  await userEvent.keyboard("{Escape}");
  expect(screen.getByRole("alertdialog", { name: "Discard your changes?" })).toBeTruthy();
  resolve(saved);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(front().value).toBe("");
});

it("a card that is refused after its form was closed says so on the page", async () => {
  const { promise, resolve } = Promise.withResolvers<Result>();
  create.mockReturnValue(promise);
  const message = vi.spyOn(toast, "error");
  const { unmount, onClose } = open();
  await write();
  await press("Add card");
  unmount();
  resolve({ ok: false, error: "Too many." });
  await waitFor(() => expect(message).toHaveBeenCalledWith("The card wasn't saved. Too many."));
  expect(onClose).not.toHaveBeenCalled();
});

function openName(save: () => Promise<Result>, currentName?: string) {
  const [onClose, onSaved] = [vi.fn(), vi.fn()];
  const view = render(
    <NameDialog title="Rename deck" description="Its cards stay in it." currentName={currentName} maxLength={60} submitLabel="Save"
      savedMessage="Name saved" save={save} onClose={onClose} onSaved={onSaved} returnFocus={() => {}} />,
  );
  return { onClose, onSaved, ...view };
}

it("a name that wasn't changed isn't sent, which would undo a new one from another tab", async () => {
  const save = vi.fn();
  const { onClose } = openName(save, "Biology");
  await press("Save");
  expect(onClose).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
});

it("a name that can't be saved stays in the form, which gets the focus", async () => {
  const { onClose } = openName(() => Promise.reject(new TypeError("Failed to fetch")));
  const field = screen.getByLabelText<HTMLInputElement>("Name");
  await userEvent.type(field, "Biology");
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
  expect(field.value).toBe("Biology");
  await waitFor(() => expect(document.activeElement).toBe(field));
  expect(onClose).not.toHaveBeenCalled();
});

it.each([
  { way: "saved", answer: saved, message: "Name saved" },
  { way: "refused", answer: { ok: false as const, error: "Too many." }, message: "Not saved: Biology. Too many." },
])("a name that is $way after its form was closed leaves the page alone, and says so", async ({ answer, message }) => {
  const { promise, resolve } = Promise.withResolvers<Result>();
  const said = [vi.spyOn(toast, "success"), vi.spyOn(toast, "error")];
  const { unmount, onClose, onSaved } = openName(() => promise);
  await userEvent.type(screen.getByLabelText("Name"), "Biology");
  await press("Save");
  unmount();
  resolve(answer);
  await waitFor(() => expect(said.flatMap(({ mock }) => mock.calls)).toEqual([[message]]));
  expect(onClose).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});
