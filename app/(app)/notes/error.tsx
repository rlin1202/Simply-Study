"use client";

import { LoadError } from "@/components/editor/load-error";

export default function NotesError({ retry }: { error: unknown; retry: () => void }) {
  return <LoadError what="this note" retry={retry} />;
}
