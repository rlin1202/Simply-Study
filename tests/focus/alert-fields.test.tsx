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

it("follows a change in another tab", () => {
  render(<FocusAlertFields />);
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: "something else", newValue: null }));
  });
  expect(chime().getAttribute("aria-checked")).toBe("true");
  act(() => {
    window.dispatchEvent(
      new StorageEvent("storage", { key: KEY, newValue: JSON.stringify({ chime: false }) }),
    );
  });
  expect(chime().getAttribute("aria-checked")).toBe("false");
});
