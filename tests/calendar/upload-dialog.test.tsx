// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/calendar/actions";
import { UploadDialog } from "@/app/(app)/calendar/upload-dialog";
import type { UploadedCalendar } from "@/db/queries/calendar-import";
import { backStepGone, hearBackBeforeNext } from "@/lib/back-step";
import type { PreviewRow, UploadPreview } from "@/lib/calendar/upload-preview";

// The actions have their own tests against the database. Here only the dialog is under test.
vi.mock("@/app/(app)/calendar/actions", () => ({
  previewUploadAction: vi.fn(),
  importUploadAction: vi.fn(),
}));

const mocked = vi.mocked(actions);
const canvas: UploadedCalendar = { id: "canvas", name: "Canvas", colorToken: "info", isVisible: true };
const row = (icsUid: string, kind: PreviewRow["kind"] = "new"): PreviewRow => ({
  icsUid,
  kind,
  title: icsUid,
  when: "Mar 14, 2025",
  previousWhen: null,
  repeats: false,
});

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  // Before the app's own listener, which keeps the event from all others.
  window.addEventListener("popstate", () => moves++);
  hearBackBeforeNext();
});
let moves = 0;
beforeEach(() => vi.resetAllMocks());
afterEach(async () => {
  cleanup();
  await backStepGone();
});

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const box = (name: string) => screen.getByRole("checkbox", { name });
const file = new File(["BEGIN:VCALENDAR"], "fall.ics", { type: "text/calendar" });

async function open(calendars: UploadedCalendar[] = []) {
  render(<UploadDialog calendars={calendars} />);
  const user = userEvent.setup();
  await user.click(button("Import"));
  return user;
}
async function preview(rows: PreviewRow[], extra: Partial<UploadPreview> = {}) {
  mocked.previewUploadAction.mockResolvedValue({
    ok: true,
    data: { name: "Fall", rows, problems: [], hasUncertainLetters: false, ...extra },
  });
  const user = await open();
  await user.upload(screen.getByLabelText("Choose a file"), file);
  await user.click(button("Preview events"));
  await screen.findByRole("region", { name: "Events in the file" }).catch(() => {});
  return user;
}
const sent = () => Object.fromEntries(mocked.importUploadAction.mock.calls[0][0] as FormData);

