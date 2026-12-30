// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RemindersPanel } from "@/app/(app)/(home)/reminders-panel";
import * as actions from "@/app/(app)/reminders/actions";
import { ReminderNotices } from "@/app/(app)/reminders/reminder-notices";
import { RemindersLink } from "@/components/shell/reminders-link";
import { Toaster } from "@/components/ui/sonner";
import type { Reminder } from "@/db/queries/own-reminders";
import { NO_REPEAT } from "@/lib/calendar/repeat";
import { noteSaved } from "@/lib/reminders/latest";

// The actions have their own tests against the database.
vi.mock("@/app/(app)/reminders/actions", () => ({
  finishReminderAction: vi.fn(),
  loadRemindersAction: vi.fn(),
  unfinishReminderAction: vi.fn(),
}));
const at = vi.hoisted(() => ({ path: "/notes", push: vi.fn() }));
const clock = vi.hoisted(() => ({ now: 0 }));
vi.mock("next/navigation", async (importActual) => ({
  ...(await importActual<object>()),
  usePathname: () => at.path,
  useRouter: () => ({ push: at.push }),
}));
vi.mock("@/lib/hooks/use-now", () => ({ useNow: () => clock.now }));

const finish = vi.mocked(actions.finishReminderAction);
const load = vi.mocked(actions.loadRemindersAction);
const ok = { ok: true, data: undefined } as const;
const time = (text: string) => new Date(`2027-01-04T${text}:00Z`);
const reminder = (title: string, extra: Partial<Reminder> = {}): Reminder => ({
  id: title,
  title,
  startsAt: time("09:00"),
  timezone: "UTC",
  isAllDay: false,
  rrule: null,
  rruleUntilAt: null,
  repeat: NO_REPEAT,
  byEmail: false,
  due: null,
  upcoming: [time("09:00")],
  version: "",
  ...extra,
});
const late = (title: string) => reminder(title, { due: time("07:00"), upcoming: [] });

const loadedAt = time("06:00");
function tree(reminders: Reminder[], page?: React.ReactNode) {
  return (
    <>
      <ReminderNotices loaded={{ reminders, loadedAt }} timeZone="UTC" />
      {page}
      <Toaster key="toaster" />
    </>
  );
}
const button = (name: string | RegExp) => screen.findByRole("button", { name });

beforeEach(() => {
  vi.resetAllMocks();
  load.mockResolvedValue(null);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  at.path = "/notes";
  clock.now = time("08:59").getTime();
});
afterEach(async () => {
  cleanup();
  act(() => void toast.dismiss());
});

describe("a tab that stays open past the times it knows", () => {
  const daily = { ...NO_REPEAT, kind: "daily" } as const;
  const old = [reminder("Old break", { repeat: daily })];
  const fresh = { reminders: [reminder("New break", { repeat: daily, due: time("10:00"), upcoming: [time("23:00")] })], loadedAt: time("10:00") };
  const show = (text: string, rerender: (ui: React.ReactNode) => void) => {
    clock.now = time(text).getTime();
    rerender(tree(old));
  };

  it("loads them again, once", async () => {
    load.mockResolvedValue(fresh);
    const { rerender } = render(tree(old));
    expect(load).not.toHaveBeenCalled();
    show("10:00", rerender);
    expect(await screen.findByText("New break")).toBeTruthy();
    show("10:30", rerender);
    expect(load).toHaveBeenCalledOnce();
  });

  it.each([
    ["fails", () => load.mockRejectedValueOnce(new Error("Failed to fetch")), /^Your next reminders couldn't be loaded/],
    ["finds nobody signed in", () => load.mockResolvedValueOnce(null), /^You're signed out/],
  ])("says so when that %s, keeps what is typed, and tries again later", async (_, fail, message) => {
    fail();
    load.mockResolvedValue(fresh);
    const form = <textarea aria-label="Note" />;
    const { rerender } = render(tree(old, form));
    await userEvent.type(screen.getByLabelText("Note"), "Unsaved");
    const showAt = (text: string) => {
      clock.now = time(text).getTime();
      rerender(tree(old, form));
    };
    showAt("10:00");
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByText("Old break")).toBeTruthy();
    showAt("10:01");
    expect(load).toHaveBeenCalledOnce();
    showAt("10:05");
    expect(await screen.findByText("New break")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(message)).toBeNull());
    expect(screen.getByLabelText<HTMLTextAreaElement>("Note").value).toBe("Unsaved");
  });

  it("shows nothing that arrives after signing out", async () => {
    let answer: (loaded: typeof fresh) => void;
    load.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { rerender } = render(tree(old));
    show("10:00", rerender);
    rerender(<Toaster key="toaster" />);
    await act(async () => answer(fresh));
    clock.now = time("10:00").getTime();
    rerender(tree([late("Next student")]));
    expect(await screen.findByText("Next student")).toBeTruthy();
    expect(screen.queryByText("New break")).toBeNull();
  });

  it("asks nothing for a reminder that comes once", () => {
    clock.now = time("10:00").getTime();
    render(tree([reminder("Once")]));
    expect(load).not.toHaveBeenCalled();
  });
});

