// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AgendaList } from "@/app/(app)/(home)/agenda-list";
import { FocusCard } from "@/app/(app)/(home)/focus-card";
import type { AgendaRow } from "@/lib/home/agenda";

afterEach(cleanup);

const row = (title: string, extra: Partial<AgendaRow> = {}): AgendaRow => ({
  key: title,
  id: title,
  kind: "task",
  title,
  href: "/tasks",
  when: "Due today",
  isPastDue: false,
  ...extra,
});
const more = { href: "/calendar", label: "today" };
const links = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("AgendaList", () => {
  it("says in words what is a task, what is an event and what is past due", () => {
    render(
      <AgendaList
        rows={[
          row("Books", { isPastDue: true, when: "Dec 23" }),
          row("Study group", { kind: "event", when: "2:00 PM" }),
        ]}
        max={5}
        more={more}
      />,
    );
    expect(links()).toEqual(["Task:Books Past due · Dec 23", "Event:Study group 2:00 PM"]);
  });

  it("links to the rest when there are more than fit", () => {
    render(<AgendaList rows={[row("A"), row("B"), row("C")]} max={2} more={more} />);
    expect(screen.queryByText("C")).toBeNull();
    expect(screen.getByRole("link", { name: "1 more today" }).getAttribute("href")).toBe("/calendar");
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
