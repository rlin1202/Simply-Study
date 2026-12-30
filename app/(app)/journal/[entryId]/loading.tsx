import { DocumentFrame } from "@/components/editor/document-page";
import { BookSkeleton } from "@/components/journal/book";

import { JOURNAL } from "./section";

export default function EntryLoading() {
  return (
    <DocumentFrame section={JOURNAL}>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col md:p-6">
        <BookSkeleton label="Loading…" isWriting />
      </div>
    </DocumentFrame>
  );
}
