// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { FocusAlertFields } from "@/components/focus-alert-fields";
import { alertSettings, changeAlertSettings } from "@/lib/focus/alert-settings";

const KEY = "simply-study:focus-alert";
const register = vi.fn();
const requestPermission = vi.fn();
const notification = { permission: "default", requestPermission };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  notification.permission = "default";
  requestPermission.mockReset().mockImplementation(async () => (notification.permission = "granted"));
  register.mockReset().mockResolvedValue({});
  vi.stubGlobal("Notification", notification);
  Object.defineProperty(navigator, "serviceWorker", { value: { register }, configurable: true });
  changeAlertSettings({ chime: true, notification: false });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const chime = () => screen.getByRole("checkbox", { name: "Play a soft chime" });
const notify = () => screen.getByRole("checkbox", { name: "Show a notification" });

it("asks for the permission only when notifications are turned on, and remembers the choice", async () => {
  render(<FocusAlertFields />);
  expect(chime().getAttribute("aria-checked")).toBe("true");
  expect(requestPermission).not.toHaveBeenCalled();
  await userEvent.click(notify());
  expect(notify().getAttribute("aria-checked")).toBe("true");
  await userEvent.click(chime());
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ chime: false, notification: true });
});

it("says what to do when the browser refuses", async () => {
  requestPermission.mockResolvedValue("denied");
  render(<FocusAlertFields />);
  await userEvent.click(notify());
  expect(screen.getByRole("alert").textContent).toContain("Allow them in the browser's settings");
  expect(notify().getAttribute("aria-checked")).toBe("false");
  expect(alertSettings().notification).toBe(false);
});

it("stays off when the file for notifications can't be loaded", async () => {
  register.mockRejectedValue(new TypeError("offline"));
  render(<FocusAlertFields />);
  await userEvent.click(notify());
  expect(screen.getByRole("alert").textContent).toContain("couldn't be turned on");
  expect(alertSettings().notification).toBe(false);

  register.mockResolvedValue({});
  await userEvent.click(notify());
  expect(screen.queryByRole("alert")).toBeNull();
  expect(alertSettings().notification).toBe(true);
});

it("shows notifications as off once the browser took the permission back", () => {
  changeAlertSettings({ notification: true });
  render(<FocusAlertFields />);
  expect(notify().getAttribute("aria-checked")).toBe("false");
});

it("leaves out notifications where the browser has none", () => {
  vi.stubGlobal("Notification", undefined);
  delete (window as { Notification?: unknown }).Notification;
  render(<FocusAlertFields />);
  expect(screen.queryByRole("checkbox", { name: "Show a notification" })).toBeNull();
});

/** The browser tells only the other tabs, so a test has to do both. */
function changeInAnotherTab(settings: object) {
  localStorage.setItem(KEY, JSON.stringify(settings));
  act(() => void window.dispatchEvent(new StorageEvent("storage", { key: KEY })));
}

it("follows a change in another tab", () => {
  render(<FocusAlertFields />);
  changeInAnotherTab({ chime: false, notification: false });
  expect(chime().getAttribute("aria-checked")).toBe("false");
});

it("also follows it while a session runs and no settings are on the screen", async () => {
  expect(alertSettings().chime).toBe(true);
  changeInAnotherTab({ chime: false, notification: true });
  expect(alertSettings()).toEqual({ chime: false, notification: true });

  // The next choice here must not undo the one from there.
  render(<FocusAlertFields />);
  await userEvent.click(chime());
  expect(alertSettings()).toEqual({ chime: true, notification: true });
});

it("keeps the choice for this page when the browser can't store it", async () => {
  const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  render(<FocusAlertFields />);
  await userEvent.click(chime());
  expect(alertSettings().chime).toBe(false);
  set.mockRestore();
});
