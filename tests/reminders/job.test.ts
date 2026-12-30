import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/jobs/morning-email/route";
import { turnOffMorningEmailAction } from "@/app/turn-off-email/actions";
import { db } from "@/db";
import { lockForJob } from "@/db/locks";
import { isEmailDown, markEmailWorking } from "@/db/queries/email-status";
import { claimMornings, listMorningTasks, releaseMornings } from "@/db/queries/reminders";
import { reminderEmails, tasks, user, userProfiles } from "@/db/schema";
import { EmailServiceDown, sendEmail, type Email } from "@/lib/email/send";
import { runMorningEmails } from "@/lib/reminders/send";

import { collide } from "../db/race";
import { testUserFactory } from "../users";
import { oneJobAtATime } from "./one-job-at-a-time";

// Only the sending itself is replaced. The services have their own tests.
vi.mock("@/lib/email/send", async (original) => ({
  ...(await original<typeof import("@/lib/email/send")>()),
  sendEmail: vi.fn(),
  canSendEmail: () => true,
}));
vi.mock("@/db/queries/reminders", async (original) => {
  const queries = await original<typeof import("@/db/queries/reminders")>();
  return {
    ...queries,
    listMorningTasks: vi.fn(queries.listMorningTasks),
    releaseMornings: vi.fn(queries.releaseMornings),
  };
});
// No test waits for the pause between two tries.
vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
const sent = vi.mocked(sendEmail);

oneJobAtATime();
const createUser = testUserFactory();
/** 8 AM in New York. No other test file turns the morning email on. */
const NOW = new Date("2027-03-10T13:00:00Z");
const NEXT_DAY = new Date("2027-03-11T13:00:00Z");

async function student(profile: Partial<typeof userProfiles.$inferInsert> = {}, isVerified = true) {
  const userId = await createUser();
  await db.update(user).set({ emailVerified: isVerified }).where(eq(user.id, userId));
  const [row] = await db
    .insert(userProfiles)
    .values({ userId, timezone: "America/New_York", morningEmail: true, ...profile })
    .returning();
  return { userId, token: row.unsubscribeToken, email: `${userId}@example.test` };
}
const addTask = (userId: string, title: string, extra: Partial<typeof tasks.$inferInsert> = {}) =>
  db.insert(tasks).values({ userId, title, dueDate: "2027-03-10", position: "n", ...extra });
const inbox = () => sent.mock.calls.map(([email]) => email);
const emailTo = (address: string) => inbox().find(({ to }) => to === address) as Email;

beforeEach(() => {
  sent.mockReset().mockResolvedValue(undefined);
  vi.stubEnv("BETTER_AUTH_URL", "https://study.example");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await markEmailWorking();
});

