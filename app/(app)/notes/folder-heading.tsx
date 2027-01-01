"use client";

import { PencilIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/auth/form-parts";
import { DeleteButton } from "@/components/delete-button";
import { Button } from "@/components/ui/button";
import type { NoteFolderWithCount } from "@/db/queries/note-folders";
import { actionError } from "@/lib/action-error";

import { FolderDialog } from "./folder-dialog";
import { deleteFolderAction } from "./organize-actions";

const RENAME_ID = "rename-folder";

function explainDelete({ name, noteCount }: NoteFolderWithCount): string {
  if (noteCount === 0) return `“${name}” is empty. This can't be undone.`;
  const notes = noteCount === 1 ? "The note in it stays" : `The ${noteCount} notes in it stay`;
  return `“${name}” will be deleted. ${notes}, without a folder. This can't be undone.`;
}

/** The name of the open folder, and what can be done with it. */
export function FolderHeading({ id, folder }: { id: string; folder: NoteFolderWithCount }) {
  const router = useRouter();
  const [isRenaming, setIsRenaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, startDeleting] = useTransition();
  // Next.js keeps a page that you leave, so an open dialog or an old error would still be there.
  useLayoutEffect(
    () => () => {
      setIsRenaming(false);
      setError(null);
    },
    [],
  );

  function remove() {
    setError(null);
    startDeleting(async () => {
      try {
        const result = await deleteFolderAction(folder.id);
        if (!result.ok) return setError(result.error);
        toast.success("Folder deleted");
        router.replace("/notes");
      } catch (reason) {
        setError(actionError(reason, "The folder wasn't deleted. Check your connection and try again."));
      }
    });
  }

  return (
    <div className="mb-3 flex flex-col gap-2">
      <div className="flex items-center">
        <h2 id={id} dir="auto" className="min-w-0 truncate text-lg font-extrabold">
          {folder.name}
        </h2>
        <Button
          id={RENAME_ID}
          variant="ghost"
          size="icon"
          aria-haspopup="dialog"
          aria-label={`Rename ${folder.name}`}
          className="ml-2"
          onClick={() => setIsRenaming(true)}
        >
          <PencilIcon aria-hidden />
        </Button>
        <DeleteButton
          name={folder.name}
          question="Delete this folder?"
          explanation={explainDelete(folder)}
          disabled={isDeleting}
          className=""
          onConfirm={remove}
        />
      </div>
      <FormError>{error}</FormError>
      {isRenaming && (
        <FolderDialog
          folder={folder}
          onClose={() => setIsRenaming(false)}
          onSaved={() => toast.success("Folder renamed")}
          returnFocus={() => document.getElementById(RENAME_ID)?.focus()}
        />
      )}
    </div>
  );
}