describe("choosing a file", () => {
  it("asks for a file, and shows why one was refused", async () => {
    mocked.previewUploadAction.mockResolvedValue({ ok: false, error: "This file is cut off." });
    const user = await open();
    await user.click(button("Preview events"));
    expect(screen.getByRole("alert").textContent).toContain("Choose an .ics file");
    expect(mocked.previewUploadAction).not.toHaveBeenCalled();

    await user.upload(screen.getByLabelText("Choose a file"), file);
    await user.click(button("Preview events"));
    expect((await screen.findByRole("alert")).textContent).toContain("cut off");
    // Disabling the button while it waits would drop the keyboard focus.
    expect(document.activeElement).toBe(button("Preview events"));
  });

  it("asks whether to update a calendar only if there is one", async () => {
    await open();
    expect(screen.queryByRole("combobox")).toBeNull();
    cleanup();

    mocked.previewUploadAction.mockResolvedValue({
      ok: true,
      data: { name: "Fall", rows: [row("essay")], problems: [], hasUncertainLetters: false },
    });
    const user = await open([canvas]);
    await user.upload(screen.getByLabelText("Choose a file"), file);
    await user.click(button("Preview events"));
    expect(screen.getByRole("alert").textContent).toContain("Choose where");
    // The message belongs to this field, so a screen reader reads both together.
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
    expect(screen.getByRole("combobox").getAttribute("aria-describedby")).toBe(
      screen.getByRole("alert").id,
    );
    expect(screen.getByLabelText("Choose a file").getAttribute("aria-describedby")).toBeNull();

    await user.click(screen.getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Update existing: Canvas" }));
    await user.click(button("Preview events"));
    await screen.findByText("essay");
    expect((mocked.previewUploadAction.mock.calls[0][0] as FormData).get("calendarId")).toBe("canvas");
    // An update keeps the calendar's name.
    expect(screen.queryByLabelText("Calendar name")).toBeNull();
  });
});

describe("closing while the server is busy", () => {
  it("forgets a preview that arrives after the dialog was closed", async () => {
    let answer!: (value: Awaited<ReturnType<typeof actions.previewUploadAction>>) => void;
    mocked.previewUploadAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = await open();
    await user.upload(screen.getByLabelText("Choose a file"), file);
    await user.click(button("Preview events"));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await act(async () => answer({ ok: true, data: { name: "Fall", rows: [row("essay")], problems: [], hasUncertainLetters: false } }));
    await user.click(button("Import"));
    expect(screen.getByLabelText("Choose a file")).toBeDefined();
    expect(screen.queryByText("essay")).toBeNull();
  });

  it("stays open while events are being saved, instead of offering to discard them", async () => {
    let answer!: (value: Awaited<ReturnType<typeof actions.importUploadAction>>) => void;
    mocked.importUploadAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = await preview([row("essay")]);
    await user.click(button("Import 1 event"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("dialog")).toBeDefined();

    await act(async () => answer({ ok: false, error: "It is gone." }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeDefined();
  });
});

describe("Back", () => {
  beforeEach(() => {
    history.pushState(null, "", "/notes");
    history.pushState(null, "", "/calendar");
  });
  /** Presses Back, and waits until the browser has done it. */
  async function goBack() {
    const before = moves;
    await act(async () => {
      history.back();
      await vi.waitFor(() => expect(moves).toBe(before + 1));
    });
  }

  it("asks before it drops the choice, and keeps it", async () => {
    const user = await preview([row("essay"), row("quiz")]);
    await user.click(box("quiz"));
    await goBack();
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Keep choosing" }));
    expect(box("quiz").getAttribute("aria-checked")).toBe("false");
    expect(location.pathname).toBe("/calendar");

    await goBack();
    await user.click(button("Discard"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(location.pathname).toBe("/calendar");
    expect(document.activeElement).toBe(button("Import"));
  });

  it("does nothing while the events are being saved", async () => {
    let answer!: (value: Awaited<ReturnType<typeof actions.importUploadAction>>) => void;
    mocked.importUploadAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = await preview([row("essay")]);
    await user.click(button("Import 1 event"));
    await goBack();
    await goBack();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(box("essay")).toBeDefined();
    expect(location.pathname).toBe("/calendar");

    // The next press would leave the page if the browser didn't go forward again by itself.
    const before = moves;
    history.back();
    await vi.waitFor(() => expect(moves).toBe(before + 2));
    await goBack();
    expect(location.pathname).toBe("/calendar");

    await act(async () => answer({ ok: true, data: undefined }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(location.pathname).toBe("/calendar");
  });
});

describe("choosing events", () => {
  it("sends the ticked events, and what to bring back apart from the rest", async () => {
    mocked.importUploadAction.mockResolvedValue({ ok: true, data: undefined });
    const user = await preview([row("essay"), row("quiz"), row("party", "deleted"), row("trip", "deleted")]);
    expect(box("party").getAttribute("aria-checked")).toBe("false");

    await user.click(box("quiz"));
    expect(box("Select all").getAttribute("aria-checked")).toBe("mixed");
    await user.click(box("party"));
    await user.click(button("Import 2 events"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent()).toMatchObject({ name: "Fall", calendarId: "", update: '["essay"]', restore: '["party"]' });
  });

  it("sends nothing twice while it waits", async () => {
    const user = await preview([row("essay")]);
    let answer!: (value: Awaited<ReturnType<typeof actions.importUploadAction>>) => void;
    mocked.importUploadAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await user.click(button("Import 1 event"));
    await user.click(button("Import 1 event"));
    expect(mocked.importUploadAction).toHaveBeenCalledOnce();
    // React keeps every later action waiting for this one, also in the next test.
    await act(async () => answer({ ok: true, data: undefined }));
  });

  it("ticks and unticks everything except deleted events", async () => {
    const user = await preview([row("essay"), row("quiz"), row("party", "deleted")]);
    await user.click(box("Select all"));
    expect(button("Import 0 events").disabled).toBe(true);
    await user.click(box("Select all"));
    expect(button("Import 2 events").disabled).toBe(false);
    expect(box("party").getAttribute("aria-checked")).toBe("false");
  });

  it("keeps the choice when saving fails", async () => {
    mocked.importUploadAction.mockRejectedValue(new Error("offline"));
    const user = await preview([row("essay"), row("quiz")]);
    await user.click(box("quiz"));
    await user.click(button("Import 1 event"));
    expect((await screen.findByRole("alert")).textContent).toContain("may already be saved");
    expect(box("quiz").getAttribute("aria-checked")).toBe("false");

    // Closing must not claim that nothing was saved.
    await user.keyboard("{Escape}");
    const question = screen.getByRole("alertdialog", { name: "Close this import?" });
    expect(question.textContent).toContain("may already be saved");
    await user.click(within(question).getByRole("button", { name: "Keep choosing" }));

    // The same id tells the server that this is the same import.
    mocked.importUploadAction.mockResolvedValue({ ok: true, data: "saved before" });
    await user.click(button("Import 1 event"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const ids = mocked.importUploadAction.mock.calls.map(([data]) => (data as FormData).get("newId"));
    expect(ids).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), ids[0]]);
  });

  it("asks before it throws the choice away", async () => {
    const user = await preview([row("essay")]);
    await user.keyboard("{Escape}");
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Keep choosing" }));
    expect(box("essay")).toBeDefined();
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Choose what to import"));

    await user.keyboard("{Escape}");
    await user.click(button("Discard"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocked.importUploadAction).not.toHaveBeenCalled();
  });

  it("says so when nothing changed, and lists events that can't be read", async () => {
    const user = await preview([], { problems: [{ title: "Lab", message: "Its date can't be read." }] });
    expect(await screen.findByText(/already matches/)).toBeDefined();
    expect(screen.getByText("Lab: Its date can't be read.")).toBeDefined();
    await user.click(screen.getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

it("asks to check the letters of a file in an older text format", async () => {
  await preview([row("Prüfung")], { hasUncertainLetters: true });
  expect(screen.getByText(/Check that letters such as é and ü look right/)).toBeTruthy();
  cleanup();
  await preview([row("Prüfung")]);
  expect(screen.queryByText(/Check that letters/)).toBeNull();
});
