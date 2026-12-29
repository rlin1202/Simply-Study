import type { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import { cn } from "cn";

import { StaticText } from "./static-text";

/** The text itself. `value` shows until the editor is ready. */
export function TextArea({
  editor,
  value,
  className,
}: {
  editor: Editor | null;
  value: string;
  className?: string;
}) {
  return (
    <div data-text-area className={cn("rich-text flex min-h-80 flex-1 flex-col", className)}>
      {editor ? (
        <EditorContent editor={editor} className="flex flex-1 flex-col" />
      ) : (
        <div>
          <StaticText markdown={value} />
        </div>
      )}
    </div>
  );
}
