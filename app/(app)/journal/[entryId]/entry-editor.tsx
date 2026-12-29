"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";

import { DeleteButton } from "@/components/editor/delete-button";
import { DocumentPage, PAPER_TEXT } from "@/components/editor/document-page";
import { SaveProblem } from "@/components/editor/save-problem";
import { SaveState } from "@/components/editor/status-bar";
import { TextArea } from "@/components/rich-text/text-area";
import { TextToolbar } from "@/components/rich-text/text-toolbar";
import { type TextHandle, useTextEditor } from "@/components/rich-text/use-text-editor";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { JournalDraft, JournalEntryType, OpenJournalEntry } from "@/db/queries/journal";
import { useAutosave } from "@/lib/autosave/use-autosave";
import { formatDay } from "@/lib/journal/day";
import {
  ENTRY_TYPE_LABELS,
  ENTRY_TYPES,
  journalBackupSchema,
  MOOD_LABELS,
} from "@/lib/journal/draft";

import { deleteJournalEntryAction } from "../actions";
import { JOURNAL } from "./section";

// Radix keeps "" for "nothing chosen yet", so no mood needs a value of its own.
const NO_MOOD = "none";
const moodText = (level: number | null) => (level === null ? "Not set" : MOOD_LABELS[level - 1]);

const isSame = (a: JournalDraft, b: JournalDraft) =>
  a.bodyMd === b.bodyMd && a.entryType === b.entryType && a.moodLevel === b.moodLevel;
const parseDraft = (value: unknown) => journalBackupSchema.safeParse(value).data ?? null;
const toText = ({ bodyMd, entryType, moodLevel }: JournalDraft) =>
  `Type: ${ENTRY_TYPE_LABELS[entryType]}\nMood: ${moodText(moodLevel)}\n\n${bodyMd}`;

export function EntryEditor({ entry }: { entry: OpenJournalEntry }) {
  const router = useRouter();
  const id = useId();
  const bodyRef = useRef<TextHandle>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { saver, ...state } = useAutosave<JournalDraft>({
    initial: entry,
    url: `/api/journal/${entry.id}`,
    storageKey: `simply-study:journal:${entry.id}`,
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
  const isNew = entry.version === 1;
  useEffect(() => {
    if (isNew) bodyRef.current?.focus();
  }, [isNew]);

  return (
    <DocumentPage
      section={JOURNAL}
      bar={
        <div className="ml-auto flex min-w-0 items-center gap-2 lg:shrink-0">
          <SaveState state={state} problemRef={problemRef} />
          <DeleteButton
            noun="journal entry"
            onDelete={async () => {
              await deleteJournalEntryAction(entry.id);
              saver.discard();
              router.replace(JOURNAL.href);
              router.refresh();
            }}
          />
        </div>
      }
      toolbar={<TextToolbar editor={text} />}
      notice={
        <SaveProblem
          ref={problemRef}
          state={state}
          saver={saver}
          noun="entry"
          toText={toText}
          textRef={bodyRef}
        />
      }
    >
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight tabular-nums md:text-3xl">
          Entry #{entry.entryNumber}
        </h1>
        <p className="text-sm text-muted-foreground tabular-nums">
          <time dateTime={entry.entryDate}>{formatDay(entry.entryDate)}</time>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 border-b border-border pb-4">
        <Field id={`${id}-type`} label="Type">
          <Select
            value={draft.entryType}
            onValueChange={(entryType: JournalEntryType) => saver.change({ ...draft, entryType })}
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
        </Field>
        <Field id={`${id}-mood`} label="Mood (optional)">
          <Select
            value={draft.moodLevel === null ? NO_MOOD : String(draft.moodLevel)}
            onValueChange={(value) =>
              saver.change({ ...draft, moodLevel: value === NO_MOOD ? null : Number(value) })
            }
          >
            <SelectTrigger id={`${id}-mood`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_MOOD}>{moodText(null)}</SelectItem>
              {MOOD_LABELS.map((label, i) => (
                <SelectItem key={label} value={String(i + 1)}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <TextArea editor={text} value={draft.bodyMd} className="leading-7" />
    </DocumentPage>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}
