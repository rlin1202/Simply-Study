"use client";

import { ArchiveIcon, CircleAlertIcon, FolderIcon, LoaderCircleIcon, SearchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef } from "react";

import { ListSkeleton } from "@/components/editor/skeletons";
import { EmptyState } from "@/components/empty-state";
import { KeepPlace } from "@/components/shell/keep-place";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { focusRing } from "@/components/ui/styles";
import { isComposing } from "@/lib/is-composing";
import { MAX_QUERY_LENGTH, searchWords, splitAtWords } from "@/lib/notes/search";

import { useNoteSearch, type FoundItem, type SearchProblem } from "./use-note-search";
import { useQueryInAddress } from "./use-query-in-address";

/** The search field above the notes. While there is something in it, what was found replaces `children`. */
export function NoteSearch({ timezone, children }: { timezone: string; children: React.ReactNode }) {
  const { text, query, change, searchNow } = useQueryInAddress();
  const { answer, isSearching, retry } = useNoteSearch(query);
  const field = useRef<HTMLInputElement>(null);

  function clear() {
    change("");
    field.current?.focus();
  }

  return (
    <>
      <search className="relative mb-4 block md:max-w-sm">
        <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
          {isSearching ? (
            <LoaderCircleIcon aria-hidden className="size-4 motion-safe:animate-spin" />
          ) : (
            <SearchIcon aria-hidden className="size-4" />
          )}
        </div>
        <Input
          ref={field}
          // Not "search", which has a button of its own in some browsers and not in others.
          type="text"
          enterKeyHint="search"
          aria-label="Search all notes"
          placeholder="Search all notes"
          autoComplete="off"
          maxLength={MAX_QUERY_LENGTH}
          value={text}
          onChange={(event) => change(event.target.value)}
          onKeyDown={(event) => {
            if (isComposing(event)) return;
            if (event.key === "Enter") searchNow();
            if (event.key === "Escape" && text) clear();
          }}
          className="px-9 touch:pr-11"
        />
        {text && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Clear the search"
            className="absolute top-1/2 right-0 -translate-y-1/2"
            onClick={clear}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </search>
      {/* Always there, because screen readers miss a region that comes together with its text. */}
      <p role="status" className="text-sm wrap-anywhere text-muted-foreground not-empty:mb-3">
        {answer && "notes" in answer && <Count of={answer} />}
      </p>
      {!query ? (
        children
      ) : !answer ? (
        <ListSkeleton />
      ) : "problem" in answer ? (
        <Problem problem={answer.problem} retry={retry} />
      ) : answer.notes.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          heading="No notes found"
          guidance="Every word has to be in the title or the text. Try fewer words, or only the start of one."
        />
      ) : (
        <Results notes={answer.notes} words={searchWords(answer.query)} timezone={timezone} />
      )}
    </>
  );
}

/** With the words, because a screen reader says nothing when the same number stands there again. */
function Count({ of: { query, notes, hasMore } }: { of: { query: string; notes: FoundItem[]; hasMore: boolean } }) {
  const count = notes.length;
  return (
    <>
      {hasMore ? `The first ${count} notes` : count === 1 ? "1 note" : `${count} notes`} found for “
      <bdi>{query}</bdi>”{hasMore && ". Add a word to find fewer."}
    </>
  );
}

function Results({ notes, words, timezone }: { notes: FoundItem[]; words: string[]; timezone: string }) {
  const id = useId();
  const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: timezone });
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="sr-only">
        Notes found
      </h2>
      <KeepPlace />
      <ul className="grid gap-2 rounded-lg bg-muted p-2 md:p-4">
        {notes.map(({ id, title, excerpt, lastEditedAt, folderName, isArchived }) => (
          <li key={id} className="min-w-0">
            <Link
              href={`/notes/${id}`}
              className={`flex flex-col gap-1 rounded-md border border-border bg-card p-3 text-card-foreground hover:border-input md:px-4 ${focusRing}`}
            >
              <h3 dir="auto" className="line-clamp-2 text-base wrap-anywhere font-bold">
                <Marked text={title || "Untitled note"} words={title ? words : []} />
              </h3>
              {excerpt && (
                <p dir="auto" className="line-clamp-3 text-sm wrap-anywhere text-muted-foreground">
                  <Marked text={excerpt} words={words} />
                </p>
              )}
              <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-muted-foreground tabular-nums">
                <time dateTime={lastEditedAt}>{day.format(new Date(lastEditedAt))}</time>
                {folderName && (
                  <span className="flex min-w-0 items-center gap-1">
                    <FolderIcon aria-hidden className="size-3.5 shrink-0" />
                    <span className="sr-only">In folder </span>
                    <span dir="auto" className="truncate">
                      {folderName}
                    </span>
                  </span>
                )}
                {isArchived && (
                  <span className="flex items-center gap-1">
                    <ArchiveIcon aria-hidden className="size-3.5" />
                    Archived
                  </span>
                )}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Marked({ text, words }: { text: string; words: string[] }) {
  return splitAtWords(text, words).map((part, i) =>
    part.isMatch ? (
      <mark key={i} className="rounded-sm bg-highlight font-bold text-foreground">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

const PROBLEMS: Record<SearchProblem, string> = {
  "signed-out": "You are signed out. Sign in again to search your notes.",
  "too-slow": "The search took too long. Try again in a moment.",
  failed: "The search didn't work. Check your connection and try again.",
};

function Problem({ problem, retry }: { problem: SearchProblem; retry: () => void }) {
  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      <div className="flex flex-col items-start gap-2">
        <p>{PROBLEMS[problem]}</p>
        {problem === "signed-out" ? (
          <Button variant="outline" className="text-foreground" asChild>
            <Link href="/login">Sign in</Link>
          </Button>
        ) : (
          <Button
            variant="outline"
            className="text-foreground"
            onClick={(event) => {
              // This button goes away. Not to the field, which would open the keyboard of a phone.
              event.currentTarget.closest("main")?.focus({ preventScroll: true });
              retry();
            }}
          >
            Try again
          </Button>
        )}
      </div>
    </Alert>
  );
}
