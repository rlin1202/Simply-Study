"use client";

import { cn } from "cn";
import {
  BellIcon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  ListTodoIcon,
  PlusIcon,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { UpcomingList } from "@/components/calendar/upcoming-list";
import { AppPage } from "@/components/shell/app-page";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { focusRing } from "@/components/ui/styles";
import type { CalendarTask } from "@/db/queries/calendar";
import type { UploadedCalendar } from "@/db/queries/calendar-import";
import type { Reminder } from "@/db/queries/own-reminders";
import type { Tag } from "@/db/queries/tasks";
import { backStepGone } from "@/lib/back-step";
import { formatDate, groupByDay } from "@/lib/calendar/agenda";
import { weekOf } from "@/lib/calendar/day-layout";
import { toDate, toDayNumber } from "@/lib/calendar/days";
import { addMonths, type EventEntry } from "@/lib/calendar/month";
import { UPCOMING_DAYS, type UpcomingDay } from "@/lib/calendar/upcoming";
import { focusFirst } from "@/lib/focus-first";
import { useNow } from "@/lib/hooks/use-now";
import { dayIn } from "@/lib/journal/day";
import { useLatestReminders, useShareReminders, type LoadedReminders } from "@/lib/reminders/latest";
import type { ReminderEntry } from "@/lib/reminders/place";
import type { TaskFormValues } from "@/lib/tasks/input";

import { ReminderDialog } from "../reminders/reminder-dialog";
import { PlanDialog, type PlanTarget } from "../tasks/plan-dialog";
import { TaskDialog } from "../tasks/task-dialog";
import { CalendarList } from "./calendar-list";
import { agendaItem, DayAgenda, editEventId, editReminderId, planId, type CalendarEvent } from "./day-agenda";
import { EventDialog, type EditedEvent } from "./event-dialog";
import { HoursGrid } from "./hours-grid";
import { MonthGrid } from "./month-grid";
import { UploadDialog } from "./upload-dialog";

const NEW_ID = "calendar-new";

const monthOf = (day: string) => day.slice(0, 7);

const VIEWS = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
] as const;
type View = (typeof VIEWS)[number]["value"];

/** The month is the normal view, so it isn't in the address. */
const addressOf = (day: string, view: View) =>
  `/calendar?date=${day}${view === "month" ? "" : `&view=${view}`}`;

/** The day that the arrows beside the title lead to. */
const stepFrom = (day: string, view: View, direction: 1 | -1): string =>
  view === "month"
    ? addMonths(day, direction)
    : toDate(toDayNumber(day) + direction * (view === "week" ? 7 : 1));

function titleOf(view: View, day: string, length: "short" | "long"): string {
  if (view === "month") return formatDate(day, { month: length, year: "numeric" });
  if (view === "day") {
    return formatDate(day, { weekday: length, month: length, day: "numeric", year: "numeric" });
  }
  const week = weekOf(day);
  const [first, last] = [week[0], week[6]];
  const start = formatDate(first, { month: "short", day: "numeric" });
  const isOneMonth = monthOf(first) === monthOf(last);
  const end = formatDate(last, { ...(!isOneMonth && { month: "short" }), day: "numeric" });
  return `${start} to ${end}, ${last.slice(0, 4)}`;
}

/**
 * What to focus once another month or day is there, as a CSS selector. The page can be drawn anew
 * with the new month, which loses keyboard focus, so this has to live outside of it.
 */
let focusAfterLoad: { day: string; selector: string } | null = null;
const requestFocus = (day: string, selector: string | null) => {
  focusAfterLoad = selector === null ? null : { day, selector };
};

/** A day can be on the page twice, and only one of the two is visible at this width. */
function focusOn(root: HTMLElement | null, selector: string): boolean {
  const found = [...(root?.querySelectorAll<HTMLElement>(selector) ?? [])];
  const target = found.find((element) => element.offsetParent) ?? found[0];
  target?.focus();
  return target !== undefined;
}

