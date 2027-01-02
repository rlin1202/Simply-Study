import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { focusFirst } from "@/lib/focus-first";
import { useBackgroundAction } from "@/lib/hooks/use-background-action";
import { useIsOpen } from "@/lib/hooks/use-is-open";

import type { Result } from "./result";
import { notDeleted, useRemoveItem } from "./use-remove-item";

/** Which form is open. `item` is null for a new one. */
type Opened<Item> = { form: "name" } | { form: "item"; item: Item | null };

/**
 * What the page of a deck and the page of a quiz have in common: a name that can be changed, a list
 * whose items can be added, edited and deleted one by one, and a button that deletes all of it.
 */
export function useItemList<Item>({
  names,
  length,
  newButton,
  listHref,
  deleteAll,
  deleteItem,
}: {
  /** Such as "Deck" and "Card". */
  names: { all: string; item: string };
  length: number;
  /** The id of the button that adds an item. It gets the focus when no item is left. */
  newButton: string;
  /** Where to go once all of it is deleted. */
  listHref: "/flashcards" | "/flashcards/quizzes";
  deleteAll: () => Promise<Result>;
  deleteItem: (id: string) => Promise<Result>;
}) {
  const router = useRouter();
  const [opened, setOpened] = useState<Opened<Item> | null>(null);
  const openedFrom = useRef<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { failed, isRemoving, removeItem, deleteId } = useRemoveItem({
    name: names.item,
    length,
    buttons: [newButton],
    deleteItem,
  });
  const isOpen = useIsOpen();
  const [isDeletingAll, startDeleting] = useBackgroundAction();
  // Next.js keeps a page that you leave, so an open form or an old error would still be there.
  useLayoutEffect(
    () => () => {
      setOpened(null);
      setError(null);
    },
    [],
  );

  return {
    opened,
    error,
    failed,
    isDeleting: isDeletingAll || isRemoving,
    open(what: Opened<Item>) {
      openedFrom.current = document.activeElement as HTMLElement | null;
      setOpened(what);
    },
    close: () => setOpened(null),
    returnFocus(event?: Event) {
      event?.preventDefault();
      if (openedFrom.current?.isConnected) openedFrom.current.focus();
      else focusFirst(newButton);
    },
    removeAll() {
      setError(null);
      const refuse = (problem: string) => {
        if (isOpen()) setError(problem);
        else toast.error(problem);
      };
      startDeleting(async () => {
        try {
          const result = await deleteAll();
          if (!result.ok) return refuse(result.error);
          toast.success(`${names.all} deleted`);
          // A student who has left already stays where they are, which can be the list.
          if (isOpen()) router.replace(listHref);
          else router.refresh();
        } catch (reason) {
          refuse(notDeleted(names.all, reason));
        }
      });
    },
    removeItem,
    deleteId,
  };
}
