"use client";

import * as React from "react";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { closeLayerAbove, hasLayerAbove } from "@/lib/layers";

import { Button } from "./button";
import { fadeMotion, modalOverlay, modalPanel } from "./styles";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;

/** Needs a DialogTitle and a DialogDescription inside, which screen readers announce. */
function DialogContent({
  className,
  children,
  ref,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  const content = React.useRef<HTMLDivElement>(null);
  const setContent = React.useCallback(
    (element: HTMLDivElement | null) => {
      content.current = element;
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    },
    [ref],
  );

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={cn(modalOverlay, fadeMotion)} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(modalPanel, fadeMotion, className)}
        {...props}
        ref={setContent}
        onEscapeKeyDown={(event) => {
          if (!hasLayerAbove(content.current)) return props.onEscapeKeyDown?.(event);
          // For a moment after something opens above, Radix still sends Escape here. So the press is
          // passed on, and comes back here until what is above hears it.
          event.preventDefault();
          setTimeout(() => closeLayerAbove(content.current));
        }}
        onInteractOutside={(event) => {
          // A message lies above the dialog. Pressing one of its buttons must not close the dialog.
          const { target } = event.detail.originalEvent;
          if (target instanceof Element && target.closest("[data-sonner-toast]")) event.preventDefault();
          props.onInteractOutside?.(event);
        }}
      >
        {children}
        <DialogPrimitive.Close asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close"
            className="absolute top-2 right-2"
            // From the first field, Radix moves the focus here without scrolling a long dialog.
            onFocus={(event) => event.currentTarget.scrollIntoView({ block: "nearest" })}
          >
            <XIcon aria-hidden />
          </Button>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("flex flex-col gap-1.5 pr-8", className)} {...props} />;
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-lg font-extrabold", className)} {...props} />;
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-sm wrap-anywhere text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
};
