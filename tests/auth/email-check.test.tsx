// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { PasswordLink } from "@/app/(app)/settings/account/password-link";
import { ForgotPasswordForm } from "@/app/forgot-password/forgot-password-form";
import { PasswordForm } from "@/app/login/password-form";
import { postAuth } from "@/lib/auth/client";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/app/(app)/settings/account/actions", () => ({ canEmailMeAction: async () => true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/auth/client", async (original) => ({
  ...(await original<typeof import("@/lib/auth/client")>()),
  postAuth: vi.fn(),
  openPage: vi.fn(),
}));

beforeAll(() => {
  // Radix measures the checkbox, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));

function askFromLogin() {
  render(<PasswordForm />);
  type("Username or email", "ada");
  type("Password", "correct horse");
  return press("Sign in");
}

it.each([
  {
    flow: "a forgotten password",
    ask: () => {
      render(<ForgotPasswordForm />);
      type("Email", "ada@example.test");
      return press("Send link");
    },
  },
  {
    flow: "the settings",
    ask: () => {
      render(<PasswordLink email="ada@example.test" />);
      return press("Send link");
    },
  },
  { flow: "a sign-in before the email is confirmed", answer: "EMAIL_NOT_VERIFIED" as const, ask: askFromLogin },
])("looks for the notice twice after an email from $flow", async ({ ask, answer = null }) => {
  vi.mocked(postAuth).mockResolvedValue(answer);
  await ask();
  expect(refresh).not.toHaveBeenCalled();
  act(() => void vi.advanceTimersByTime(3_000));
  expect(refresh).toHaveBeenCalledTimes(1);
  act(() => void vi.advanceTimersByTime(60_000));
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("doesn't look when no email was sent", async () => {
  vi.mocked(postAuth).mockResolvedValue("OTHER");
  await askFromLogin();
  act(() => void vi.advanceTimersByTime(60_000));
  expect(refresh).not.toHaveBeenCalled();
});
