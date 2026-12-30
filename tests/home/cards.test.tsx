// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { FocusCard } from "@/app/(app)/(home)/focus-card";
import { UpcomingList } from "@/components/calendar/upcoming-list";

afterEach(cleanup);

const links = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("the upcoming days", () => {
  const item = (title: string, kind: "task" | "event" = "task") => ({
    key: title,
    id: title,
    kind,
    title,
    when: "Due",
  });

  it("are links to the calendar, and say what is a task and what is an event", () => {
    render(
      <UpcomingList
        days={[{ day: "2026-01-03", items: [item("Books"), item("Study group", "event")] }]}
        today="2026-01-02"
        daysAhead={7}
      />,
    );
    expect(screen.getByText("Next 7 days")).toBeTruthy();
    // Today has nothing on it, so it isn't there.
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
    const day = screen.getByRole("link", { name: "Tomorrow, Jan 3" });
    expect(day.getAttribute("href")).toBe("/calendar?date=2026-01-03");
    expect(screen.getByText("Books").closest("li")?.textContent).toBe("Task:Books Due");
    expect(screen.getByText("Study group").closest("li")?.textContent).toContain("Event:");
  });

  it("start with five, and continue at the first new link", async () => {
    const days = Array.from({ length: 7 }, (_, i) => ({ day: `2026-01-0${2 + i}`, items: [item("A")] }));
    render(<UpcomingList days={days} today="2026-01-02" daysAhead={7} />);
    expect(links()).toHaveLength(5);
    await userEvent.click(screen.getByRole("button", { name: "Show 2 more days" }));
    expect(links()).toHaveLength(7);
    expect(document.activeElement?.textContent).toBe("Wed, Jan 7");
  });
});

describe("FocusCard", () => {
  it("shows the open session instead of the last note", () => {
    render(
      <FocusCard
        session={{ heading: "Focus session running", detail: "Work until 9:25 AM" }}
        note={{ nextActionNote: "Question 4", stoppingPointNote: null }}
      />,
    );
    expect(links()).toEqual(["Open session"]);
    expect(screen.queryByText("Question 4")).toBeNull();
  });

  it("shows only the parts of the note that were written", () => {
    render(<FocusCard session={null} note={{ nextActionNote: "Question 4", stoppingPointNote: null }} />);
    expect(screen.getByText("Question 4")).toBeTruthy();
    expect(screen.queryByText("Where I stopped:")).toBeNull();
    expect(links()).toEqual(["Start focus"]);
  });

  it("invites a new student to start", () => {
    render(<FocusCard session={null} note={null} />);
    expect(screen.getByRole("heading", { name: "Ready to study?" })).toBeTruthy();
  });
});
