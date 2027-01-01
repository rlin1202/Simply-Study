// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { deleteSession } from "@/app/(app)/focus/actions";
import { HistoryScreen } from "@/app/(app)/focus/history/history-screen";
import { writeAboutSessionAction } from "@/app/(app)/journal/actions";
import type { HistorySession } from "@/db/queries/focus-history";

vi.mock("@/app/(app)/focus/actions", () => ({ deleteSession: vi.fn() }));
vi.mock("@/app/(app)/journal/actions", () => ({ writeAboutSessionAction: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => router,
}));

const session = (id: string, taskTitle: string | null, startedAt: string): HistorySession => ({
  id,
  taskId: taskTitle,
  taskTitle,
  isFlowtime: false,
  startedAt: new Date(startedAt),
  endedAt: new Date(new Date(startedAt).getTime() + 1_500_000),
  workSeconds: 1_500,
  stoppingPointNote: null,
  nextActionNote: null,
  entryId: null,
});
const props = {
  sessions: [session("b", "Essay", "2027-01-13T12:00Z"), session("a", null, "2027-01-12T12:00Z")],
  hasEarlier: true,
  isCut: false,
  week: { from: "2027-01-11", to: "2027-01-17" },
  today: "2027-01-13",
  timeZone: "UTC",
  isSessionOpen: false,
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
async function deleteEssay() {
  await userEvent.click(button(/^Delete session: Essay/));
  await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
}

it("takes a deleted session out of the total at once, and brings it back with a message if that fails", async () => {
  let fail: (reason: Error) => void = () => {};
  vi.mocked(deleteSession).mockReturnValue(new Promise((_, reject) => (fail = reject)));
  render(<HistoryScreen {...props} />);
  expect(screen.getByText("50 min")).toBeTruthy();

  await deleteEssay();
  expect(deleteSession).toHaveBeenCalledWith("b");
  expect(screen.queryByText("50 min")).toBeNull();
  expect(screen.queryByRole("heading", { name: "Essay" })).toBeNull();

  await act(async () => fail(new Error("offline")));
  const row = screen.getByRole("heading", { name: "Essay" }).closest("li")!;
  expect(within(row).getByRole("alert").textContent).toContain("didn't reach the server");
  expect(screen.getByText("50 min")).toBeTruthy();
});

it("goes back a week, and not past the current one", async () => {
  const { rerender } = render(<HistoryScreen {...props} />);
  await userEvent.click(button("Week after"));
  expect(router.push).not.toHaveBeenCalled();
  await userEvent.click(button("Week before"));
  expect(router.push).toHaveBeenLastCalledWith("/focus/history?week=2027-01-04", { scroll: false });

  rerender(<HistoryScreen {...props} sessions={[]} hasEarlier={false} week={{ from: "2027-01-04", to: "2027-01-10" }} />);
  expect(screen.getByText("No sessions in this week.")).toBeTruthy();
  await userEvent.click(button("Week before"));
  expect(router.push).toHaveBeenCalledTimes(1);
  // Without a date, so that the page follows the calendar.
  await userEvent.click(button("Week after"));
  expect(router.push).toHaveBeenLastCalledWith("/focus/history", { scroll: false });
});

it("keeps the focus on the page when the only session is deleted, and when it comes back", async () => {
  // jsdom has no layout, so it says that nothing is visible.
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  let fail: (reason: Error) => void = () => {};
  vi.mocked(deleteSession).mockReturnValue(new Promise((_, reject) => (fail = reject)));
  render(<HistoryScreen {...props} sessions={[props.sessions[0]]} hasEarlier={false} />);

  await deleteEssay();
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Sessions" }));
  expect(document.activeElement!.textContent).toContain("No sessions yet");

  await act(async () => fail(new Error("offline")));
  expect(screen.getByRole("alert").textContent).toContain("didn't reach the server");
  expect(document.activeElement).toBe(button(/^Delete session: Essay/));
});

it("doesn't take the focus from a student who has gone on when a deletion fails", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  let fail: (reason: Error) => void = () => {};
  vi.mocked(deleteSession).mockReturnValue(new Promise((_, reject) => (fail = reject)));
  render(<HistoryScreen {...props} />);
  await deleteEssay();
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Sessions" }));

  button("Week before").focus();
  await act(async () => fail(new Error("offline")));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(document.activeElement).toBe(button("Week before"));
});

it("leads to the entry about a session, or offers to write one", async () => {
  const [essay, other] = props.sessions;
  render(<HistoryScreen {...props} sessions={[{ ...essay, entryId: "e1" }, other]} />);
  const open = screen.getByRole("link", { name: /^Open journal entry: Essay, / });
  expect(open.getAttribute("href")).toBe("/journal/e1");
  vi.mocked(writeAboutSessionAction).mockResolvedValue("You have reached the limit of 2,000 journal entries.");
  await userEvent.click(button(/^Write about this session: No task, /));
  expect(writeAboutSessionAction).toHaveBeenCalledExactlyOnceWith("a");
  expect((await screen.findByRole("alertdialog")).textContent).toContain("2,000 journal entries");
});
