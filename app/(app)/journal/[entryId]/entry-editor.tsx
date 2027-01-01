"use client";

import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";

import { DeleteButton } from "@/components/editor/delete-button";
import { DocumentFrame, PAPER_TEXT } from "@/components/editor/document-page";
import { SaveProblem } from "@/components/editor/save-problem";
import { SaveState } from "@/components/editor/status-bar";
import { offerUndo } from "@/components/editor/undo-delete";
import { Book } from "@/components/journal/book";
import { MoodPicker } from "@/components/journal/mood-picker";
import { TextArea } from "@/components/rich-text/text-area";
import { TextToolbar } from "@/components/rich-text/text-toolbar";
import { type TextHandle, useTextEditor } from "@/components/rich-text/use-text-editor";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { JournalDraft, JournalEntryType, OpenJournalEntry } from "@/db/queries/journal";
import { backupKey } from "@/lib/autosave/backup-key";
import { FIRST_SAVED } from "@/lib/autosave/types";
import { useAutosave } from "@/lib/autosave/use-autosave";
import { formatLongDay, formatMonth, formatShortDay } from "@/lib/journal/day";
import {
  ENTRY_TYPE_LABELS,
  ENTRY_TYPES,
  journalBackupSchema,
  moodText,
} from "@/lib/journal/draft";
import { monthOf } from "@/lib/journal/month";

import { deleteJournalEntryAction } from "../actions";
import { restoreJournalEntryAction } from "../restore-action";
import { entryLinkId, JOURNAL } from "./section";

const isSame = (a: JournalDraft, b: JournalDraft) =>
  a.bodyMd === b.bodyMd && a.entryType === b.entryType && a.moodLevel === b.moodLevel;
const parseDraft = (value: unknown) => journalBackupSchema.safeParse(value).data ?? null;
const toText = ({ bodyMd, entryType, moodLevel }: JournalDraft) =>
  `Type: ${ENTRY_TYPE_LABELS[entryType]}\nMood: ${moodText(moodLevel)}\n\n${bodyMd}`;

export function EntryEditor({ entry }: { entry: OpenJournalEntry }) {
  const { older, newer } = entry;
  const router = useRouter();
  const id = useId();
  const bodyRef = useRef<TextHandle>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { saver, ...state } = useAutosave<JournalDraft>({
    initial: entry,
    url: `/api/journal/${entry.id}`,
    storageKey: backupKey("journal entry", entry.id),
    owner: entry.owner,
    day: entry.entryDate,
    parseDraft,
    isSame,
    onSaved: router.refresh,
  });
  const { draft } = state;
  const text = useTextEditor({
    ref: bodyRef,
    value: draft.bodyMd,
    onChange: (bodyMd) => saver.change({ ...saver.getState().draft, bodyMd }),
    placeholder: "Start writing",
    attributes: PAPER_TEXT,
  });

  // A new entry is ready to type in. An existing one keeps the focus where it was.
  const isNew = entry.version < FIRST_SAVED;
  useEffect(() => {
    if (isNew) bodyRef.current?.focus();
  }, [isNew]);

  return (
    <DocumentFrame
      section={JOURNAL}
      bar={
        <div className="ml-auto flex min-w-0 items-center gap-2 lg:shrink-0">
          <SaveState state={state} problemRef={problemRef} />
          <DeleteButton
            noun="journal entry"
            onDelete={async () => {
              let wasSaved = false;
              const editor = await saver.delete(async () => {
                wasSaved = await deleteJournalEntryAction(entry.id);
              });
              offerUndo({
                name: "Entry",
                wasSaved,
                editor,
                restore: () => restoreJournalEntryAction(entry.id),
                focusId: entryLinkId(entry.id),
              });
              router.replace(JOURNAL.href);
              router.refresh();
            }}
          />
        </div>
      }
      toolbar={<TextToolbar editor={text} />}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 md:p-6">
        <div className="max-md:px-2 max-md:not-empty:pt-2 md:contents">
          <SaveProblem
            ref={problemRef}
            state={state}
            saver={saver}
            noun="entry"
            kind="journal entries"
            toText={toText}
            textRef={bodyRef}
          />
        </div>
        <Book
          isWriting
          left={
            <>
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">
                  <span className="block text-sm tracking-normal text-journal tabular-nums">
                    {entry.entryNumber ? `Entry #${entry.entryNumber}` : "New entry"}
                  </span>{" "}
                  <time dateTime={entry.entryDate}>{formatLongDay(entry.entryDate)}</time>
                </h1>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {entry.entryDate.slice(0, 4)}
                </p>
              </div>
              <MoodPicker
                value={draft.moodLevel}
                onChange={(moodLevel) => saver.change({ ...draft, moodLevel })}
              />
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-type`} className="text-muted-foreground">
                  Type
                </Label>
                <Select
                  value={draft.entryType}
                  onValueChange={(entryType: JournalEntryType) =>
                    saver.change({ ...draft, entryType })
                  }
                >
                  <SelectTrigger id={`${id}-type`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ENTRY_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {ENTRY_TYPE_LABELS[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {(older || newer) && (
                // On a phone the text would be far below them. The list is one tap away there.
                <nav
                  aria-label="Other entries"
                  className="flex flex-wrap justify-between border-t border-journal-line pt-2 max-md:hidden"
                >
                  {older && (
                    <Button asChild variant="ghost" className="-ml-2 px-2 text-journal">
                      <Link href={`/journal/${older.id}`}>
                        <ChevronLeftIcon aria-hidden />
                        <span className="sr-only">Older entry: </span>
                        {formatShortDay(older.entryDate)}
                      </Link>
                    </Button>
                  )}
                  <Button asChild variant="ghost" className="mx-auto px-2 text-journal">
                    <Link
                      href={`/journal?month=${monthOf(entry.entryDate)}`}
                      title={`All of ${formatMonth(entry.entryDate)}`}
                      aria-label={`All of ${formatMonth(entry.entryDate)}`}
                    >
                      <CalendarDaysIcon aria-hidden />
                    </Link>
                  </Button>
                  {newer && (
                    <Button asChild variant="ghost" className="-mr-2 ml-auto px-2 text-journal">
                      <Link href={`/journal/${newer.id}`}>
                        <span className="sr-only">Newer entry: </span>
                        {formatShortDay(newer.entryDate)}
                        <ChevronRightIcon aria-hidden />
                      </Link>
                    </Button>
                  )}
                </nav>
              )}
            </>
          }
          right={<TextArea editor={text} value={draft.bodyMd} className="ruled leading-7" />}
        />
      </div>
    </DocumentFrame>
  );
}
