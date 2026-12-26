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
const field = () => screen.getByRole("combobox", { name: "Your timezone" });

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
