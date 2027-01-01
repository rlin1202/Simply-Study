import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { cn } from "cn";
import {
  BoldIcon,
  Heading1Icon,
  Heading2Icon,
  ItalicIcon,
  LinkIcon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  type LucideIcon,
  Redo2Icon,
  UnderlineIcon,
  Undo2Icon,
} from "lucide-react";
import { Toolbar } from "radix-ui";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import { LinkDialog } from "./link-dialog";

type Tool = {
  label: string;
  icon: LucideIcon;
  run: (editor: Editor) => void;
  /** Whether the text at the cursor has it. Left out for a button that isn't on or off. */
  isOn?: (editor: Editor) => boolean;
  /** A phone has room for seven. The others can be typed there, such as "1. " or "## ". */
  isOnPhone?: boolean;
};

const chain = (editor: Editor) => editor.chain().focus();
const GROUPS: Tool[][] = [
  [
    {
      label: "Heading",
      icon: Heading1Icon,
      run: (editor) => chain(editor).toggleHeading({ level: 1 }).run(),
      isOn: (editor) => editor.isActive("heading", { level: 1 }),
      isOnPhone: true,
    },
    {
      label: "Small heading",
      icon: Heading2Icon,
      run: (editor) => chain(editor).toggleHeading({ level: 2 }).run(),
      isOn: (editor) => editor.isActive("heading", { level: 2 }),
    },
  ],
  [
    {
      label: "Bold",
      icon: BoldIcon,
      run: (editor) => chain(editor).toggleBold().run(),
      isOn: (editor) => editor.isActive("bold"),
      isOnPhone: true,
    },
    {
      label: "Italic",
      icon: ItalicIcon,
      run: (editor) => chain(editor).toggleItalic().run(),
      isOn: (editor) => editor.isActive("italic"),
      isOnPhone: true,
    },
    {
      label: "Underline",
      icon: UnderlineIcon,
      run: (editor) => chain(editor).toggleUnderline().run(),
      isOn: (editor) => editor.isActive("underline"),
    },
  ],
  [
    {
      label: "Bulleted list",
      icon: ListIcon,
      run: (editor) => chain(editor).toggleBulletList().run(),
      isOn: (editor) => editor.isActive("bulletList"),
      isOnPhone: true,
    },
    {
      label: "Numbered list",
      icon: ListOrderedIcon,
      run: (editor) => chain(editor).toggleOrderedList().run(),
      isOn: (editor) => editor.isActive("orderedList"),
    },
    {
      label: "Checklist",
      icon: ListChecksIcon,
      run: (editor) => chain(editor).toggleTaskList().run(),
      isOn: (editor) => editor.isActive("taskList"),
      isOnPhone: true,
    },
  ],
];
const HISTORY: Tool[] = [
  { label: "Undo", icon: Undo2Icon, run: (editor) => chain(editor).undo().run(), isOnPhone: true },
  { label: "Redo", icon: Redo2Icon, run: (editor) => chain(editor).redo().run() },
];

/**
 * The formatting buttons. From 768px they are a row above the text. On a phone they lie over the
 * bottom bar while someone writes, just above the on-screen keyboard. For that, the text and the
 * toolbar need a parent with the class `group/writing`. In a form in a dialog they stay above the
 * text on a phone too, because there the bottom of the window belongs to the form.
 */
export function TextToolbar({
  editor,
  isInForm = false,
}: {
  editor: Editor | null;
  isInForm?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useKeyboardHeight(ref);
  const [isLinking, setIsLinking] = useState(false);
  const on = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor
        ? [...GROUPS.flat().filter(({ isOn }) => isOn?.(editor)).map(({ label }) => label),
            ...(editor.isActive("link") ? ["Link"] : [])]
        : [],
  });

  const button = ({ label, icon: Icon, run, isOn, isOnPhone }: Tool) => (
    <Toolbar.Button key={label} asChild>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        title={label}
        aria-pressed={isOn && Boolean(on?.includes(label))}
        // The text keeps the focus, or a phone would close its keyboard.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor && run(editor)}
        className={cn(
          "aria-pressed:bg-accent aria-pressed:text-primary forced-colors:aria-pressed:border",
          !isOnPhone && "max-md:hidden",
        )}
      >
        <Icon aria-hidden />
      </Button>
    </Toolbar.Button>
  );

  return (
    <>
      <Toolbar.Root
        ref={ref}
        aria-label="Formatting"
        data-text-toolbar
        className={cn(
          "flex items-center md:flex-wrap",
          isInForm
            ? // All twelve just fit into the dialog, and the seven of a phone need more than its padding leaves.
              "[&_[role=separator]]:mx-0.5 max-md:-mx-4 max-md:justify-between max-md:touch:[&_button]:min-w-0 max-md:touch:[&_button]:flex-1"
            : [
                "gap-1 bg-background",
                "max-md:fixed max-md:inset-x-0 max-md:bottom-(--keyboard-height,0px) max-md:z-50 max-md:min-h-14 max-md:justify-evenly max-md:pb-[env(safe-area-inset-bottom)] max-md:gap-0 max-md:border-t max-md:border-border",
                "max-md:not-focus-within:not-group-has-[[data-text-area]:focus-within]/writing:hidden",
              ],
        )}
      >
        {GROUPS.map((group, i) => (
          <div key={i} className="contents">
            {group.map(button)}
            <Toolbar.Separator className="mx-1 h-6 w-px bg-border max-md:hidden" />
          </div>
        ))}
        {button({
          label: "Link",
          icon: LinkIcon,
          run: () => setIsLinking(true),
          isOn: () => true,
          isOnPhone: true,
        })}
        <Toolbar.Separator className="mx-1 h-6 w-px bg-border max-md:hidden" />
        {HISTORY.map(button)}
      </Toolbar.Root>
      {editor && isLinking && <LinkDialog editor={editor} onClose={() => setIsLinking(false)} />}
    </>
  );
}

/** Phones lay their keyboard over the page, so "bottom: 0" would be behind it. */
function useKeyboardHeight(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const update = () => {
      const height = Math.max(0, window.innerHeight - view.height - view.offsetTop);
      // Zooming in makes the view smaller too, without a keyboard.
      ref.current?.style.setProperty("--keyboard-height", view.scale > 1.01 ? "0px" : `${height}px`);
    };
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
    };
  }, [ref]);
}