describe("the message", () => {
  it("comes at the time, on any page, and Done marks that time", async () => {
    finish.mockResolvedValue(ok);
    const { rerender } = render(tree([reminder("Call home")]));
    expect(screen.queryByText("Call home")).toBeNull();
    clock.now = time("09:00").getTime();
    rerender(tree([reminder("Call home")]));
    expect(await screen.findByText("Call home")).toBeTruthy();
    expect(screen.getByText("Reminder · Today, 9:00 AM")).toBeTruthy();

    await userEvent.click(await button(/^Done ?: Call home$/));
    expect(finish).toHaveBeenCalledExactlyOnceWith("Call home", time("09:00"));
    expect(await screen.findByText("Done: Call home")).toBeTruthy();
  });

  it("says when Done couldn't be saved", async () => {
    finish.mockRejectedValue(new Error("Failed to fetch"));
    render(tree([late("Call home")]));
    await userEvent.click(await button(/^Done ?: Call home$/));
    expect(await screen.findByText(/^That didn't save. Check your connection/)).toBeTruthy();
  });

  it("isn't repeated after Close", async () => {
    const { rerender } = render(tree([late("Call home")]));
    await userEvent.click(await button(/^Close ?: Call home$/));
    await waitFor(() => expect(screen.queryByText("Call home")).toBeNull());
    const show = vi.spyOn(toast, "message");
    clock.now = time("09:05").getTime();
    rerender(tree([late("Call home")]));
    expect(screen.queryByText("Call home")).toBeNull();
    show.mockRestore();
  });

  it("waits while a form is open", async () => {
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    const { rerender } = render(tree([late("Call home")]));
    expect(screen.queryByText("Call home")).toBeNull();
    dialog.remove();
    clock.now = time("09:00").getTime();
    rerender(tree([late("Call home")]));
    expect(await screen.findByText("Call home")).toBeTruthy();
  });

  it("leaves out what the page lists already", async () => {
    at.path = "/";
    const { rerender } = render(tree([late("Listed"), reminder("New")]));
    clock.now = time("09:00").getTime();
    rerender(tree([late("Listed"), reminder("New")]));
    expect(await screen.findByText("New")).toBeTruthy();
    expect(screen.queryByText("Listed")).toBeNull();
  });

  it("doesn't come for one that a page has found deleted or done", async () => {
    const panel = (reminders: Reminder[], at: Date) => (
      <RemindersPanel loaded={{ reminders, loadedAt: at }} max={5} today="2027-01-04" timeZone="UTC" />
    );
    const all = [reminder("Deleted"), reminder("Kept")];
    const { rerender } = render(tree(all));
    rerender(tree(all, panel([reminder("Kept")], time("07:00"))));
    clock.now = time("09:00").getTime();
    rerender(tree(all));
    expect(await screen.findByText("Kept")).toBeTruthy();
    expect(screen.queryByText("Deleted")).toBeNull();
  });

  it("still comes after a page with an older list", async () => {
    const old = { reminders: [], loadedAt: time("05:00") };
    const page = <RemindersPanel loaded={old} max={5} today="2027-01-04" timeZone="UTC" />;
    const { rerender } = render(tree([reminder("Added since")], page));
    clock.now = time("09:00").getTime();
    rerender(tree([reminder("Added since")], page));
    expect(await screen.findByText("Added since")).toBeTruthy();
  });

  it("for many goes away when some of them are done", async () => {
    const many = ["a", "b", "c", "d"].map(late);
    const { rerender } = render(tree(many));
    await screen.findByText("4 reminders are due");
    rerender(tree(many.slice(1)));
    await waitFor(() => expect(screen.queryByText("4 reminders are due")).toBeNull());
  });

  it("leaves nothing behind after signing out, not even what was done", async () => {
    finish.mockResolvedValue(ok);
    const { rerender } = render(tree([late("Call home")]));
    await userEvent.click(await button(/^Done ?: Call home$/));
    await screen.findByText("Done: Call home");
    rerender(
      <>
        <Toaster key="toaster" />
      </>,
    );
    await waitFor(() => expect(screen.queryByText("Done: Call home")).toBeNull());
  });

  it("comes with a number in the menu that stays, until signing out", async () => {
    const { rerender } = render(<>{tree([late("One"), late("Two")])}<RemindersLink /></>);
    expect((await screen.findByRole("link")).textContent).toBe("Reminders2 due");
    rerender(<RemindersLink />);
    expect(screen.getByRole("link").textContent).toBe("Reminders");
  });

  it("is one for many", async () => {
    render(tree(["a", "b", "c", "d"].map(late)));
    expect(await screen.findByText("4 reminders are due")).toBeTruthy();
    await userEvent.click(await button("Show"));
    expect(at.push).toHaveBeenCalledWith("/reminders");
  });

  it("goes away when the reminder is dealt with elsewhere, and when signing out", async () => {
    const { rerender } = render(tree([late("One"), late("Two")]));
    await screen.findByText("Two");
    rerender(tree([late("Two")]));
    await waitFor(() => expect(screen.queryByText("One")).toBeNull());
    expect(screen.getByText("Two")).toBeTruthy();
    // The layout is gone, but the messages belong to the whole site.
    rerender(
      <>
        <Toaster key="toaster" />
      </>,
    );
    await waitFor(() => expect(screen.queryByText("Two")).toBeNull());
  });
});

describe("on Home", () => {
  const show = (reminders: Reminder[], max = 5) =>
    render(<RemindersPanel loaded={{ reminders, loadedAt }} max={max} today="2027-01-04" timeZone="UTC" />);

  it("lists what is due and what comes later today", () => {
    show([late("Late"), reminder("Today"), reminder("Tomorrow", { upcoming: [new Date("2027-01-05T09:00Z")] })]);
    expect(screen.getAllByRole("listitem").map((item) => item.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      "Late Due · Today, 7:00 AM Done",
      "Today Today, 9:00 AM",
    ]);
  });

  it("shows nothing without any", () => {
    const { container } = show([]);
    expect(container.textContent).toBe("");
  });

  it("keeps the reminder and says why when Done fails", async () => {
    finish.mockResolvedValue({ ok: false, error: "This reminder is no longer there." });
    show([late("Late")]);
    await userEvent.click(await button("Done: Late"));
    expect((await screen.findByRole("alert")).textContent).toBe("This reminder is no longer there.");
    expect(screen.getByText("Late")).toBeTruthy();
  });
});

describe("a reminder without a time that is new and due right away", () => {
  const today = { isAllDay: true, due: time("09:00"), upcoming: [] };
  const old = reminder("Buy bread", today);
  beforeEach(() => void (clock.now = time("15:00").getTime()));

  it("has no message if it was saved here, also when the list came first, and one at its next time", async () => {
    const page = <div role="dialog">The open form</div>;
    const { rerender } = render(tree([], page));
    const milk = reminder("Buy milk", today);
    rerender(tree([old, milk], page));
    act(() => noteSaved(milk.id));
    rerender(tree([old, milk]));
    clock.now += 60_000;
    rerender(tree([old, milk]));
    expect(await screen.findByText("Buy bread")).toBeTruthy();
    expect(screen.queryByText("Buy milk")).toBeNull();

    const tomorrow = new Date("2027-01-05T09:00Z");
    clock.now = tomorrow.getTime();
    rerender(tree([old, { ...milk, due: tomorrow }]));
    expect(await screen.findByText("Buy milk")).toBeTruthy();
  });

  it("has a message if it was made on another device", async () => {
    const { rerender } = render(tree([old]));
    expect(await screen.findByText("Buy bread")).toBeTruthy();
    rerender(tree([old, reminder("Buy milk", today)]));
    expect(await screen.findByText("Buy milk")).toBeTruthy();
  });
});
