import {
  dayNumberOf,
  partsOf,
  startOfWeek,
  weekdayOf,
  type DayNumber,
  type Weekday,
} from "./days";

type DayTest = (day: DayNumber) => boolean;

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const toWeekday = (code: string) => WEEKDAYS.indexOf(code) as Weekday;

// Counting up to COUNT looks at every day, so it needs a limit. A series that runs for longer
// than ten years is treated as endless.
const MAX_COUNTED_DAYS = 3_660;

/**
 * Turns an RFC 5545 rule into a test: does the series that began on `startDay` have an
 * occurrence on this day? The rule must have passed `readRule` in lib/ics.
 *
 * Testing a day takes the same time however long ago the series began, so showing a month costs
 * O(days shown). Listing the occurrences one after another would cost O(days since the start).
 * COUNT and UNTIL are not checked here: see `lastCountedDay` and `rruleUntilAt`.
 */
export function compileRule(rrule: string, startDay: DayNumber): DayTest {
  const parts = readParts(rrule);
  const listOf = (name: string) => parts.get(name)?.split(",").map(Number);

  const frequency = parts.get("FREQ");
  const interval = Number(parts.get("INTERVAL") ?? 1);
  const firstWeekday = toWeekday(parts.get("WKST") ?? "MO");
  const byMonth = listOf("BYMONTH");
  const byWeekNumber = listOf("BYWEEKNO");
  const byYearDay = listOf("BYYEARDAY");
  const byMonthDay = listOf("BYMONTHDAY");
  const byDay = parts
    .get("BYDAY")
    ?.split(",")
    .map((item) => ({ weekday: toWeekday(item.slice(-2)), position: Number(item.slice(0, -2)) }));
  // Grouped, so a day is looked up once however many days the rule lists. Position 0 means "every".
  const positionsByWeekday = new Map<Weekday, Set<number>>();
  for (const { weekday, position } of byDay ?? []) {
    const positions = positionsByWeekday.get(weekday);
    if (positions) positions.add(position);
    else positionsByWeekday.set(weekday, new Set([position]));
  }
  const bySetPosition = listOf("BYSETPOS");

  const start = partsOf(startDay);

  /** The first day of the day, week, month or year that contains `day`. */
  function periodStart(day: DayNumber): DayNumber {
    if (frequency === "DAILY") return day;
    if (frequency === "WEEKLY") return startOfWeek(day, firstWeekday);
    if (byWeekNumber) return startOfWeekYear(weekYearOf(day, firstWeekday), firstWeekday);
    const { year, month } = partsOf(day);
    return dayNumberOf(year, frequency === "MONTHLY" ? month : 1, 1);
  }

  function periodEnd(first: DayNumber): DayNumber {
    if (frequency === "DAILY") return first;
    if (frequency === "WEEKLY") return first + 6;
    if (byWeekNumber) {
      return startOfWeekYear(weekYearOf(first, firstWeekday) + 1, firstWeekday) - 1;
    }
    const { year, month } = partsOf(first);
    return frequency === "MONTHLY" ? dayNumberOf(year, month + 1, 0) : dayNumberOf(year, 12, 31);
  }

  /** With INTERVAL=2, every other day, week, month or year counts, starting with the first. */
  function isInInterval(day: DayNumber): boolean {
    if (interval === 1) return true;
    let distance: number;
    if (frequency === "DAILY") {
      distance = day - startDay;
    } else if (frequency === "WEEKLY") {
      distance = (periodStart(day) - periodStart(startDay)) / 7;
    } else if (byWeekNumber) {
      distance = weekYearOf(day, firstWeekday) - weekYearOf(startDay, firstWeekday);
    } else {
      const { year, month } = partsOf(day);
      distance = year - start.year;
      if (frequency === "MONTHLY") distance = distance * 12 + month - start.month;
    }
    return distance % interval === 0;
  }

  function isOnWeekday(day: DayNumber): boolean {
    const weekday = weekdayOf(day);
    if (!byDay) {
      // A weekly rule that names no day repeats on the weekday it started on.
      return frequency !== "WEEKLY" || weekday === weekdayOf(startDay);
    }
    const positions = positionsByWeekday.get(weekday);
    if (!positions) return false;
    if (positions.has(0)) return true;
    // "2MO" counts Mondays within the month, or within the year if the rule names no month.
    const { year, month } = partsOf(day);
    const isWithinMonth = frequency === "MONTHLY" || byMonth !== undefined;
    const first = dayNumberOf(year, isWithinMonth ? month : 1, 1);
    const last = isWithinMonth ? dayNumberOf(year, month + 1, 0) : dayNumberOf(year, 12, 31);
    return (
      positions.has(Math.floor((day - first) / 7) + 1) ||
      positions.has(-Math.floor((last - day) / 7) - 1)
    );
  }

  const namesDate = byMonth || byMonthDay || byYearDay || byWeekNumber;
  // A monthly or yearly rule that names no day repeats on the date it started on.
  const repeatsOnStartDate =
    (frequency === "MONTHLY" || frequency === "YEARLY") &&
    !(byDay || byMonthDay || byYearDay || byWeekNumber);

  function isOnDate(day: DayNumber): boolean {
    if (!namesDate && !repeatsOnStartDate) return true;
    const { year, month, dayOfMonth } = partsOf(day);
    if (byMonth && !byMonth.includes(month)) return false;
    if (byMonthDay) {
      const daysInMonth = partsOf(dayNumberOf(year, month + 1, 0)).dayOfMonth;
      if (!includesPosition(byMonthDay, dayOfMonth, daysInMonth)) return false;
    }
    if (byYearDay) {
      const first = dayNumberOf(year, 1, 1);
      const daysInYear = dayNumberOf(year + 1, 1, 1) - first;
      if (!includesPosition(byYearDay, day - first + 1, daysInYear)) return false;
    }
    if (byWeekNumber) {
      const weekYear = weekYearOf(day, firstWeekday);
      const first = startOfWeekYear(weekYear, firstWeekday);
      const weeksInYear = (startOfWeekYear(weekYear + 1, firstWeekday) - first) / 7;
      const week = Math.floor((day - first) / 7) + 1;
      if (!includesPosition(byWeekNumber, week, weeksInYear)) return false;
    }

    if (!repeatsOnStartDate) return true;
    return (
      dayOfMonth === start.dayOfMonth &&
      (frequency === "MONTHLY" || byMonth !== undefined || month === start.month)
    );
  }

  const isCandidate: DayTest = (day) => isInInterval(day) && isOnWeekday(day) && isOnDate(day);
  if (!bySetPosition) return isCandidate;

  // BYSETPOS=-1 means "the last candidate in each period", so it needs the whole period. Days
  // are tested in order, so remembering one period is enough to compute each only once.
  let period: { first: DayNumber; candidates: DayNumber[] } | null = null;
  return (day) => {
    if (!isCandidate(day)) return false;
    const first = periodStart(day);
    if (period?.first !== first) {
      const last = periodEnd(first);
      const candidates: DayNumber[] = [];
      for (let other = first; other <= last; other++) if (isCandidate(other)) candidates.push(other);
      period = { first, candidates };
    }
    const { candidates } = period;
    return includesPosition(bySetPosition, candidates.indexOf(day) + 1, candidates.length);
  };
}

