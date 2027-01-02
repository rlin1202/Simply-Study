"use client";

import { cn } from "cn";
import { ArchiveIcon, FolderIcon, FolderPlusIcon, type LucideIcon } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { insetFocusRing } from "@/components/ui/styles";
import type { NoteFolder } from "@/db/queries/note-folders";
import type { NoteView } from "@/db/queries/notes";
import { backStepGone } from "@/lib/back-step";

import { FolderDialog } from "./folder-dialog";
import { CURRENT_VIEW_ID, viewHref } from "./view";

const NEW_FOLDER_ID = "new-folder";

/** The ways to look at the notes: all, one folder, or the archive. Each has its own address. */
export function FolderRow({ folders, view }: { folders: NoteFolder[]; view: NoteView }) {
  const router = useRouter();
  const [isAdding, setIsAdding] = useState(false);
  // Next.js keeps a page that you leave, so an open dialog would still be there on return.
  useLayoutEffect(() => () => setIsAdding(false), []);

  // The row scrolls, and the open folder can be outside of it.
  const row = useRef<HTMLUListElement>(null);
  const href = viewHref(view);
  useEffect(() => {
    const current = document.getElementById(CURRENT_VIEW_ID);
    const list = row.current;
    if (!current || !list) return;
    const [link, area] = [current.getBoundingClientRect(), list.getBoundingClientRect()];
    // Not scrollIntoView, which would also move the page.
    if (link.left < area.left || link.right > area.right) {
      list.scrollLeft += link.left - area.left - (area.width - link.width) / 2;
    }
    if (link.top < area.top || link.bottom > area.bottom) {
      list.scrollTop += link.top - area.top - (area.height - link.height) / 2;
    }
  }, [href]);

  const link = (to: NoteView, label: string, Icon?: LucideIcon) => {
    const isCurrent = viewHref(to) === href;
    return (
      <li key={viewHref(to)} className="shrink-0">
        <Link
          id={isCurrent ? CURRENT_VIEW_ID : undefined}
          href={viewHref(to)}
          aria-current={isCurrent ? "page" : undefined}
          className={cn(
            "flex min-h-9 max-w-56 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm hover:bg-accent hover:text-accent-foreground aria-[current=page]:border-primary aria-[current=page]:bg-highlight aria-[current=page]:font-bold aria-[current=page]:text-foreground forced-colors:aria-[current=page]:border-2 touch:min-h-11",
            insetFocusRing,
          )}
        >
          {Icon && <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
          <LinkLabel>{label}</LinkLabel>
        </Link>
      </li>
    );
  };

  return (
    <div className="mb-4 flex items-start gap-2">
      <nav aria-label="Folders" className="min-w-0 flex-1">
        {/* The next line shows a little, so that it can be seen to scroll. */}
        <ul ref={row} className="flex gap-2 overflow-x-auto md:max-h-36 md:flex-wrap md:overflow-y-auto">
          {link({ kind: "all" }, "All notes")}
          {folders.map(({ id, name }) => link({ kind: "folder", folderId: id }, name, FolderIcon))}
          {link({ kind: "archived" }, "Archived", ArchiveIcon)}
        </ul>
      </nav>
      <Button
        id={NEW_FOLDER_ID}
        variant="ghost"
        aria-haspopup="dialog"
        className="max-sm:px-3"
        onClick={() => setIsAdding(true)}
      >
        <FolderPlusIcon aria-hidden />
        {/* On a phone the folders need the width. */}
        <span className="max-sm:sr-only">New folder</span>
      </Button>
      {isAdding && (
        <FolderDialog
          onClose={() => setIsAdding(false)}
          onSaved={({ id }) =>
            // The dialog has a step of its own in the history, which goes away first.
            void backStepGone().then(() => router.push(viewHref({ kind: "folder", folderId: id })))
          }
          returnFocus={() => document.getElementById(NEW_FOLDER_ID)?.focus()}
        />
      )}
    </div>
  );
}

/** Fades while the server is asked, so a press on a slow connection shows at once. */
function LinkLabel({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return (
    <span dir="auto" className={cn("truncate", pending && "opacity-50")}>
      {children}
    </span>
  );
}
