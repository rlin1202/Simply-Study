import { ArchiveIcon, FolderIcon, PinIcon, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { cache, Suspense } from "react";

import { DocumentCard, DocumentGrid } from "@/components/editor/document-card";
import { ListFocus } from "@/components/editor/list-focus";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { ListSkeleton } from "@/components/editor/skeletons";
import { UnsavedDrafts } from "@/components/editor/unsaved-drafts";
import { EmptyState } from "@/components/empty-state";
import { NotesArt, type SectionIcon } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { KeepPlace } from "@/components/shell/keep-place";
import { Alert } from "@/components/ui/alert";
import { removeOldDeleted } from "@/db/queries/deleted";
import { listNoteFolders } from "@/db/queries/note-folders";
import { listBlankNotes, listNotesIn, type NoteView } from "@/db/queries/notes";
import { isNearlyFull } from "@/db/queries/storage";
import { getUserId, requireProfile } from "@/lib/auth/session";

import { FolderHeading } from "./folder-heading";
import { FolderRow } from "./folder-row";
import { NewNoteButton } from "./new-note-button";
import { NoteMenu } from "./note-menu";
import { NoteSearch } from "./note-search";
import { CURRENT_VIEW_ID, readView, viewHref } from "./view";

type Props = PageProps<"/notes">;

/** `cache` makes the page and its title share one query. */
const loadFolders = cache(listNoteFolders);

const TITLES = { all: "Notes", archived: "Archived notes" };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const userId = params.folder === undefined ? null : await getUserId();
  const folders = userId ? await loadFolders(userId) : [];
  const { view } = readView(params, folders);
  if (view.kind !== "folder") return { title: TITLES[view.kind] };
  return { title: `Notes in ${folders.find(({ id }) => id === view.folderId)!.name}` };
}

/** The notes as cards, all of them or those of one folder. An open note is a page of its own. */
export default function NotesPage({ searchParams }: Props) {
  return (
    <AppPage title="Notes" action={<NewNoteButton />}>
      <ListErrorBoundary what="your notes">
        <Suspense fallback={<ListSkeleton />}>
          <NoteList searchParams={searchParams} />
        </Suspense>
      </ListErrorBoundary>
    </AppPage>
  );
}

const EMPTY: Record<
  NoteView["kind"],
  { icon: SectionIcon | LucideIcon; heading: string; guidance: string; canCreate: boolean }
> = {
  all: {
    icon: NotesArt,
    heading: "No notes yet",
    guidance: "Write down what you want to remember. It saves while you type.",
    canCreate: true,
  },
  folder: {
    icon: FolderIcon,
    heading: "This folder is empty",
    guidance: "Start a note here, or move one here with the menu on its card.",
    canCreate: true,
  },
  archived: {
    icon: ArchiveIcon,
    heading: "No archived notes",
    guidance: "Archive a note with the menu on its card to put it away without deleting it.",
    canCreate: false,
  },
};

const HEADING_ID = "note-list-heading";

async function NoteList({ searchParams }: Pick<Props, "searchParams">) {
  const { userId, timezone } = await requireProfile();
  const [params, folders, blank, isAccountNearlyFull] = await Promise.all([
    searchParams,
    loadFolders(userId),
    listBlankNotes(userId),
    isNearlyFull(userId, "notes"),
    removeOldDeleted(userId, "notes"),
  ]);
  const { view, isMissing } = readView(params, folders);
  // Blank ones take room too, and only what is listed can be deleted.
  const notes = await listNotesIn(userId, view, isAccountNearlyFull);

  const folder = view.kind === "folder" ? folders.find(({ id }) => id === view.folderId) : undefined;
  const names = new Map(folders.map(({ id, name }) => [id, name]));
  const choices = folders.map(({ id, name }) => ({ id, name }));
  const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: timezone });
  const { canCreate, ...empty } = EMPTY[view.kind];
  return (
    <>
      <UnsavedDrafts blank={blank} kind="note" owner={userId} />
      <NoteSearch timezone={timezone}>
        <FolderRow folders={choices} view={view} />
        <ListFocus shown={`${viewHref(view)} ${notes.length}`} fallback={CURRENT_VIEW_ID} />
        {isMissing && (
          <Alert className="mb-4">That folder isn&apos;t there any more. These are all your notes.</Alert>
        )}
        {folder && <FolderHeading key={folder.id} id={HEADING_ID} folder={folder} />}
        {notes.length === 0 ? (
          <EmptyState {...empty} action={canCreate && <NewNoteButton />} />
        ) : (
          <section key={viewHref(view)} aria-labelledby={HEADING_ID}>
            {!folder && (
              <h2 id={HEADING_ID} className="sr-only">
                {view.kind === "archived" ? "Archived notes" : "All notes"}
              </h2>
            )}
            <KeepPlace />
            <DocumentGrid>
              {notes.map(({ id, title, excerpt, lastEditedAt, ...place }) => {
                const name = title || "Untitled note";
                // In a folder, every card would say the same.
                const folderName = !folder && place.folderId && names.get(place.folderId);
                return (
                  <DocumentCard
                    key={id}
                    href={`/notes/${id}`}
                    title={name}
                    excerpt={excerpt}
                    menu={<NoteMenu noteId={id} title={name} place={place} folders={choices} />}
                  >
                    <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-muted-foreground tabular-nums">
                      {place.isPinned && !place.isArchived && (
                        <span className="flex items-center gap-1">
                          <PinIcon aria-hidden className="size-3.5" />
                          Pinned
                        </span>
                      )}
                      <time dateTime={lastEditedAt.toISOString()}>{day.format(lastEditedAt)}</time>
                      {folderName && (
                        <span className="flex min-w-0 items-center gap-1">
                          <FolderIcon aria-hidden className="size-3.5 shrink-0" />
                          <span className="sr-only">In folder </span>
                          <span dir="auto" className="truncate">
                            {folderName}
                          </span>
                        </span>
                      )}
                    </p>
                  </DocumentCard>
                );
              })}
            </DocumentGrid>
          </section>
        )}
      </NoteSearch>
    </>
  );
}
