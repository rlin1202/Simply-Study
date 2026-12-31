import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/jobs/morning-email/route";
import { db } from "@/db";
import { lockForJob } from "@/db/locks";
import { markEmailWorking } from "@/db/queries/email-status";
import { createReminder, deleteReminder, finishReminder, listReminders, updateReminder } from "@/db/queries/own-reminders";
import { claimReminderEmails, listEmailedReminders, releaseReminderEmails } from "@/db/queries/reminder-emails";
import { reminderEmails, reminders, tasks, user, userProfiles } from "@/db/schema";
import { EmailServiceDown, sendEmail } from "@/lib/email/send";
import { runMorningEmails, runReminderEmails } from "@/lib/reminders/send";

import { collide } from "../db/race";
import { testUserFactory } from "../users";
import { oneJobAtATime } from "./one-job-at-a-time";

// Only the sending itself is replaced. The services have their own tests.
vi.mock("@/lib/email/send", async (original) => ({
  ...(await original<typeof import("@/lib/email/send")>()),
  sendEmail: vi.fn(),
  canSendEmail: () => true,
}));
vi.mock("@/db/queries/reminder-emails", async (original) => {
  const queries = await original<typeof import("@/db/queries/reminder-emails")>();
  return {
    ...queries,
    listEmailedReminders: vi.fn(queries.listEmailedReminders),
    releaseReminderEmails: vi.fn(queries.releaseReminderEmails),
  };
});
// No test waits for the pause between two tries.
vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
const sent = vi.mocked(sendEmail);

oneJobAtATime();
const createUser = testUserFactory();
/** Years before the time in other test files, whose reminders the job must not find. */
const at = (time: string, day = "2021-03-10") => new Date(`${day}T${time}:00Z`);
const EARLY = at("08:00");
const LIMITS = { perRun: 50, perDay: 200, perDayWithMornings: 300, perStudent: 10 };
const NOTHING = { sent: 0, failed: 0, left: 0 };

async function student(isVerified = true) {
  const userId = await createUser();
  await db.update(user).set({ emailVerified: isVerified }).where(eq(user.id, userId));
  return userId;
}
const timesAt = (startsAt: Date, rrule: string | null = null) => ({ isAllDay: false, startsAt, timezone: "UTC", rrule, rruleUntilAt: null });
const add = async (userId: string, title: string, time = "09:00", { rrule = null as string | null, byEmail = true } = {}) =>
  (await createReminder(userId, title, timesAt(at(time), rrule), byEmail, EARLY))!;
const inbox = () => sent.mock.calls.map(([{ to, subject }]) => [to.split("@")[0], subject]);
const nextEmail = async (id: string) =>
  (await db.select().from(reminders).where(eq(reminders.id, id)))[0].nextEmailAt;

beforeEach(() => {
  sent.mockReset().mockResolvedValue(undefined);
  vi.stubEnv("BETTER_AUTH_URL", "https://study.example");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await markEmailWorking();
});

describe("who gets an email", () => {
  it("sends each student their own reminders, once for each time", async () => {
    const [ada, ben] = [await student(), await student()];
    const daily = await add(ada, "Ada's break", "09:00", { rrule: "FREQ=DAILY" });
    await add(ada, "Ada's call", "09:10");
    await add(ben, "Ben's rent");

    expect(await runReminderEmails(at("08:59"))).toEqual(NOTHING);
    expect(await runReminderEmails(at("09:15"))).toEqual({ ...NOTHING, sent: 2 });
    expect(inbox().sort()).toEqual([[ada, "2 reminders"], [ben, "Reminder: Ben's rent"]].sort());
    const toAda = sent.mock.calls.map(([email]) => email).find(({ to }) => to.startsWith(ada))!;
    expect(toAda.text).toContain("- Ada's break (Wed, Mar 10, 9:00 AM)\n- Ada's call (Wed, Mar 10, 9:10 AM)");
    expect(toAda.text + toAda.html).not.toContain("Ben");

    expect(await runReminderEmails(at("09:30"))).toEqual(NOTHING);
    expect(await nextEmail(daily)).toEqual(at("09:00", "2021-03-11"));
    expect(await runReminderEmails(at("09:00", "2021-03-11"))).toEqual({ ...NOTHING, sent: 1 });
  });

  it("leaves out everyone else", async () => {
    const ada = await student();
    await add(await student(false), "Unverified address");
    await add(ada, "Without an email", "09:00", { byEmail: false });
    const done = await add(ada, "Done already");
    await db.update(reminders).set({ doneUntil: at("09:00") }).where(eq(reminders.id, done));
    await deleteReminder(ada, await add(ada, "Deleted"));
    expect(await runReminderEmails(at("09:15"))).toEqual(NOTHING);
  });

  it("sends nothing about long ago after an outage, and goes on from there", async () => {
    const ada = await student();
    await add(ada, "Once");
    const daily = await add(ada, "Daily", "09:00", { rrule: "FREQ=DAILY" });
    expect(await runReminderEmails(at("16:00", "2021-03-13"))).toEqual(NOTHING);
    expect(await nextEmail(daily)).toEqual(at("09:00", "2021-03-14"));
    expect((await listReminders(ada, at("16:00", "2021-03-13"))).map(({ due }) => due)).not.toContain(null);
  });

  it("follows an edit", async () => {
    const ada = await student();
    const id = await add(ada, "Call");
    const save = async (title: string, time: string, byEmail: boolean) => {
      const [{ version }] = await listReminders(ada, EARLY);
      return updateReminder(ada, id, version, title, timesAt(at(time)), byEmail, at("09:05"));
    };
    // Its time has come, but the job hasn't run yet.
    expect(await save("Call home", "09:00", true)).toBe("saved");
    expect(await nextEmail(id)).toEqual(at("09:00"));
    expect(await save("Call home", "10:00", true)).toBe("saved");
    expect(await nextEmail(id)).toEqual(at("10:00"));
    expect(await save("Call home", "10:00", false)).toBe("saved");
    expect(await nextEmail(id)).toBeNull();
  });
});

