// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PastDueList } from "@/app/(app)/(home)/agenda-list";
import { FocusCard } from "@/app/(app)/(home)/focus-card";
import { UpcomingDayCard } from "@/components/calendar/upcoming-day";

afterEach(cleanup);

const links = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("PastDueList", () => {
  it("says in words that a task is past due, and links to the rest", () => {
    const tasks = [
      { id: "1", title: "Books", when: "Dec 23" },
      { id: "2", title: "Quiz", when: "9:59 AM" },
    ];
    render(<PastDueList tasks={tasks} max={1} />);
    expect(links()).toEqual(["Books Past due · Dec 23", "1 more past due"]);
  });
});

describe("UpcomingDayCard", () => {
  const item = (title: string, kind: "task" | "event" = "task") => ({
    key: title,
    id: title,
    kind,
    title,
    when: "Due today",
  });
  const show = (items: ReturnType<typeof item>[], max?: number) =>
    render(
      <UpcomingDayCard items={items} max={max} emptyText="Nothing today.">
        <a href="/calendar">Today, Jan 2</a>
      </UpcomingDayCard>,
    );

  it("says in words what is a task and what is an event", () => {
    show([item("Books"), item("Study group", "event")]);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Today, Jan 2");
    expect(screen.getByText("Books").closest("li")?.textContent).toBe("Task:Books Due today");
    expect(screen.getByText("Study group").closest("li")?.textContent).toContain("Event:");
  });

  it("counts what doesn't fit, and says when a day is empty", () => {
    show([item("A"), item("B"), item("C")], 2);
    expect(screen.queryByText("C")).toBeNull();
    expect(screen.getByText("1 more")).toBeTruthy();
    cleanup();
    show([]);
    expect(screen.getByText("Nothing today.")).toBeTruthy();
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
