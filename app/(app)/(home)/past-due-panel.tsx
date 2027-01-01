"use client";

import { CalendarIcon, CircleAlertIcon, ClockIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { TasksArt } from "@/components/illustrations/section-icons";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { monthDialog } from "@/components/ui/styles";
import type { Due } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";
import { formatDate } from "@/lib/calendar/agenda";
import { followUndo } from "@/lib/focus-after-undo";
import { focusFirst } from "@/lib/focus-first";
import type { PastDueTask } from "@/lib/home/agenda";
import { useNow } from "@/lib/hooks/use-now";
import { dayIn } from "@/lib/journal/day";
import { LIMITS } from "@/lib/tasks/limits";
import { dueChange, dueOn } from "@/lib/tasks/new-date";

import { changeDueAction, changeDuesAction, moveTaskAction, type ActionResult } from "../tasks/actions";
import { NewDateItems } from "../tasks/new-date-items";
import { taskHref } from "../tasks/use-task-in-address";
import { focusDay, fromPickerDate, toPickerDate } from "../tasks/picker-date";
import { cardRow, HomePanel } from "./home-card";

const UNREACHABLE = "That didn't save. Check your connection and try again.";
/** Reading a message and reaching its button takes longer than the usual 4 seconds. */
const UNDO_TIME = 10_000;

const dayName = (day: string) =>
  formatDate(day, { weekday: "long", month: "short", day: "numeric" });

function focusNext(button: string | null) {
  if (button) focusFirst(button);
  // The page itself, without scrolling to its top.
  else document.getElementById("main-content")?.focus({ preventScroll: true });
}

/**
 * Past due tasks, one per line, each with two ways out of the list. Past `max`, a link says how
 * many more there are. Nothing at all when nothing is past due, so the panel never scolds anyone
 * for no reason.
 */
export function PastDuePanel({
  tasks: savedTasks,
  max,
  timeZone,
}: {
  tasks: PastDueTask[];
  max: number;
  timeZone: string;
}) {
  const id = useId();
  // A row goes away at once. When the action ends, React uses `savedTasks` again, so a row that
  // the server refused to change comes back by itself.
  const [tasks, hideTasks] = useOptimistic(savedTasks, (current, taskIds: string[]) =>
    current.filter((task) => !taskIds.includes(task.id)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The task stays after the dialog closes, because its name is still there while it fades out.
  const [choosingFor, setChoosingFor] = useState<PastDueTask | null>(null);
  const [isChoosing, setIsChoosing] = useState(false);
  const hasActed = useRef(false);
  /** The task that Undo or a failed change is bringing back, and which button gets the focus. */
  const restored = useRef<{ id: string; button: string; focus: (id: string) => void } | null>(null);
  const shown = tasks.slice(0, max);
  const dateButton = (taskId: string) => `${id}-date-${taskId}`;
  const allButton = `${id}-date-all`;
  const doneButton = (taskId: string) => `${id}-done-${taskId}`;

  // The button that was pressed goes away with its row, and the keyboard focus with it. Home has
  // this panel twice, so only the one that was used may move the focus.
  const nextButton = shown.length > 0 ? doneButton(shown[0].id) : null;
  useEffect(() => {
    if (hasActed.current && document.activeElement === document.body) focusNext(nextButton);
  }, [tasks.length, nextButton]);

  useEffect(() => {
    const back = restored.current;
    if (back === null || !tasks.some((task) => task.id === back.id)) return;
    restored.current = null;
    back.focus(back.button);
  });

  function run(
    action: () => Promise<ActionResult>,
    onDone: () => void,
    onError: (message: string) => void,
    hides?: string[],
  ) {
    setError(null);
    startTransition(async () => {
      if (hides) hideTasks(hides);
      try {
        const result = await action();
        if (result.ok) onDone();
        else onError(result.error);
      } catch (reason) {
        onError(actionError(reason, UNREACHABLE));
      }
    });
  }

  function change(
    changed: PastDueTask[],
    pressed: string,
    message: string,
    act: () => Promise<ActionResult>,
    undo: () => Promise<ActionResult>,
  ) {
    hasActed.current = true;
    const page = location.pathname;
    const onUndo = () => {
      // The message stays when the student goes to another page. The focus is not taken from there.
      if (location.pathname === page) {
        const { id } = changed[0];
        restored.current = { id, button: doneButton(id), focus: followUndo() };
      }
      run(
        undo,
        () => toast.success(`Undone: ${changed.length === 1 ? changed[0].title : `${changed.length} tasks`}`),
        (problem) => {
          restored.current = null;
          // This list may be on another page by now, so the answer goes where the button was.
          toast.error(problem, { duration: UNDO_TIME });
        },
      );
    };
    const focus = followUndo();
    run(
      act,
      () => {
        toast.success(message, { action: { label: "Undo", onClick: onUndo }, duration: UNDO_TIME });
        // On a phone the message is as wide as the window and would cover the button in focus.
        if (matchMedia("(width < 48rem)").matches && document.activeElement?.matches(":focus-visible")) {
          document.activeElement.scrollIntoView({ block: "center" });
        }
      },
      (problem) => {
        // The focus is on the next row by now, where the same key would change another task.
        restored.current = { id: changed[0].id, button: pressed, focus };
        setError(problem);
      },
      changed.map((task) => task.id),
    );
  }

  const finish = (task: PastDueTask) =>
    change(
      [task],
      doneButton(task.id),
      "Task done",
      () => moveTaskAction(task.id, { status: "done", afterId: null }),
      () => moveTaskAction(task.id, { status: task.status, afterId: null, from: "done" }),
    );

  function postpone(task: PastDueTask, day: string) {
    const next: Due = dueOn(day);
    change(
      [task],
      dateButton(task.id),
      `Due ${dayName(day)}`,
      () => changeDueAction(task.id, dueChange(task, next)),
      () => changeDueAction(task.id, dueChange(next, task)),
    );
  }

  const movable = tasks.slice(0, LIMITS.dueChanges);
  function postponeAll(day: string) {
    const next = dueOn(day);
    const changes = movable.map((task) => ({ taskId: task.id, ...dueChange(task, next) }));
    change(
      movable,
      allButton,
      `${movable.length} tasks due ${dayName(day)}`,
      () => changeDuesAction(changes),
      () => changeDuesAction(changes.map(({ taskId, from, to }) => ({ taskId, from: to, to: from }))),
    );
  }

  if (tasks.length === 0 && !error) return null;
  return (
    <HomePanel title="Past due" link={{ href: "/tasks", label: "All tasks" }}>
      {error && (
        <div className="p-3">
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden />
            {error}
          </Alert>
        </div>
      )}
      <ul className="divide-y divide-border">
        {shown.map((task) => (
          // The buttons go under the title where a row is too narrow for both.
          <li key={task.id} className="flex flex-wrap items-center">
            <Link href={taskHref(task.id)} className={`${cardRow} min-w-0 grow basis-52`}>
              <TasksArt />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                <span dir="auto" className="font-bold wrap-anywhere">{task.title}</span>{" "}
                <Badge variant="danger" className="tabular-nums">
                  <ClockIcon aria-hidden />
                  Past due · {task.when}
                </Badge>
              </span>
            </Link>
            <span className="ml-auto flex gap-2 px-3 py-2">
              <Button
                id={doneButton(task.id)}
                variant="outline"
                aria-label={`Done: ${task.title}`}
                onClick={(event) => {
                  // The rows move up, so the second click of a double click lands on the next task.
                  if (event.detail <= 1) finish(task);
                }}
              >
                Done
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    id={dateButton(task.id)}
                    variant="outline"
                    aria-label={`New date: ${task.title}`}
                  >
                    <CalendarIcon aria-hidden />
                    New date
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" aria-labelledby={dateButton(task.id)}>
                  <NewDateItems timeZone={timeZone} onChoose={(day) => postpone(task, day)} />
                  <DropdownMenuItem 
                    onSelect={() => {
                      setChoosingFor(task);
                      setIsChoosing(true);
                    }}
                  >
                    <CalendarIcon aria-hidden />
                    Choose a day…
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          </li>
        ))}
        {tasks.length > max && (
          <li>
            <Link href="/tasks" className={`${cardRow} text-muted-foreground tabular-nums`}>
              {tasks.length - max} more past due
            </Link>
          </li>
        )}
        {tasks.length > 1 && (
          <li className="flex justify-end px-3 py-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button id={allButton} variant="ghost" className="-mr-3 tabular-nums">
                  <CalendarIcon aria-hidden />
                  {/* Counts the ones that the list has no room for too. */}
                  New date for {tasks.length === movable.length ? "all" : "the first"} {movable.length}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" aria-labelledby={allButton}>
                <NewDateItems timeZone={timeZone} onChoose={postponeAll} />
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        )}
      </ul>
      <Dialog open={isChoosing} onOpenChange={setIsChoosing}>
        <DialogContent
          className={monthDialog}
          onOpenAutoFocus={focusDay}
          // The menu item that opened it is gone.
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const button = choosingFor && document.getElementById(dateButton(choosingFor.id));
            if (button) button.focus();
            else focusNext(nextButton);
          }}
        >
          <DialogHeader>
            <DialogTitle>New date</DialogTitle>
            <DialogDescription dir="auto" className="wrap-anywhere">{choosingFor?.title}</DialogDescription>
          </DialogHeader>
          <NewDay
            timeZone={timeZone}
            onChoose={(day) => {
              if (choosingFor) postpone(choosingFor, day);
              setIsChoosing(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </HomePanel>
  );
}

/** A month without the days that are over, because the task would stay past due. */
function NewDay({ timeZone, onChoose }: { timeZone: string; onChoose: (day: string) => void }) {
  const now = useNow();
  if (now === null) return null;
  const today = toPickerDate(dayIn(timeZone, new Date(now)));
  return (
    <Calendar
      mode="single"
      today={today}
      disabled={{ before: today }}
      onSelect={(date) => date && onChoose(fromPickerDate(date))}
    />
  );
}
