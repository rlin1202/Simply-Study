"use client";

import { CircleCheckIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const ring =
  "focus-visible:outline-2! focus-visible:outline-offset-2! focus-visible:outline-ring! focus-visible:shadow-none!";

/** The outline button, because Sonner draws a small black one. */
const action =
  "h-9! rounded-md! border! border-solid! border-input! bg-background! px-4! text-sm! font-bold! text-foreground! hover:bg-accent! touch:min-h-11! touch:min-w-11!";

/**
 * For short confirmations, and for an Undo that failed. Show every other error next to what failed,
 * where it stays readable.
 */
function Toaster() {
  const { theme = "system" } = useTheme();
  return (
    <Sonner
      position="bottom-right"
      theme={theme as ToasterProps["theme"]}
      icons={{ success: <CircleCheckIcon aria-hidden className="size-4" /> }}
      // Sonner uses mobileOffset up to 600px, but the bottom bar stays up to 768px.
      offset={{ bottom: "var(--toast-bottom)" }}
      mobileOffset={{ bottom: "var(--toast-bottom)" }}
      toastOptions={{
        // An open dialog turns off the pointer for the rest of the page, and a tap on a message would
        // press what is behind it. Sonner's own styles are outside Tailwind's layers, so these have to be important.
        classNames: { toast: `${ring} pointer-events-auto! font-sans! text-sm!`, actionButton: `${ring} ${action}`, cancelButton: `${ring} ${action}` },
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
    />
  );
}

export { Toaster };
