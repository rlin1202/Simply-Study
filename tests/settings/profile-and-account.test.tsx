// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PasswordLink } from "@/app/(app)/settings/account/password-link";
import { canEmailMeAction } from "@/app/(app)/settings/account/actions";
import { ProfileForm } from "@/app/(app)/settings/profile/profile-form";
import { postAuth } from "@/lib/auth/client";

// The endpoints have their own tests against the database. Here only the forms are under test.
vi.mock("@/lib/auth/client", async (original) => ({
  ...(await original<object>()),
  postAuth: vi.fn(),
}));
vi.mock("@/app/(app)/settings/account/actions", () => ({ canEmailMeAction: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const answer = vi.mocked(postAuth);
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);

describe("Profile", () => {
  const account = { firstName: "Ada", lastName: "Lovelace", username: "ada" };

  async function rename(username: string) {
    const user = userEvent.setup();
    render(<ProfileForm account={account} />);
    await user.clear(field("Username"));
    await user.type(field("Username"), username);
    await user.click(screen.getByRole("button", { name: "Save" }));
  }

  it("saves and then shows the username as it was stored", async () => {
    answer.mockResolvedValue(null);
    await rename("Ada_King ");

    expect(answer).toHaveBeenCalledExactlyOnceWith("/update-user", { username: "ada_king" });
    expect(field("Username").value).toBe("ada_king");
    expect(toast.success).toHaveBeenCalledWith("Profile saved");
  });

  it("sends only what was changed, and the two names together", async () => {
    answer.mockResolvedValue(null);
    await rename("ada_king");
    const user = userEvent.setup();
    const save = () => user.click(screen.getByRole("button", { name: "Save" }));

    await save();
    expect(answer).toHaveBeenCalledTimes(1);
    await user.type(field("First name"), "h");
    await save();
    expect(answer).toHaveBeenLastCalledWith("/update-user", { firstName: "Adah", lastName: "Lovelace" });
  });

  it("points at the username when it is taken", async () => {
    answer.mockResolvedValue("USERNAME_IS_ALREADY_TAKEN");
    await rename("grace");

    expect(screen.getByText("This username is taken. Try another.")).toBeTruthy();
    expect(document.activeElement).toBe(field("Username"));
    expect(field("Username").value).toBe("grace");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("sends nothing when a field is not valid", async () => {
    await rename("a b");

    expect(answer).not.toHaveBeenCalled();
    expect(field("Username").getAttribute("aria-invalid")).toBe("true");
  });
});

describe("Password", () => {
  const isAllowed = vi.mocked(canEmailMeAction);
  beforeEach(() => void isAllowed.mockResolvedValue(true));

  async function send() {
    const user = userEvent.setup();
    render(<PasswordLink email="ada@example.test" />);
    await user.click(screen.getByRole("button", { name: "Send link" }));
  }

  it("asks for a link to the account's own email", async () => {
    answer.mockResolvedValue(null);
    await send();

    expect(answer).toHaveBeenCalledExactlyOnceWith("/request-password-reset", {
      email: "ada@example.test",
    });
    expect(screen.getByRole("status").textContent).toContain("on its way");
    expect(screen.getByRole("button", { name: "Send again" })).toBeTruthy();
  });

  it("says so when there were too many attempts", async () => {
    answer.mockResolvedValue("TOO_MANY_REQUESTS");
    await send();

    expect(screen.getByRole("alert").textContent).toContain("Too many attempts");
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("doesn't promise a link once the inbox has had enough", async () => {
    isAllowed.mockResolvedValue(false);
    await send();

    expect(screen.getByRole("alert").textContent).toContain("this one wasn't sent");
    expect(screen.getByRole("status").textContent).toBe("");
    expect(answer).not.toHaveBeenCalled();
  });

  it("says so when the server can't be reached", async () => {
    isAllowed.mockRejectedValue(new Error("lost"));
    await send();

    expect(screen.getByRole("alert").textContent).toContain("Check your connection");
    expect(screen.getByRole("button", { name: "Send link" })).toBeTruthy();
  });
});