export function CalendarScreen({
  days,
  today,
  timeZone,
  events,
  entries,
  tasks,
  tags,
  loaded,
  reminderEntries,
  calendars,
  isCut,
  pastDueCount,
  upcoming,
}: {
  /** The 42 days of the grid. */
  days: string[];
  today: string;
  timeZone: string;
  events: CalendarEvent[];
  entries: EventEntry[];
  tasks: CalendarTask[];
  /** For the form of a new task. */
  tags: Tag[];
  loaded: LoadedReminders;
  /** When they come on these days. */
  reminderEntries: ReminderEntry[];
  calendars: UploadedCalendar[];
  /** All open tasks that are past due, however old. */
  /** Whether there were too many events to show them all. */
  isCut: boolean;
  pastDueCount: number;
  upcoming: UpcomingDay[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("date");
  const view = VIEWS.find(({ value }) => value === params.get("view"))?.value ?? "month";
  const [isLoading, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const headingId = useId();
  /** The open form. `edited` is null for a new event. */
  const [form, setForm] = useState<{ edited: EditedEvent | null } | null>(null);
  /** The open form for planned time, and the row it was opened from. */
  const [planning, setPlanning] = useState<{ target: PlanTarget; itemKey: string } | null>(null);
  /** The open form for a reminder, and the row it was opened from. Both are null for a new one. */
  const [reminding, setReminding] = useState<
    { reminder: Reminder; itemKey: string } | { reminder: null; itemKey: null } | null
  >(null);
  const [isAddingTask, setIsAddingTask] = useState(false);
  /** The day of what was just saved, to focus once the form has closed. */
  const savedDay = useRef<string | null>(null);
  // Next.js hides a page instead of unmounting it, so Back would otherwise leave this open.
  useLayoutEffect(
    () => () => {
      setForm(null);
      setPlanning(null);
      setReminding(null);
      setIsAddingTask(false);
    },
    [],
  );
  const now = useNow();
  useShareReminders(loaded);
  const reminders = useLatestReminders(loaded);

  // The second week always lies in the month, whatever weekday the month starts on.
  const month = monthOf(days[7]);
  // The address holds the selected day, so a reload and the Back button keep it.
  const fallback = monthOf(today) === month ? today : `${month}-01`;
  const selected = requested && monthOf(requested) === month && days.includes(requested) ? requested : fallback;

  const eventsById = useMemo(() => new Map(events.map((event) => [event.id, event])), [events]);
  const remindersById = useMemo(
    () => new Map(reminders.map((reminder) => [reminder.id, reminder])),
    [reminders],
  );
  const itemsByDay = useMemo(() => {
    const range = { from: days[0], to: days[days.length - 1] };
    return groupByDay(entries, tasks, range, timeZone, reminderEntries);
  }, [entries, tasks, days, timeZone, reminderEntries]);

  useEffect(() => {
    // The address can change a moment before the new month is here. Then this isn't the day yet.
    if (focusAfterLoad?.day !== selected) return;
    focusOn(root.current, focusAfterLoad.selector);
    focusAfterLoad = null;
  }, [month, selected]);

  function select(day: string, focus: string | null) {
    const address = addressOf(day, view);
    if (monthOf(day) === month) {
      // Everything about this month is already here, so don't ask the server again. The month's
      // six weeks also have every day of the weeks that its days are in.
      window.history.replaceState(null, "", address);
      // The list of another day is drawn anew, so what has the focus in this one goes away. An event
      // over midnight is in both.
      if (focus && (!focusOn(root.current, focus) || day !== selected)) requestFocus(day, focus);
      return;
    }
    requestFocus(day, focus);
    startTransition(() => router.push(address, { scroll: false }));
  }

  const selectAndFocus = (day: string) => select(day, `[data-day="${day}"]`);

  function onEventSaved(day: string) {
    const edited = form?.edited;
    setForm(null);
    // An event that stayed on its day keeps its button, and that is where the focus returns to. A
    // series can have moved away from this day, and a changed date gets another button.
    if (edited && !edited.seriesId && days.includes(day) && day === selected) return;
    showSaved(day);
  }

  /** A deadline or a reminder that is over from the start is hardly ever meant. */
  const comingDay = selected < today ? today : selected;

  function onTaskAdded({ dueDate, dueAt }: TaskFormValues) {
    const day = dueAt ? dayIn(timeZone, new Date(dueAt)) : dueDate;
    if (day) {
      toast.success("Task added");
      showSaved(day);
    } else toast.success("Task added. Without a due date, it is only on the Tasks page.");
  }

  function showSaved(day: string) {
    savedDay.current = day;
    if (day === selected) return;
    if (monthOf(day) === month) return select(day, null);
    // Another month is a new step, and the form that is closing takes its own away first.
    void backStepGone().then(() => select(day, `[data-day="${day}"]`));
  }

  function returnFocus(event: Event) {
    event.preventDefault();
    const day = savedDay.current;
    savedDay.current = null;
    if (day && focusOn(root.current, `[data-day="${day}"]`)) return;
    if (planning) focusFirst(planId(planning.itemKey), NEW_ID);
    else if (reminding?.itemKey) focusFirst(editReminderId(reminding.itemKey), NEW_ID);
    else focusFirst(...(form?.edited ? [editEventId(form.edited.itemKey)] : []), NEW_ID);
  }

  const stepButton = (label: string, direction: 1 | -1, icon: React.ReactNode) => (
    <Button
      variant="outline"
      size="icon"
      aria-label={`${label} ${view}`}
      data-step={direction}
      onClick={() => select(stepFrom(selected, view, direction), `[data-step="${direction}"]`)}
    >
      {icon}
    </Button>
  );

  return (
    <AppPage
      title="Calendar"
      action={
        <div className="flex gap-2">
          <UploadDialog calendars={calendars} />
          <NewMenu
            onEvent={() => setForm({ edited: null })}
            onTask={() => setIsAddingTask(true)}
            onReminder={() => setReminding({ reminder: null, itemKey: null })}
          />
        </div>
      }
    >
      {error && (
        <Alert variant="destructive" className="mb-3">
          <CircleAlertIcon aria-hidden />
          {error}
        </Alert>
      )}
      {isCut && (
        <Alert className="mb-3">
          <CircleAlertIcon aria-hidden />
          There is too much here to show it all. Hide or delete a calendar, or delete reminders, to see the
          rest.
        </Alert>
      )}
      <div ref={root} className="grid items-start gap-6 min-[1440px]:grid-cols-[1fr_320px] min-[1440px]:grid-rows-[auto_auto_1fr]">
        <section aria-labelledby={headingId} aria-busy={isLoading} className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={headingId} aria-live="polite" className="min-w-0 flex-1 text-lg font-extrabold">
              <span className={view === "month" ? "max-[359px]:hidden" : "max-md:hidden"}>
                {titleOf(view, selected, "long")}
              </span>
              <span className={view === "month" ? "min-[360px]:hidden" : "text-base md:hidden"}>
                {titleOf(view, selected, "short")}
              </span>
            </h2>
            <div
              role="group"
              aria-label="View"
              className="flex gap-1 rounded-md bg-muted p-1 max-md:order-first max-md:w-full"
            >
              {VIEWS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={view === value}
                  onClick={() => window.history.replaceState(null, "", addressOf(selected, value))}
                  className={cn(
                    focusRing,
                    "min-h-7 flex-1 rounded-sm px-3 text-sm text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:font-bold aria-pressed:text-foreground forced-colors:aria-pressed:border touch:min-h-11",
                    // On a phone the week already shows one day at a time.
                    value === "day" && view !== "day" && "max-md:hidden",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button variant="outline" data-today onClick={() => select(today, "[data-today]")}>
              Today
            </Button>
            {stepButton("Previous", -1, <ChevronLeftIcon aria-hidden />)}
            {stepButton("Next", 1, <ChevronRightIcon aria-hidden />)}
          </div>
          {view === "month" ? (
            <MonthGrid
              labelledBy={headingId}
              days={days}
              month={month}
              today={today}
              now={now}
              timeZone={timeZone}
              selected={selected}
              itemsByDay={itemsByDay}
              eventsById={eventsById}
              remindersById={remindersById}
              onSelect={selectAndFocus}
            />
          ) : (
            <HoursGrid
              view={view}
              today={today}
              now={now}
              timeZone={timeZone}
              selected={selected}
              itemsByDay={itemsByDay}
              eventsById={eventsById}
              remindersById={remindersById}
              onSelect={selectAndFocus}
              onOpen={(day, itemKey) => select(day, agendaItem(itemKey))}
            />
          )}
        </section>
        {/* As high as all rows, so a day with a lot on it leaves no gap under the month. */}
        <div className="min-w-0 min-[1440px]:row-span-3">
          <DayAgenda
            // A new day starts without the last one's open question or busy button.
            key={selected}
            day={selected}
            now={now}
            timeZone={timeZone}
            items={itemsByDay.get(selected) ?? []}
            eventsById={eventsById}
            remindersById={remindersById}
            onEditReminder={(reminder, itemKey) => setReminding({ reminder, itemKey })}
            onEdit={({ key, eventId, occurrence, firstDay }, { seriesId }) =>
              setForm({ edited: { itemKey: key, eventId, occurrence, firstDay, seriesId } })
            }
            onPlan={(target, itemKey) => setPlanning({ target, itemKey })}
          />
        </div>
        <UpcomingList
          days={upcoming}
          today={today}
          daysAhead={UPCOMING_DAYS}
          pastDueCount={pastDueCount}
          onSelect={selectAndFocus}
        />
        <CalendarList calendars={calendars} onError={setError} />
      </div>
      {planning && (
        <PlanDialog
          target={planning.target}
          // Work comes before the deadline, so not on the day that is open.
          day={today}
          timeZone={timeZone}
          onClose={() => setPlanning(null)}
          onSaved={(day) => {
            setPlanning(null);
            showSaved(day ?? selected);
          }}
          returnFocus={returnFocus}
        />
      )}
      {reminding && (
        <ReminderDialog
          reminder={reminding.reminder}
          day={comingDay}
          timeZone={timeZone}
          onClose={() => setReminding(null)}
          onSaved={(day) => {
            setReminding(null);
            // One that was edited can be on many days, so the calendar stays where it is.
            if (!reminding.reminder) showSaved(day);
          }}
          returnFocus={returnFocus}
        />
      )}
      {isAddingTask && (
        <TaskDialog
          taskId={null}
          day={comingDay}
          tags={tags}
          timeZone={timeZone}
          onClose={() => setIsAddingTask(false)}
          onSaved={onTaskAdded}
          returnFocus={returnFocus}
        />
      )}
      {form && (
        <EventDialog
          edited={form.edited}
          day={selected}
          timeZone={timeZone}
          onClose={() => setForm(null)}
          onSaved={onEventSaved}
          returnFocus={returnFocus}
        />
      )}
    </AppPage>
  );
}

function NewMenu(props: { onEvent: () => void; onTask: () => void; onReminder: () => void }) {
  const { onEvent, onTask, onReminder } = props;
  /** The menu fades out behind the form. Its button may not take the focus back after that. */
  const opensForm = useRef(false);
  const choose = (open: () => void) => () => {
    opensForm.current = true;
    open();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button id={NEW_ID}>
          <PlusIcon aria-hidden />
          New
          {/* On the narrowest phones the title needs the room. */}
          <ChevronDownIcon aria-hidden className="max-[359px]:hidden" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        aria-labelledby={NEW_ID}
        onCloseAutoFocus={(event) => {
          if (opensForm.current) event.preventDefault();
          opensForm.current = false;
        }}
      >
        <DropdownMenuItem onSelect={choose(onEvent)}>
          <CalendarIcon aria-hidden />
          Event
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={choose(onTask)}>
          <ListTodoIcon aria-hidden />
          Task
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={choose(onReminder)}>
          <BellIcon aria-hidden />
          Reminder
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
