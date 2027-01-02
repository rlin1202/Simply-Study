"use client";

import { createContext, useContext, useState } from "react";

import type { ActiveFocusSession, ReadyToResumeNote } from "@/db/queries/focus";

/*
 * Next.js can drop the Focus page after it was left: when an action leads to another page, or once
 * three other pages were open. The browser's Back then builds it again from what the server sent before,
 * where a session that has ended since is still open. So what this tab has done since is kept here,
 * above the pages. Loading the site again asks the server, and forgets it.
 */

type FocusState = {
  /** When the server read the page. Only such times are compared, so the clock of the device doesn't matter. */
  loadedAt: number;
  session: ActiveFocusSession | null;
  note: ReadyToResumeNote | null;
};

/** What was typed to end a session, and not sent yet. */
type EndingNotes = { stoppingPoint: string; nextAction: string };

function createFocusMemory() {
  let latest: FocusState | null = null;
  let scratchpad: { sessionId: string; text: string } | null = null;
  let ending: (EndingNotes & { sessionId: string }) | null = null;
  return {
    remember(state: FocusState) {
      latest = state;
    },
    /** An answer can arrive while the page is hidden, where React waits with everything else. */
    rememberSession(session: ActiveFocusSession | null) {
      if (latest) latest = { ...latest, session };
    },
    /**
     * The text that the field started with, or that was saved from it. An answer that arrives while the
     * field is there doesn't change what it shows, so it doesn't count here either.
     */
    rememberScratchpad(sessionId: string, text: string) {
      scratchpad = { sessionId, text };
    },
    /** What the page starts from: what the server sent, unless this tab knows better. */
    newest(sent: FocusState): FocusState {
      if (!latest || sent.loadedAt > latest.loadedAt) return sent;
      const { session } = latest;
      if (!session || session.id !== scratchpad?.sessionId) return latest;
      return { ...latest, session: { ...session, scratchpadMd: scratchpad.text } };
    },
    rememberEnding(sessionId: string, notes: EndingNotes) {
      ending = { sessionId, ...notes };
    },
    endingOf: (sessionId: string): EndingNotes | null => (ending?.sessionId === sessionId ? ending : null),
  };
}

export type FocusMemory = ReturnType<typeof createFocusMemory>;

const Memory = createContext<FocusMemory | null>(null);

/** Belongs around all pages, so that it is still there when the Focus page is not. */
export function FocusMemoryProvider({ children }: { children: React.ReactNode }) {
  const [memory] = useState(createFocusMemory);
  return <Memory value={memory}>{children}</Memory>;
}

export const useFocusMemory = () => useContext(Memory);
