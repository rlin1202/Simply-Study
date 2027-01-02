"use client";

import {
  ArchiveIcon,
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  EllipsisIcon,
  ListChecksIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";

import { TagBadge } from "@/components/tag-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { focusRing } from "@/components/ui/styles";
import type { BoardTask, TaskStatus } from "@/db/queries/tasks";
import { useNow } from "@/lib/hooks/use-now";
import { COLUMNS } from "@/lib/tasks/board";
import { isOverdue } from "@/lib/tasks/deadline";
import type { Move } from "@/lib/tasks/input";

import { Deadline, NextPlanned } from "./deadline";
import { NewDateItems } from "./new-date-items";
import { PriorityBadge } from "./priority-badge";
import { taskHref } from "./use-task-in-address";

const MAX_TAGS = 3;

/** The board moves focus here after a card changes column. */
export const cardMenuId = (taskId: string) => `task-menu-${taskId}`;

/** The view of the task gives the focus back to this. */
export const cardTitleId = (taskId: string) => `task-title-${taskId}`;

export interface CardActions {
  onOpen: (task: BoardTask) => void;
  onEdit: (task: BoardTask) => void;
  onMove: (task: BoardTask, to: Move) => void;
  /** Makes the task due on another day. Only offered once it is past due. */
  onNewDate: (task: BoardTask, day: string) => void;
  /** Moves to the end of another column. */
  onMoveToColumn: (task: BoardTask, status: TaskStatus) => void;
  onArchive: (task: BoardTask) => void;
  onDelete: (task: BoardTask) => void;
}

export function TaskCard({
  task,
  moves,
  actions,
  timeZone,
}: {
  task: BoardTask;
  moves: { up: Move | null; down: Move | null };
  actions: CardActions;
  timeZone: string;
}) {
  const hiddenTags = task.tags.slice(MAX_TAGS);
  return (
    <Card
      className="gap-2 md:hover:border-input"
      // For a mouse or a finger. The keyboard has the link in the title.
      onClick={({ target, currentTarget }) => {
        // React also reports clicks in the open menu, which is drawn outside the card.
        if (!(target instanceof Element) || !currentTarget.contains(target)) return;
        if (!target.closest("a, button")) actions.onOpen(task);
      }}
    >
      <div className="flex items-start gap-2">
        <h3 dir="auto" className="min-w-0 flex-1 text-base font-bold break-words">
          <Link
            id={cardTitleId(task.id)}
            href={taskHref(task.id)}
            prefetch={false}
            // Or a drag that starts here would move the link instead of the card.
            draggable={false}
            onNavigate={(event) => {
              event.preventDefault();
              actions.onOpen(task);
            }}
            className={`${focusRing} rounded-sm`}
          >
            {task.title}
          </Link>
        </h3>
        <CardMenu task={task} moves={moves} actions={actions} timeZone={timeZone} />
      </div>
      {task.tags.length > 0 && (
        <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
          {task.tags.slice(0, MAX_TAGS).map((tag) => (
            <li key={tag.id} className="max-w-full">
              <TagBadge tag={tag} />
            </li>
          ))}
          {hiddenTags.length > 0 && (
            <li>
              <Badge>
                <span aria-hidden>+{hiddenTags.length}</span>
                <span className="sr-only">{hiddenTags.map((tag) => tag.name).join(", ")}</span>
              </Badge>
            </li>
          )}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-muted-foreground tabular-nums empty:hidden">
        {task.checklistTotal > 0 && (
          <span className="flex items-center gap-1.5">
            <ListChecksIcon aria-hidden className="size-3.5" />
            <span className="sr-only">Checklist:</span>
            {task.checklistDone}/{task.checklistTotal}
          </span>
        )}
        <NextPlanned planned={task.planned} timeZone={timeZone} />
        <Deadline task={task} timeZone={timeZone} />
        <PriorityBadge priority={task.priority} isShort />
      </div>
    </Card>
  );
}

function CardMenu({
  task,
  moves,
  actions,
  timeZone,
}: {
  task: BoardTask;
  moves: { up: Move | null; down: Move | null };
  actions: CardActions;
  timeZone: string;
}) {
  const now = useNow();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          id={cardMenuId(task.id)}
          variant="ghost"
          size="icon"
          aria-label={`Actions for ${task.title}`}
          // No higher than the first line of the title, which would leave a gap under a short one.
          className="-my-1.5 -mr-2 touch:-my-2.5"
        >
          <EllipsisIcon aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-labelledby={cardMenuId(task.id)}>
        <DropdownMenuItem onSelect={() => actions.onEdit(task)}>
          <PencilIcon aria-hidden />
          Edit
        </DropdownMenuItem>
        {now !== null && isOverdue(task, now, timeZone) && (
          <NewDateItems
            prefix="Due"
            timeZone={timeZone}
            onChoose={(day) => actions.onNewDate(task, day)}
          />
        )}
        {COLUMNS.filter(({ status }) => status !== task.status).map(({ status, label }) => (
          <DropdownMenuItem key={status} onSelect={() => actions.onMoveToColumn(task, status)}>
            <ArrowRightIcon aria-hidden />
            Move to {label}
          </DropdownMenuItem>
        ))}
        {moves.up && (
          <DropdownMenuItem onSelect={() => moves.up && actions.onMove(task, moves.up)}>
            <ArrowUpIcon aria-hidden />
            Move up
          </DropdownMenuItem>
        )}
        {moves.down && (
          <DropdownMenuItem onSelect={() => moves.down && actions.onMove(task, moves.down)}>
            <ArrowDownIcon aria-hidden />
            Move down
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => actions.onArchive(task)}>
          <ArchiveIcon aria-hidden />
          Archive
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.onDelete(task)}>
          <Trash2Icon aria-hidden />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
