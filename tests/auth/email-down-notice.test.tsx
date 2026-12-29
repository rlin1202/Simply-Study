import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

import { EmailDownNotice } from "@/components/auth/email-accounts";
import { isEmailDown } from "@/db/queries/email-status";

vi.mock("@/db/queries/email-status", () => ({ isEmailDown: vi.fn() }));
beforeEach(() => {
  vi.mocked(isEmailDown).mockReset();
});

const notice = async () => renderToStaticMarkup(await EmailDownNotice());

it("shows an alert only while emails fail", async () => {
  vi.mocked(isEmailDown).mockResolvedValue(true);
  expect(await notice()).toContain('role="alert"');
  vi.mocked(isEmailDown).mockResolvedValue(false);
  expect(await notice()).toBe("");
});

it("leaves the form alone when the database doesn't answer", async () => {
  vi.mocked(isEmailDown).mockRejectedValue(new Error("no connection"));
  expect(await notice()).toBe("");
});
