import { DocumentSkeleton } from "@/components/editor/skeletons";

import { JOURNAL } from "./section";

export default function EntryLoading() {
  return <DocumentSkeleton section={JOURNAL} />;
}
