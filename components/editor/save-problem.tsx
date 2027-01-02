"use client";

import { CloudOffIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { focusRing } from "@/components/ui/styles";
import type { Autosaver, AutosaveState } from "@/lib/autosave/autosaver";
import { fullMessage } from "@/lib/storage-limits";
import { MAX_BODY_LENGTH } from "@/lib/text/schema";

/** Explains why a text is not saved, and offers what the student can do about it. */
export function SaveProblem<Draft>({
  state,
  saver,
  noun,
  kind,
  toText,
  textRef,
  ref,
}: {
  state: AutosaveState<Draft>;
  saver: Autosaver<Draft>;
  /** What is being edited, for example "note". */
  noun: string;
  /** What it counts as when there is no room for more. */
  kind: "notes" | "journal entries";
  /** The whole draft as plain text, to compare or copy. */
  toText: (draft: Draft) => string;
  /** Where the focus goes once a version is chosen, because the buttons are gone by then. */
  textRef: React.RefObject<{ focus: () => void } | null>;
  /** The message itself, for the button in StatusBar that leads to it. */
  ref: React.Ref<HTMLDivElement>;
}) {
  const { status, theirs, hasBackup, draft, isDeletedHere } = state;
  const whereItIs = hasBackup
    ? "Your changes are kept in this browser."
    : "This browser could not keep a copy, so leave this page open.";

  // Saving can succeed at any moment, and the message then disappears with whatever had the focus.
  const hadFocus = useRef(false);
  const isShown = status !== "saved" && status !== "saving" && !isDeletedHere;
  useEffect(() => {
    if (isShown || !hadFocus.current) return;
    hadFocus.current = false;
    if (document.activeElement === document.body) textRef.current?.focus();
  }, [isShown, textRef]);

  const shared = {
    ref,
    tabIndex: -1,
    className: focusRing,
    // React sends no blur for something that it removes, so this stays true until then.
    onFocus: () => void (hadFocus.current = true),
    onBlur: () => void (hadFocus.current = false),
  };

  function choose(version: "mine" | "theirs") {
    saver.resolve(version);
    textRef.current?.focus();
  }

  // The list is on its way, with a message that offers Undo.
  if (isDeletedHere) return null;
  switch (status) {
    case "saved":
    case "saving":
      return null;

    case "retrying":
      return (
        <Alert {...shared}>
          <CloudOffIcon aria-hidden />
          <Message title="Can't reach the server" text={`${whereItIs} Saving is retried by itself.`}>
            <Button variant="outline" onClick={saver.flush}>
              Retry sync
            </Button>
          </Message>
        </Alert>
      );

    case "signed-out":
      return (
        <Alert {...shared} variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <Message title="You are signed out" text={`${whereItIs} Sign in to save them.`}>
            <Button variant="outline" asChild>
              <Link href="/login">Sign in</Link>
            </Button>
          </Message>
        </Alert>
      );

    case "rejected":
      return (
        <Alert {...shared} variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <Message
            title={`This ${noun} is too long to save`}
            text={`Shorten the text to ${MAX_BODY_LENGTH.toLocaleString("en-US")} characters. ${whereItIs}`}
          />
        </Alert>
      );

    case "full":
      return (
        <Alert {...shared} variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <Message title={`There is no room for this ${noun}`} text={`${fullMessage(kind)} ${whereItIs}`}>
            <Button variant="outline" onClick={saver.flush}>
              Try again
            </Button>
          </Message>
        </Alert>
      );

    case "missing":
      return (
        <Alert {...shared} variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <Message
            title={`This ${noun} was deleted`}
            text="It was deleted in another tab or on another device. Copy your text if you still need it."
          >
            <CopyButton text={toText(draft)} />
          </Message>
        </Alert>
      );

    case "conflict":
      return (
        <Alert {...shared} variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <Message
            title={`This ${noun} was changed somewhere else`}
            text="Nothing is saved until you choose which version to keep. The other one is lost."
          >
            <Button variant="outline" onClick={() => choose("mine")}>
              Keep the text below
            </Button>
            <Button variant="outline" onClick={() => choose("theirs")}>
              Use the other version
            </Button>
            <details className="w-full">
              <summary className="min-h-6 cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring touch:py-3">
                Show the other version
              </summary>
              <p className="mt-2 max-h-[50vh] overflow-y-auto wrap-anywhere whitespace-pre-wrap text-foreground">
                {(theirs && toText(theirs.draft)) || "It is empty."}
              </p>
            </details>
          </Message>
        </Alert>
      );
  }
}

function Message({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <p className="font-bold">{title}</p>
      <p>{text}</p>
      {children && <div className="flex flex-wrap gap-2 text-foreground">{children}</div>}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy text");
  return (
    <Button
      variant="outline"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setLabel("Copied"),
          () => setLabel("Couldn't copy. Select the text instead."),
        )
      }
    >
      {label}
    </Button>
  );
}
