import { useId, useLayoutEffect, useState } from "react";
import { toast } from "sonner";

import { actionError } from "@/lib/action-error";
import { useBackgroundAction } from "@/lib/hooks/use-background-action";
import { useFocusFallback } from "@/lib/hooks/use-focus-fallback";
import { useIsOpen } from "@/lib/hooks/use-is-open";

import type { Result } from "./result";

/**
 * Deletes the items of a list one by one. `failed` says which one wasn't deleted, so that the message
 * stands there. The delete button of the next item gets the focus, for a student who tidies up.
 */
export function useRemoveItem({
  name,
  length,
  buttons,
  deleteItem,
}: {
  /** Such as "Card". */
  name: string;
  length: number;
  /** The ids of buttons that get the focus when no item is left. */
  buttons: string[];
  deleteItem: (id: string) => Promise<Result>;
}) {
  const listId = useId();
  const [failed, setFailed] = useState<{ id: string; error: string } | null>(null);
  const [isRemoving, startRemoving] = useBackgroundAction();
  /** The one that stands where the deleted one was. */
  const [neighbor, setNeighbor] = useState<string | null>(null);
  const isOpen = useIsOpen();
  /** The id of an item's delete button. */
  const deleteId = (id: string) => `${listId}-delete-${id}`;
  useFocusFallback(length, ...(neighbor ? [deleteId(neighbor)] : []), ...buttons);
  // Next.js keeps a page that you leave, and an old error would still be there.
  useLayoutEffect(() => () => setFailed(null), []);

  function removeItem(id: string, items: readonly { id: string }[]) {
    const place = items.findIndex((item) => item.id === id);
    setNeighbor((items[place + 1] ?? items[place - 1])?.id ?? null);
    setFailed(null);
    const refuse = (error: string) => {
      if (isOpen()) setFailed({ id, error });
      // The student has left, so the message goes where it can be seen.
      else toast.error(error);
    };
    startRemoving(async () => {
      try {
        const result = await deleteItem(id);
        if (!result.ok) return refuse(result.error);
        toast.success(`${name} deleted`);
      } catch (reason) {
        refuse(notDeleted(name, reason));
      }
    });
  }
  return { failed, isRemoving, removeItem, deleteId };
}

export const notDeleted = (name: string, reason: unknown) =>
  actionError(reason, `The ${name.toLowerCase()} wasn't deleted. Check your connection and try again.`);
