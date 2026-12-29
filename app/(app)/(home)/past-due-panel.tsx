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
import type { Due } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";
import { formatDate } from "@/lib/calendar/agenda";
import { focusFirst } from "@/lib/focus-first";
import type { PastDueTask } from "@/lib/home/agenda";
import { useNow } from "@/lib/hooks/use-now";
import { dayIn } from "@/lib/journal/day";
import { dueChange, dueOn } from "@/lib/tasks/new-date";

import { changeDueAction, moveTaskAction, type ActionResult } from "../tasks/actions";
import { NewDateItems } from "../tasks/new-date-items";
import { focusDay, fromPickerDate, toPickerDate } from "../tasks/picker-date";
import { cardRow, HomePanel } from "./home-card";

const UNREACHABLE = "That didn't save. Check your connection and try again.";
/** Reading a message and reaching its button takes longer than the usual 4 seconds. */
const UNDO_TIME = 10_000;

function focusNext(button: string | null) {
  if (button) focusFirst(button);
  // The page itself, without scrolling to its top.
  else document.getElementById("main-content")?.focus({ preventScroll: true });
}

/**
 * Past due tasks, one per line, each with two ways out of the list. Past `max`, a link says how
 * many more there are. Nothing at all when nothing is past due, so the panel never scolds anyone
 * for no reason.
 *
 * It stays on the page while it is empty, so that an Undo that fails still has a place to say so.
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
  const [tasks, hideTask] = useOptimistic(savedTasks, (current, taskId: string) =>
    current.filter((task) => task.id !== taskId),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The task stays after the dialog closes, because its name is still there while it fades out.
  const [choosingFor, setChoosingFor] = useState<PastDueTask | null>(null);
  const [isChoosing, setIsChoosing] = useState(false);
  const hasActed = useRef(false);
  const shown = tasks.slice(0, max);
  const dateButton = (taskId: string) => `${id}-date-${taskId}`;
  const doneButton = (taskId: string) => `${id}-done-${taskId}`;

  // The button that was pressed goes away with its row, and the keyboard focus with it. Home has
  // this panel twice, so only the one that was used may move the focus.
  const nextButton = shown.length > 0 ? doneButton(shown[0].id) : null;
  useEffect(() => {
    if (hasActed.current && document.activeElement === document.body) focusNext(nextButton);
  }, [tasks.length, nextButton]);

  function run(action: () => Promise<ActionResult>, onDone: () => void, hides?: string) {
    setError(null);
    startTransition(async () => {
      if (hides) hideTask(hides);
      try {
        const result = await action();
        if (result.ok) onDone();
        else setError(result.error);
      } catch (reason) {
        setError(actionError(reason, UNREACHABLE));
      }
    });
  }

  function change(
    task: PastDueTask,
    message: string,
    act: () => Promise<ActionResult>,
    undo: () => Promise<ActionResult>,
  ) {
    hasActed.current = true;
    const onUndo = () => run(undo, () => toast.success(`${task.title} is back under Past due`));
    run(
      act,
      () => toast.success(message, { action: { label: "Undo", onClick: onUndo }, duration: UNDO_TIME }),
      task.id,
    );
  }

  const finish = (task: PastDueTask) =>
    change(
      task,
      "Task done",
      () => moveTaskAction(task.id, { status: "done", afterId: null }),
      () => moveTaskAction(task.id, { status: task.status, afterId: null }),
    );

  function postpone(task: PastDueTask, day: string) {
    const next: Due = dueOn(day);
    change(
      task,
      `Due ${formatDate(day, { weekday: "long", month: "short", day: "numeric" })}`,
      () => changeDueAction(task.id, dueChange(task, next)),
      () => changeDueAction(task.id, dueChange(next, task)),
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
            <Link href="/tasks" className={`${cardRow} min-w-0 grow basis-52`}>
              <TasksArt />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                <span className="font-bold wrap-anywhere">{task.title}</span>{" "}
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
                <DropdownMenuContent align="end">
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
      </ul>
      <Dialog open={isChoosing} onOpenChange={setIsChoosing}>
        <DialogContent
          className="w-fit"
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
            <DialogDescription className="wrap-anywhere">{choosingFor?.title}</DialogDescription>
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
