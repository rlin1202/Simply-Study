// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/settings/preferences/actions";
import { MorningEmailField } from "@/app/(app)/settings/preferences/morning-email-field";
import * as turnOff from "@/app/turn-off-email/actions";
import { TurnOffForm } from "@/app/turn-off-email/turn-off-form";

vi.mock("@/app/(app)/settings/preferences/actions", () => ({ setMorningEmailAction: vi.fn() }));
vi.mock("@/app/turn-off-email/actions", () => ({ turnOffMorningEmailAction: vi.fn() }));

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("goes back and says so when the setting can't be saved", async () => {
  vi.mocked(actions.setMorningEmailAction).mockRejectedValue(new Error("Failed to fetch"));
  render(<MorningEmailField saved={false} />);
  const box = screen.getByRole("checkbox", { name: "Morning email" });
  await userEvent.click(box);
  expect(actions.setMorningEmailAction).toHaveBeenCalledWith(true);
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
  await waitFor(() => expect(box.getAttribute("aria-checked")).toBe("false"));
});

it("changes nothing when the page is only opened, and then turns the email off", async () => {
  vi.mocked(turnOff.turnOffMorningEmailAction).mockRejectedValueOnce(new Error("Failed to fetch"));
  render(<TurnOffForm token="a-token" />);
  expect(turnOff.turnOffMorningEmailAction).not.toHaveBeenCalled();
  const button = screen.getByRole("button", { name: "Turn it off" });
  await userEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");

  vi.mocked(turnOff.turnOffMorningEmailAction).mockResolvedValue({ ok: true });
  await userEvent.click(button);
  expect(document.activeElement).toBe(await screen.findByText("The morning email is off."));
  expect(turnOff.turnOffMorningEmailAction).toHaveBeenLastCalledWith("a-token");
});
