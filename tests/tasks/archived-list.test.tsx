// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/tasks/actions";
import { ArchivedList } from "@/app/(app)/tasks/archived/archived-list";

vi.mock("@/app/(app)/tasks/actions", () => ({
  unarchiveTaskAction: vi.fn(),
  deleteTaskAction: vi.fn(),
}));
// The page frame has the navigation, which needs a running Next.js router.
vi.mock("@/components/shell/app-page", () => ({
  AppPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

const essay = { id: "essay", title: "Essay", status: "todo" } as const;
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  // jsdom has no layout, so it reports every element as hidden.
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("returns keyboard focus to Delete when deleting is cancelled", async () => {
  const user = userEvent.setup();
  render(<ArchivedList tasks={[essay]} />);

  await user.click(button("Delete Essay"));
  await user.click(button("Cancel"));

  await waitFor(() => expect(document.activeElement).toBe(button("Delete Essay")));
  expect(actions.deleteTaskAction).not.toHaveBeenCalled();
});

it("moves keyboard focus to the back link when a restored task leaves the list", async () => {
  vi.mocked(actions.unarchiveTaskAction).mockReturnValue(new Promise(() => {}));
  const user = userEvent.setup();
  render(<ArchivedList tasks={[essay]} />);

  await user.click(button("Restore Essay"));

  await screen.findByText("No archived tasks");
  expect(document.activeElement).toBe(screen.getByRole("link", { name: "Back to tasks" }));
});