/**
 * The day of the last occurrence of a rule with COUNT. Null if the rule has no COUNT, or if the
 * series is still going after ten years. The start always counts as the first occurrence, and
 * days on which the time does not exist (`isSkipped`) don't count. `onDay` runs for every day
 * looked at, so that a caller can stop the search by throwing.
 */
export function lastCountedDay(
  rrule: string,
  startDay: DayNumber,
  isSkipped: DayTest = () => false,
  onDay: () => void = () => {},
): DayNumber | null {
  const count = Number(readParts(rrule).get("COUNT") ?? 0);
  if (count === 0) return null;

  const isOccurrence = compileRule(rrule, startDay);
  let day = startDay;
  for (let found = 1; found < count; ) {
    day++;
    if (day - startDay > MAX_COUNTED_DAYS) return null;
    onDay();
    if (isOccurrence(day) && !isSkipped(day)) found++;
  }
  return day;
}

/**
 * The time of day that a rule names, in milliseconds. Null for almost every rule: `readRule` adds
 * a time only when the series starts at one that its clock skipped.
 */
export function timeOfDayIn(rrule: string): number | null {
  const parts = readParts(rrule);
  if (!parts.has("BYHOUR")) return null;
  const [hours, minutes, seconds] = ["BYHOUR", "BYMINUTE", "BYSECOND"].map((name) =>
    Number(parts.get(name)),
  );
  return ((hours * 60 + minutes) * 60 + seconds) * 1_000;
}

/** How many days of each occurrence's length follow the calendar. The rest is exact. */
export const durationDaysIn = (rrule: string): number =>
  Number(readParts(rrule).get("X-DURATION-DAYS") ?? 0);

const readParts = (rrule: string) =>
  new Map(rrule.split(";").map((part) => part.split("=") as [string, string]));

/** Whether a list such as `1,-1` contains this position, counted from the start or the end. */
const includesPosition = (list: number[], position: number, total: number): boolean =>
  list.includes(position) || list.includes(position - total - 1);

/** Week 1 is the first week with at least four days in the year, so it contains January 4. */
const startOfWeekYear = (year: number, firstWeekday: Weekday): DayNumber =>
  startOfWeek(dayNumberOf(year, 1, 4), firstWeekday);

/** The year that a day's week belongs to. December 31 can be in week 1 of the next year. */
const weekYearOf = (day: DayNumber, firstWeekday: Weekday): number =>
  partsOf(startOfWeek(day, firstWeekday) + 3).year;
