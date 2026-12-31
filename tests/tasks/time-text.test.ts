import { describe, expect, it } from "vitest";

import { formatTime } from "@/lib/calendar/agenda";
import { partsToText, readTime, toParts } from "@/lib/tasks/time-text";

describe("readTime", () => {
  it.each([
    ["9:30 am", "09:30"],
    ["9:30AM", "09:30"],
    [" 9.30 a.m. ", "09:30"],
    ["9:30\u202fPM", "21:30"],
    ["930p", "21:30"],
    ["1130 am", "11:30"],
    ["9am", "09:00"],
    ["12 am", "00:00"],
    ["12:05 AM", "00:05"],
    ["12 pm", "12:00"],
    ["11:59 pm", "23:59"],
    ["21:30", "21:30"],
    ["2130", "21:30"],
    ["13", "13:00"],
    ["0:15", "00:15"],
    ["00:00", "00:00"],
    ["２１：３０", "21:30"],
    ["٢١:٣٠", "21:30"],
    ["۲۱:۳۰", "21:30"],
    ["９：３０ＰＭ", "21:30"],
    ["14h30", "14:30"],
    ["14 h", "14:00"],
    ["14:30 Uhr", "14:30"],
    ["14 Uhr", "14:00"],
  ])("reads %j as %s", (text, time) => expect(readTime(text)).toEqual({ time }));

  it.each([
    ["9:30", "9:30", "09:30"],
    ["09:30", "9:30", "09:30"],
    ["12", "12:00", "00:00"],
    ["9h30", "9:30", "09:30"],
  ])("asks for AM or PM after %j instead of guessing", (text, shown, morning) => {
    const error = `Add AM or PM: ${shown} AM or ${shown} PM.`;
    expect(readTime(text)).toEqual({ error, morning });
  });

  it.each(["24:00", "9:60 am", "13 pm", "21:30 pm", "0 am", "9:3 am", "9:30 xm", "noon", "-9 am", "9:30 am pm", "am"])(
    "refuses %j",
    (text) => expect(readTime(text)).toEqual({ error: "Enter a time such as 9:30 AM or 21:30." }),
  );

  it("takes an empty text as no time", () => expect(readTime("  ")).toEqual({ error: null }));
});

it("writes every minute of the day so that it reads back the same, as other screens show it", () => {
  for (let i = 0; i < 24 * 60; i++) {
    const moment = new Date(Date.UTC(2027, 0, 15, 0, i));
    const time = moment.toISOString().slice(11, 16);
    const text = partsToText(toParts(time));
    expect(readTime(text)).toEqual({ time });
    expect(text).toBe(formatTime(moment, "UTC").replace(/\s/g, " "));
  }
});
