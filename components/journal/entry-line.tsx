import { cn } from "cn";
import Link from "next/link";

import { focusRing } from "@/components/ui/styles";
import type { JournalListItem } from "@/db/queries/journal";
import { formatLongDay } from "@/lib/journal/day";
import { ENTRY_TYPE_LABELS, moodText } from "@/lib/journal/draft";

import { MoodFace } from "./mood-face";

/** One entry in a list, as a link to it. */
export function EntryLine({
  id,
  entry,
  withYear = false,
}: {
  /** For the focus after Undo. An entry can be on the page twice, so only one of the two has it. */
  id?: string;
  entry: JournalListItem;
  /** For a list that no heading says the year of. */
  withYear?: boolean;
}) {
  return (
    <li className="border-b border-journal-line">
      <Link
        id={id}
        href={`/journal/${entry.id}`}
        className={cn("-mx-2 flex flex-col gap-1 rounded-md px-2 py-3 hover:bg-journal-soft", focusRing)}
      >
        <span className="flex min-h-6 items-center justify-between gap-2">
          <time dateTime={entry.entryDate} className="font-extrabold">
            {formatLongDay(entry.entryDate)}
            {withYear && `, ${entry.entryDate.slice(0, 4)}`}
          </time>
          {entry.moodLevel !== null && <MoodFace level={entry.moodLevel} />}
        </span>
        {entry.excerpt && (
          <span dir="auto" className="line-clamp-2 text-sm wrap-anywhere">{entry.excerpt}</span>
        )}
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {summaryOf(entry)}
        </span>
      </Link>
    </li>
  );
}

function summaryOf({ entryNumber, entryType, moodLevel, wordCount }: JournalListItem): string {
  const parts = [
    `Entry #${entryNumber}`,
    ENTRY_TYPE_LABELS[entryType],
    `${wordCount.toLocaleString("en-US")} ${wordCount === 1 ? "word" : "words"}`,
  ];
  if (moodLevel !== null) parts.splice(1, 0, moodText(moodLevel));
  return parts.join(" · ");
}