it("still sends the one that is due when only the last day changes", async () => {
  const ada = await student();
  const id = await add(ada, "Break", "09:00", { rrule: "FREQ=DAILY" });
  const [{ version }] = await listReminders(ada, EARLY);
  const until = { ...timesAt(at("09:00"), "FREQ=DAILY"), rruleUntilAt: at("09:00", "2021-03-20") };
  expect(await updateReminder(ada, id, version, "Break", until, true, at("09:05"))).toBe("saved");
  expect(await runReminderEmails(at("09:15"))).toMatchObject({ sent: 1 });
});

it("has the time of the student's own clock after a move", async () => {
  const ada = await student();
  await db.insert(userProfiles).values({ userId: ada, timezone: "Asia/Tokyo" });
  await add(ada, "Call");
  await runReminderEmails(at("09:00"));
  expect(sent.mock.calls[0][0].text).toContain("Call (Wed, Mar 10, 6:00 PM)");
});

describe("limits and failures", () => {
  it("never claims a reminder twice, even in runs at the same time", async () => {
    for (const userId of [await student(), await student()]) await add(userId, "Call");
    const runs = await collide(
      (tx) => lockForJob(tx, "morning-email"),
      () => Promise.all([1, 2, 3].map(() => claimReminderEmails(at("09:15"), LIMITS))),
      3,
    );
    expect(runs.flat()).toHaveLength(2);
  });

  it("lets nobody get more than their share, and shows the rest in the app", async () => {
    const [ada, ben] = [await student(), await student()];
    for (const time of ["09:00", "10:00", "11:00"]) await add(ada, `At ${time}`, time);
    await add(ben, "Call", "11:00");
    const limits = { ...LIMITS, perStudent: 2 };
    expect(await claimReminderEmails(at("09:00"), limits)).toHaveLength(1);
    expect(await claimReminderEmails(at("10:00"), limits)).toHaveLength(1);
    expect((await claimReminderEmails(at("11:00"), limits)).map(({ userId }) => userId)).toEqual([ben]);
    expect((await listReminders(ada, at("11:00"))).filter(({ due }) => due)).toHaveLength(3);
  });

  it("keeps the others in the queue when there is no room", async () => {
    for (const userId of [await student(), await student(), await student()]) await add(userId, "Call");
    expect(await claimReminderEmails(at("09:00"), { ...LIMITS, perRun: 2 })).toHaveLength(2);
    for (const limit of [{ perDay: 2 }, { perDayWithMornings: 2 }]) {
      expect(await claimReminderEmails(at("09:15"), { ...LIMITS, ...limit })).toHaveLength(0);
    }
    expect(console.warn).toHaveBeenCalledTimes(2);
    expect(await claimReminderEmails(at("09:30"), LIMITS)).toHaveLength(1);
  });

  it("starts with whoever got the fewest today", async () => {
    const [ada, ben] = [await student(), await student()];
    for (const time of ["09:00", "10:00"]) await add(ada, `At ${time}`, time);
    await add(ben, "Call", "10:01");
    expect(await claimReminderEmails(at("09:00"), LIMITS)).toHaveLength(1);
    const claimed = await claimReminderEmails(at("10:15"), { ...LIMITS, perRun: 1 });
    expect(claimed.map(({ userId }) => userId)).toEqual([ben]);
  });

  it("leaves some of the day for the morning emails, and doesn't count those", async () => {
    const [ada, ben] = [await student(), await student()];
    await db.insert(reminderEmails).values({ userId: ada, localDate: "2021-03-10", createdAt: EARLY });
    for (const userId of [ada, ben]) await add(userId, "Call");
    const limits = { ...LIMITS, perDay: 1 };
    expect(await claimReminderEmails(at("09:00"), limits)).toHaveLength(1);
    expect(await claimReminderEmails(at("09:15"), limits)).toHaveLength(0);
  });

  it("has lower limits with Resend", async () => {
    vi.stubEnv("RESEND_API_KEY", "a-test-value");
    vi.stubEnv("EMAIL_FROM", "study@example.test");
    const ada = await student();
    const times = ["09:00", "10:00", "11:00", "12:00"];
    for (const time of times) await add(ada, `At ${time}`, time);
    for (const time of times) await runReminderEmails(at(time));
    expect(sent).toHaveBeenCalledTimes(3);
  });

  it("doesn't take the place of the morning email", async () => {
    const ada = await student();
    await db.insert(userProfiles).values({ userId: ada, timezone: "UTC", morningEmail: true });
    await db.insert(tasks).values({ userId: ada, title: "Essay", dueDate: "2021-03-10", position: "n" });
    await add(ada, "Call");
    expect(await runReminderEmails(at("09:00"))).toMatchObject({ sent: 1 });
    expect(await runMorningEmails(at("09:00"))).toMatchObject({ sent: 1 });
    expect(await runMorningEmails(at("09:15"))).toEqual(NOTHING);
  });

  it("stops when no email gets through, and tries the others again in the next run", async () => {
    for (const userId of [await student(), await student(), await student()]) await add(userId, "Call");
    sent.mockRejectedValueOnce(new EmailServiceDown("Gmail's daily sending limit is reached."));
    expect(await runReminderEmails(at("09:00"))).toEqual({ sent: 0, failed: 1, left: 2 });
    expect(await runReminderEmails(at("09:15"))).toEqual({ ...NOTHING, sent: 2 });
  });

  it("loses nothing when the database fails before an email was sent", async () => {
    const ada = await student();
    const daily = await add(ada, "Daily", "09:00", { rrule: "FREQ=DAILY" });
    const gone = new Error("Connection terminated unexpectedly");
    vi.mocked(listEmailedReminders).mockRejectedValueOnce(gone);
    vi.mocked(releaseReminderEmails).mockRejectedValueOnce(gone).mockRejectedValueOnce(gone);
    await expect(runReminderEmails(at("09:00"))).rejects.toThrow(gone);
    expect([sent.mock.calls.length, await nextEmail(daily), await db.$count(reminderEmails, eq(reminderEmails.userId, ada))]).toEqual([0, at("09:00"), 0]);
    expect(await runReminderEmails(at("09:15"))).toEqual({ ...NOTHING, sent: 1 });
  });

  it("sends nothing when the email was turned off after the claim", async () => {
    const ada = await student();
    const id = await add(ada, "Call");
    const [{ items }] = await claimReminderEmails(at("09:00"), LIMITS);
    expect(await listEmailedReminders(ada, items)).toHaveLength(1);
    await db.update(reminders).set({ byEmail: false }).where(eq(reminders.id, id));
    expect(await listEmailedReminders(ada, items)).toEqual([]);
  });

  it("leaves out what was marked as done after the claim, but not what came later", async () => {
    const id = await add(await student(), "Take a break");
    const [{ userId, items }] = await claimReminderEmails(at("09:15"), LIMITS);
    const later = { reminderId: id, time: at("09:01") };
    expect(await finishReminder(userId, id, items[0].time, at("09:15"))).toBe(true);
    expect((await listEmailedReminders(userId, [...items, later])).map(({ time }) => time)).toEqual([later.time]);
  });

  it("claims a student once a minute, so every email counts toward the limits", async () => {
    const ada = await student();
    await add(ada, "First");
    expect(await claimReminderEmails(at("09:00"), LIMITS)).toHaveLength(1);
    const second = await add(ada, "Second");
    expect(await claimReminderEmails(at("09:00"), LIMITS)).toHaveLength(0);
    expect((await claimReminderEmails(at("09:15"), LIMITS))[0].items[0].reminderId).toBe(second);
  });

  it("has room again a day later", async () => {
    for (const userId of [await student(), await student()]) await add(userId, "Daily", "09:00", { rrule: "FREQ=DAILY" });
    const limits = { ...LIMITS, perDay: 1 };
    expect(await claimReminderEmails(at("09:00"), limits)).toHaveLength(1);
    expect(await claimReminderEmails(at("09:15"), limits)).toHaveLength(0);
    expect(await claimReminderEmails(at("09:01", "2021-03-11"), limits)).toHaveLength(1);
  });

  it("sends at the same minute on the next day", async () => {
    await add(await student(), "Daily", "09:00", { rrule: "FREQ=DAILY" });
    expect(await claimReminderEmails(at("09:00"), LIMITS)).toHaveLength(1);
    expect(await claimReminderEmails(at("09:00", "2021-03-11"), LIMITS)).toHaveLength(1);
  });

  it("gives back only what it is asked to", async () => {
    const [ada, ben] = [await student(), await student()];
    const others = [await add(ada, "Early"), await add(ben, "Call", "10:00"), await add(ada, "Done", "11:00")];
    const daily = await add(ada, "Daily", "10:00", { rrule: "FREQ=DAILY" });
    const turnedOff = await add(ada, "Off", "10:00");
    for (const time of ["09:00", "10:00"]) await claimReminderEmails(at(time, "2021-03-10"), LIMITS);
    // Only theirs, because other test files use the same table at the same time.
    const count = () => db.$count(reminderEmails, inArray(reminderEmails.userId, [ada, ben]));
    const before = await count();
    expect(before).toBe(3);

    // One of the day before at the same minute, which still counts toward the limits.
    await db.insert(reminderEmails).values({ userId: ada, localDate: "2021-03-09", slot: "10:00", createdAt: EARLY });
    await db.update(reminders).set({ byEmail: false }).where(eq(reminders.id, turnedOff));
    const next = at("10:00", "2021-03-11");
    const items = [
      { reminderId: daily, time: at("10:00"), next },
      { reminderId: turnedOff, time: at("10:00"), next: null },
    ];
    await releaseReminderEmails([{ userId: ada, email: "", items, localDate: "2021-03-10", slot: "10:00" }]);

    expect(await nextEmail(daily)).toEqual(at("10:00"));
    expect(await Promise.all([...others, turnedOff].map(nextEmail))).toEqual([null, null, at("11:00"), null]);
    expect(await count()).toBe(before);
  });

  it("puts nothing back over an edit", async () => {
    const ada = await student();
    const id = await add(ada, "Call");
    const claimed = await claimReminderEmails(at("09:00"), LIMITS);
    const [{ version }] = await listReminders(ada, EARLY);
    await updateReminder(ada, id, version, "Call", timesAt(at("12:00")), true, at("09:01"));
    await releaseReminderEmails(claimed);
    expect(await nextEmail(id)).toEqual(at("12:00"));
  });
});

