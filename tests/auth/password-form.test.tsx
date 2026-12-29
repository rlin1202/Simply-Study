// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PasswordForm } from "@/app/login/password-form";
import { ResetPasswordForm } from "@/app/reset-password/reset-password-form";
import { SignUpForm } from "@/app/sign-up/sign-up-form";
import { postAuth } from "@/lib/auth/client";

vi.mock("@/lib/auth/client", async (original) => ({
  ...(await original<typeof import("@/lib/auth/client")>()),
  postAuth: vi.fn(),
  openPage: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const mocked = vi.mocked(postAuth);

beforeAll(() => {
  // Radix measures the checkbox, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
beforeEach(() => void mocked.mockReset().mockResolvedValue(null));
afterEach(cleanup);

const input = (label = "Password") => screen.getByLabelText<HTMLInputElement>(label);
const toggle = (name: string) => screen.getByRole("button", { name });

describe("the show password button", () => {
  it.each([
    { page: "login", form: <PasswordForm />, label: "Password" },
    { page: "sign-up", form: <SignUpForm />, label: "Password" },
    { page: "reset", form: <ResetPasswordForm token="abc" />, label: "New password" },
  ])("works with the keyboard and sends nothing: $page", async ({ form, label }) => {
    const user = userEvent.setup();
    render(form);
    expect(input(label).type).toBe("password");

    await user.type(input(label), "correct horse");
    await user.tab();
    expect(document.activeElement).toBe(toggle("Show password"));
    await user.keyboard("{Enter}");
    expect(input(label).type).toBe("text");
    expect(input(label).value).toBe("correct horse");
    expect(document.activeElement).toBe(toggle("Hide password"));
    await user.keyboard(" ");
    expect(input(label).type).toBe("password");
    expect(mocked).not.toHaveBeenCalled();
  });

  it("hides the password before it is sent", async () => {
    const user = userEvent.setup();
    const typeWhenSent: string[] = [];
    mocked.mockImplementation(async () => {
      typeWhenSent.push(input().type);
      return null;
    });
    render(<PasswordForm />);
    await user.type(screen.getByLabelText("Username or email"), "ada");
    await user.click(toggle("Show password"));
    await user.type(input(), "correct horse{Enter}");

    expect(typeWhenSent).toEqual(["password"]);
  });

  it("hides the password when the page is left and opened again", async () => {
    const user = userEvent.setup();
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <PasswordForm />
      </Activity>
    );
    const { rerender } = render(page("visible"));
    await user.click(toggle("Show password"));

    rerender(page("hidden"));
    rerender(page("visible"));

    expect(input().type).toBe("password");
  });
});

describe("Remember me", () => {
  it.each([
    { identifier: "ada", path: "/sign-in/username", field: "username" },
    { identifier: "ada@example.test", path: "/sign-in/email", field: "email" },
  ])("starts ticked and is sent with the $field", async ({ identifier, path, field }) => {
    const user = userEvent.setup();
    render(<PasswordForm />);
    const box = screen.getByRole("checkbox", { name: "Remember me" });
    await user.type(screen.getByLabelText("Username or email"), identifier);
    await user.type(input(), "correct horse{Enter}");

    const sent = { [field]: identifier, password: "correct horse" };
    expect(mocked).toHaveBeenLastCalledWith(path, { ...sent, rememberMe: true });

    await user.click(box);
    await user.click(toggle("Sign in"));
    expect(mocked).toHaveBeenLastCalledWith(path, { ...sent, rememberMe: false });
  });
});

it("reads out the error of the field that already has the focus, and only that one", async () => {
  const user = userEvent.setup();
  render(<PasswordForm />);
  await user.type(screen.getByLabelText("Username or email"), "{Enter}");

  expect(input("Username or email").getAttribute("aria-invalid")).toBe("true");
  expect(input().getAttribute("aria-invalid")).toBe("true");
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(input("Username or email").getAttribute("aria-describedby")).toContain(
    screen.getByRole("alert").id,
  );
});
