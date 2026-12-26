import { PlayIcon, TimerIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ReadyToResumeNote } from "@/db/queries/focus";

/** The first thing on Home: the open session, or the way into a new one. */
export function FocusCard({
  session,
  note,
}: {
  session: { heading: string; detail: string } | null;
  note: ReadyToResumeNote | null;
}) {
  return (
    <Card
      role="region"
      aria-label="Focus"
      className="justify-between md:flex-row md:items-center md:gap-6"
    >
      <div className="flex min-w-0 flex-col gap-1">
        {session ? (
          <>
            <h2 className="text-lg font-extrabold">{session.heading}</h2>
            <p className="text-sm text-muted-foreground tabular-nums">{session.detail}</p>
          </>
        ) : (
          <StartText note={note} />
        )}
      </div>
      <Button asChild>
        <Link href="/focus">
          {session ? <TimerIcon aria-hidden /> : <PlayIcon aria-hidden />}
          {session ? "Open session" : "Start focus"}
        </Link>
      </Button>
    </Card>
  );
}

function StartText({ note }: { note: ReadyToResumeNote | null }) {
  if (!note) {
    return (
      <>
        <h2 className="text-lg font-extrabold">Ready to study?</h2>
        <p className="text-sm text-muted-foreground">Pick a task and start a timer.</p>
      </>
    );
  }
  const { nextActionNote, stoppingPointNote } = note;
  return (
    <>
      <h2 className="text-lg font-extrabold">Pick up where you left off</h2>
      {nextActionNote && <NoteLine label="First step next time" text={nextActionNote} />}
      {stoppingPointNote && <NoteLine label="Where I stopped" text={stoppingPointNote} />}
    </>
  );
}

/** The Focus page shows the whole note, so a long one is cut here. */
function NoteLine({ label, text }: { label: string; text: string }) {
  return (
    <p className="line-clamp-3 text-sm break-words">
      <span className="text-muted-foreground">{label}:</span> {text}
    </p>
  );
}
