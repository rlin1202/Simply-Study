"use client";

import { CreateButton } from "@/components/editor/create-button";

import { createNoteAction } from "./actions";

/** Starts a note in the folder that is open, which is the one in the address when it is pressed. */
export function NewNoteButton() {
  return (
    <CreateButton
      action={() => createNoteAction(new URLSearchParams(window.location.search).get("folder"))}
      label="New note"
    />
  );
}