describe("who gets an email", () => {
  it("sends each student their own tasks, once a morning", async () => {
    const [ada, ben] = [await student(), await student()];
    await addTask(ada.userId, "Ada's essay");
    await addTask(ben.userId, "Ben's quiz");

    expect(await runMorningEmails(NOW)).toEqual({ sent: 2, failed: 0, left: 0 });
    expect(emailTo(ada.email)).toMatchObject({
      subject: "1 task due today",
      text: expect.stringContaining("- Ada's essay"),
      unsubscribeUrl: `https://study.example/turn-off-email?token=${ada.token}`,
    });
    expect(emailTo(ada.email).text + emailTo(ada.email).html).not.toContain("Ben");
    expect(emailTo(ben.email).text).not.toContain("Ada");

    expect(await runMorningEmails(NOW)).toEqual({ sent: 0, failed: 0, left: 0 });
    expect(await runMorningEmails(NEXT_DAY)).toMatchObject({ sent: 2 });
  });

  it("leaves out everyone else", async () => {
    const off = await student({ morningEmail: false });
    const asleep = await student({ timezone: "America/Los_Angeles" });
    const unverified = await student({}, false);
    for (const { userId } of [off, asleep, unverified]) await addTask(userId, "Essay");
    await student();

    expect(await runMorningEmails(NOW)).toEqual({ sent: 0, failed: 0, left: 0 });
    // The one without a task gets the email of this morning if there is one later.
    expect(await db.$count(reminderEmails)).toBe(0);
  });

  it("lists only what is open and due", async () => {
    const { userId, email } = await student();
    await addTask(userId, "Finished", { status: "done", completedAt: new Date() });
    await addTask(userId, "Archived", { archivedAt: new Date() });
    await addTask(userId, "Next week", { dueDate: "2027-03-17" });
    await addTask(userId, "Long ago", { dueDate: "2027-03-08" });
    await addTask(userId, "No date", { dueDate: null });
    // From 7 AM yesterday until the end of Friday in New York.
    await addTask(userId, "Just before", { dueDate: null, dueAt: new Date("2027-03-09T11:59:00Z") });
    await addTask(userId, "Saturday", { dueDate: null, dueAt: new Date("2027-03-13T05:00:00Z") });
    expect(await runMorningEmails(NOW)).toMatchObject({ sent: 0 });

    await addTask(userId, "Yesterday", { dueDate: "2027-03-09" });
    await addTask(userId, "Friday", { dueDate: "2027-03-12" });
    await runMorningEmails(NOW);
    expect(emailTo(email).text.match(/^- .*/gm)).toEqual(["- Friday (Friday)", "- Yesterday"]);
  });

  it("isn't stopped by a timezone that nobody knows", async () => {
    await student({ timezone: "Mars/Olympus" });
    const { userId } = await student();
    await addTask(userId, "Essay");
    expect(await runMorningEmails(NOW)).toMatchObject({ sent: 1 });
  });
});

describe("limits and failures", () => {
  async function students(count: number) {
    const all = [];
    for (let i = 0; i < count; i++) {
      const one = await student();
      await addTask(one.userId, "Essay");
      all.push(one);
    }
    return all;
  }

  it("never claims a student twice, even in runs at the same time", async () => {
    const [first] = await students(5);
    const runs = await collide(
      async (tx) => {
        // Stands in for a run that has claimed one student and isn't finished yet.
        await lockForJob(tx, "morning-email");
        await tx.insert(reminderEmails).values({ userId: first.userId, localDate: "2027-03-10", createdAt: NOW });
      },
      () => Promise.all([1, 2].map(() => claimMornings(NOW, { perRun: 3, perDay: 100 }))),
      2,
    );
    const ids = runs.flat().map(({ userId }) => userId);
    expect(ids).toHaveLength(4);
    expect(new Set([...ids, first.userId]).size).toBe(5);
  });

  it("stays under the limit of the last 24 hours, for all students together", async () => {
    await students(3);
    expect(await claimMornings(NOW, { perRun: 50, perDay: 2 })).toHaveLength(2);
    expect(await claimMornings(NOW, { perRun: 50, perDay: 2 })).toHaveLength(0);
    // A day and a minute later there is room again.
    const later = new Date(NOW.getTime() + 24 * 60 * 60_000 + 60_000);
    expect(await claimMornings(later, { perRun: 50, perDay: 2 })).toHaveLength(2);
  });

  it("goes on after an address that is refused", async () => {
    await students(2);
    sent.mockRejectedValueOnce(new Error("Gmail didn't send the email (550)."));
    expect(await runMorningEmails(NOW)).toEqual({ sent: 1, failed: 1, left: 0 });
  });

  it("stops when no email gets through, and tries the others again in the next run", async () => {
    const all = await students(3);
    sent.mockRejectedValueOnce(new EmailServiceDown("Gmail's daily sending limit is reached."));
    expect(await runMorningEmails(NOW)).toEqual({ sent: 0, failed: 1, left: 2 });
    expect(await isEmailDown()).toBe(true);

    expect(await runMorningEmails(NOW)).toEqual({ sent: 2, failed: 0, left: 0 });
    const rows = await db.select().from(reminderEmails).where(inArray(reminderEmails.userId, all.map(({ userId }) => userId)));
    expect(rows).toHaveLength(3);
  });

  it("loses nobody when the database fails before an email was sent", async () => {
    await students(3);
    const gone = new Error("Connection terminated unexpectedly");
    vi.mocked(listMorningTasks).mockRejectedValueOnce(gone);
    vi.mocked(releaseMornings).mockRejectedValueOnce(gone).mockRejectedValueOnce(gone);
    await expect(runMorningEmails(NOW)).rejects.toThrow(gone);
    expect(sent).not.toHaveBeenCalled();
    expect(await runMorningEmails(NOW)).toEqual({ sent: 3, failed: 0, left: 0 });
  });

  it("gives back only the mornings it is asked to", async () => {
    const [ada, ben] = await students(2);
    const today = await claimMornings(NOW, { perRun: 50, perDay: 100 });
    const tomorrow = await claimMornings(NEXT_DAY, { perRun: 50, perDay: 100 });
    expect([today.length, tomorrow.length]).toEqual([2, 2]);
    await releaseMornings(tomorrow.filter(({ userId }) => userId === ada.userId));
    const kept = await db.select().from(reminderEmails).where(inArray(reminderEmails.userId, [ada.userId, ben.userId]));
    expect(kept.map(({ userId, localDate }) => [userId, localDate]).sort()).toEqual(
      [[ada.userId, "2027-03-10"], [ben.userId, "2027-03-10"], [ben.userId, "2027-03-11"]].sort(),
    );
  });

  it("deletes old records", async () => {
    const { userId } = await student();
    await db.insert(reminderEmails).values({ userId, localDate: "2027-03-01", createdAt: new Date("2027-03-01T13:00:00Z") });
    await runMorningEmails(NOW);
    expect(await db.$count(reminderEmails, eq(reminderEmails.userId, userId))).toBe(0);
  });
});