it("keeps a line break in a title out of the subject, and says how many more there are", async () => {
  const [ada, ben] = [await student(), await student()];
  await add(ada, "Call\r\nBcc: someone@example.test");
  for (let i = 0; i < 12; i++) await add(ben, `Reminder ${i}`);
  await runReminderEmails(at("09:00"));
  const emails = new Map(sent.mock.calls.map(([email]) => [email.to.split("@")[0], email]));
  expect(emails.get(ada)!.subject).toBe("Reminder: Call Bcc: someone@example.test");
  expect(emails.get(ben)!.text).toContain("- And 2 more");
});

it("names only the day of a reminder without a time, and is sent at 9 AM", async () => {
  const ada = await student();
  await createReminder(ada, "Buy milk", { ...timesAt(at("09:00")), isAllDay: true }, true, EARLY);
  expect(await runReminderEmails(at("08:59"))).toEqual(NOTHING);
  expect(await runReminderEmails(at("09:00"))).toMatchObject({ sent: 1 });
  expect(sent.mock.calls[0][0].text).toContain("- Buy milk (Wed, Mar 10)");
});

it("the job runs both kinds, and tells nobody whose they are", async () => {
  vi.stubEnv("CRON_SECRET", "a-secret-of-this-app");
  vi.useFakeTimers({ toFake: ["Date"], now: at("09:15") });
  const ada = await student();
  await add(ada, "Call");
  const request = new Request("https://study.example/api/jobs/morning-email", {
    method: "POST",
    headers: { authorization: "Bearer a-secret-of-this-app" },
  });
  const response = await POST(request);
  vi.useRealTimers();
  expect(await response.json()).toEqual({ reminders: { ...NOTHING, sent: 1 }, mornings: NOTHING });
  expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toMatch(new RegExp(`${ada}|Call`));
});
