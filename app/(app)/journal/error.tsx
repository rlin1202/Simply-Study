"use client";

import { LoadError } from "@/components/editor/load-error";

export default function JournalError({ retry }: { error: unknown; retry: () => void }) {
  return <LoadError what="this entry" retry={retry} />;
}
