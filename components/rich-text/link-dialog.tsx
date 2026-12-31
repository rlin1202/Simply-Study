import type { Editor } from "@tiptap/core";
import { ExternalLinkIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toAddress } from "@/lib/rich-text/address";

/** Adds, changes, opens or removes the link at the text cursor. */
export function LinkDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const id = useId();
  const [current] = useState<string | undefined>(() => editor.getAttributes("link").href);
  const [typed, setTyped] = useState(current ?? "");
  const [hasError, setHasError] = useState(false);

  function save(event: React.FormEvent) {
    event.preventDefault();
    // A dialog's events also reach the forms around the button that opened it.
    event.stopPropagation();
    const href = toAddress(typed);
    if (!href) {
      setHasError(true);
      document.getElementById(id)?.focus();
      return;
    }
    const chain = editor.chain().extendMarkRange("link");
    if (!current && editor.state.selection.empty) {
      // Nothing was selected, so the address is the text too.
      const marks = [{ type: "link", attrs: { href } }];
      chain.insertContent({ type: "text", text: href.replace(/^mailto:/, ""), marks }).run();
    } else {
      chain.setLink({ href }).run();
    }
    // What is typed next stands after the link, not in it.
    editor.chain().setTextSelection(editor.state.selection.to).unsetMark("link").run();
    onClose();
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          editor.commands.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{current ? "Change link" : "Add link"}</DialogTitle>
          <DialogDescription>
            Paste the address of a website, or type an email address.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={id}>Address</Label>
            <Input
              id={id}
              inputMode="url"
              autoCapitalize="none"
              autoComplete="off"
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
                setHasError(false);
              }}
              aria-invalid={hasError}
              aria-describedby={hasError ? `${id}-error` : undefined}
            />
            {hasError && (
              <p id={`${id}-error`} role="alert" className="text-sm text-status-danger">
                This isn&apos;t a web or email address. Example: wikipedia.org
              </p>
            )}
          </div>
          <DialogFooter>
            {current && (
              <>
                <Button variant="outline" asChild>
                  <a href={current} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon aria-hidden />
                    Open link
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    editor.chain().extendMarkRange("link").unsetLink().run();
                    onClose();
                  }}
                >
                  Remove link
                </Button>
              </>
            )}
            <Button type="submit">Save link</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
