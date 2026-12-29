// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { updateTimezoneAction } from "@/app/(app)/settings/preferences/actions";
import { TimezoneField } from "@/app/(app)/settings/preferences/timezone-field";
import { listTimezones } from "@/lib/settings/timezones";

// The action has its own tests against the database. Here only the field is under test.
vi.mock("@/app/(app)/settings/preferences/actions", () => ({ updateTimezoneAction: vi.fn() }));
const mocked = vi.mocked(updateTimezoneAction);

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("TZ", "Asia/Tokyo");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function show(saved: string) {
  render(<TimezoneField saved={saved} groups={listTimezones(saved)} />);
  return userEvent.setup();
}
const field = () => screen.getByRole("button", { name: /^Your timezone/ });

it("offers the device's timezone and keeps the keyboard focus", async () => {
  mocked.mockResolvedValue({ ok: true });
  const user = show("America/New_York");

  expect(field().textContent).toBe("New York");
  await user.click(screen.getByRole("button", { name: "Use Tokyo" }));

  expect(mocked).toHaveBeenCalledExactlyOnceWith("Asia/Tokyo");
  expect(document.activeElement).toBe(field());
});

it("offers nothing when the device already shows that time", () => {
  show("Asia/Tokyo");
  expect(screen.queryByRole("button", { name: /^Use/ })).toBeNull();
});

it("goes back to the saved timezone and explains when saving fails", async () => {
  mocked.mockRejectedValue(new Error("offline"));
  const user = show("America/New_York");

  await user.click(screen.getByRole("button", { name: "Use Tokyo" }));

  expect((await screen.findByRole("alert")).textContent).toContain("That didn't save");
  await waitFor(() => expect(field().textContent).toBe("New York"));
});

it("finds a timezone by typing a part of its name", async () => {
  mocked.mockResolvedValue({ ok: true });
  const user = show("America/New_York");
  await user.click(field());
  const search = screen.getByRole("combobox", { name: "Search timezones" });
  expect(document.activeElement).toBe(search);
  const active = () =>
    document.getElementById(search.getAttribute("aria-activedescendant") ?? "")?.textContent;
  expect(active()).toBe("New York");

  // The words can come in any order.
  await user.type(search, "paulo sao");
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Sao Paulo"]);

  await user.clear(search);
  await user.type(search, "europe");
  expect(screen.getAllByRole("option").length).toBeGreaterThan(30);
  await user.keyboard("{ArrowUp}{ArrowDown}{ArrowDown}");
  const chosen = screen.getAllByRole("option")[2].textContent;
  expect(active()).toBe(chosen);
  await user.keyboard("{Enter}");

  expect(mocked).toHaveBeenCalledOnce();
  expect(mocked.mock.calls[0][0]).toMatch(/^Europe\//);
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(document.activeElement).toBe(field());
});

it("says when nothing is found, and Enter then changes nothing", async () => {
  const user = show("America/New_York");
  await user.click(field());
  await user.keyboard("atlantis{Enter}");
  expect(screen.queryAllByRole("option")).toEqual([]);
  expect(screen.getByText("Nothing found.")).toBeTruthy();
  expect(mocked).not.toHaveBeenCalled();
});