describe("starting the job", () => {
  const start = (authorization?: string) =>
    POST(new Request("https://study.example/api/jobs/morning-email", { method: "POST", headers: authorization ? { authorization } : {} }));

  it("needs the secret", async () => {
    vi.stubEnv("CRON_SECRET", "a-secret-of-this-app");
    expect((await start()).status).toBe(401);
    expect((await start("Bearer a-secret-of-this-apq")).status).toBe(401);
    expect((await start("Bearer a-secret-of-this-app")).status).toBe(200);
  });

  it.each([undefined, ""])("is closed when the secret is %j", async (secret) => {
    vi.stubEnv("CRON_SECRET", secret);
    expect((await start("Bearer ")).status).toBe(401);
    expect((await start("Bearer undefined")).status).toBe(401);
  });
});

describe("the link that turns it off", () => {
  const isOn = async (userId: string) =>
    (await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)))[0].morningEmail;

  it("only turns off the email, and only for the student it was sent to", async () => {
    const [ada, ben] = [await student(), await student()];
    const [before] = await db.select().from(userProfiles).where(eq(userProfiles.userId, ada.userId));
    expect(await turnOffMorningEmailAction(ada.token)).toEqual({ ok: true });
    const [after] = await db.select().from(userProfiles).where(eq(userProfiles.userId, ada.userId));
    expect(after).toEqual({ ...before, morningEmail: false });
    expect(await isOn(ben.userId)).toBe(true);
  });

  it.each([randomUUID(), "", null, { token: 1 }])("does nothing for %j", async (token) => {
    const { userId } = await student();
    expect(await turnOffMorningEmailAction(token)).toEqual({ ok: false });
    expect(await turnOffMorningEmailAction(userId)).toEqual({ ok: false });
    expect(await isOn(userId)).toBe(true);
  });
});
