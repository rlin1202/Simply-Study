"use client";

import { PencilIcon, TagIcon } from "lucide-react";
import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/auth/form-parts";
import { DeleteButton } from "@/components/delete-button";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { focusRing } from "@/components/ui/styles";
import type { TagWithTaskCount } from "@/db/queries/tags";
import { actionError } from "@/lib/action-error";
import { useFocusFallback } from "@/lib/hooks/use-focus-fallback";
import { toTagColor } from "@/lib/tasks/tag-colors";

import { deleteTagAction } from "./actions";
import { EditTagDialog } from "./edit-tag-dialog";

const countLabel = (count: number) => (count === 1 ? "1 task" : `${count} tasks`);

function explainDelete({ name, taskCount }: TagWithTaskCount): string {
  if (taskCount === 0) return `No task uses “${name}”. This can't be undone.`;
  const tasks = taskCount === 1 ? "The task stays" : "The tasks stay";
  return `“${name}” will be removed from ${countLabel(taskCount)}. ${tasks}. This can't be undone.`;
}

export function TagList({ tags }: { tags: TagWithTaskCount[] }) {
  const listId = useId();
  useFocusFallback(tags.length, listId);
  const [editing, setEditing] = useState<TagWithTaskCount | null>(null);
  const editButton = useRef<HTMLButtonElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, startDeleting] = useTransition();
  // Next.js keeps a page that you leave, so an open dialog or an old error would still be there.
  useLayoutEffect(
    () => () => {
      setEditing(null);
      setError(null);
    },
    [],
  );

  function remove(tag: TagWithTaskCount) {
    setError(null);
    startDeleting(async () => {
      try {
        const result = await deleteTagAction(tag.id);
        if (result.ok) toast.success("Tag deleted");
        else setError(result.error);
      } catch (reason) {
        setError(
          actionError(reason, "That tag wasn't deleted. Check your connection and try again."),
        );
      }
    });
  }

  return (
    // Gets the focus after a tag is deleted, also when it was the last one.
    <div id={listId} tabIndex={-1} role="group" aria-label="Tags" className={`flex flex-col gap-4 rounded-lg ${focusRing}`}>
      <FormError>{error}</FormError>
      {tags.length === 0 ? (
        <EmptyState
          icon={TagIcon}
          heading="No tags yet"
          guidance="Add tags while you create or edit a task. Then change or delete them here."
          action={
            <Button asChild>
              <Link href="/tasks">Go to Tasks</Link>
            </Button>
          }
        />
      ) : (
        <Card>
          <ul className="flex flex-col">
            {tags.map((tag) => (
              <li
                key={tag.id}
                className="flex items-center gap-2 border-border py-1 not-first:border-t"
              >
                {/* On a phone the number goes under the name, which would be cut off beside it. */}
                <span className="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <Badge variant={toTagColor(tag.colorToken)} className="max-w-full min-w-0 shrink">
                    <span className="truncate">{tag.name}</span>
                  </Badge>{" "}
                  <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                    {countLabel(tag.taskCount)}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${tag.name}`}
                  className="ml-auto"
                  onClick={(event) => {
                    editButton.current = event.currentTarget;
                    setEditing(tag);
                  }}
                >
                  <PencilIcon aria-hidden />
                </Button>
                <DeleteButton
                  name={tag.name}
                  question="Delete this tag?"
                  explanation={explainDelete(tag)}
                  disabled={isDeleting}
                  className=""
                  onConfirm={() => remove(tag)}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {editing && (
        <EditTagDialog
          tag={editing}
          onClose={() => setEditing(null)}
          returnFocus={() => editButton.current?.focus()}
        />
      )}
    </div>
  );
}
