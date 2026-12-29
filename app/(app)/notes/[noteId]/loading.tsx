import { DocumentSkeleton } from "@/components/editor/skeletons";

import { NOTES } from "./section";

export default function NoteLoading() {
  return <DocumentSkeleton section={NOTES} />;
}
