"use client";

import { CircleCheckIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const ring =
  "focus-visible:outline-2! focus-visible:outline-offset-2! focus-visible:outline-ring! focus-visible:shadow-none!";

/** The outline button, because Sonner draws a small black one. */
const action =
  "h-9! rounded-md! border! border-solid! border-input! bg-background! px-4! text-sm! font-bold! text-foreground! hover:bg-accent! touch:min-h-11! touch:min-w-11!";

/**
 * Sonner stops the time of its messages under the mouse only. This does the same while the keyboard focus
 * is in one, and hands the focus on if its message closes. It has no option for either, so this tells it
 * that the mouse came or went.
 */
function keepForKeyboard(section: HTMLElement) {
  /** What the keyboard focused in a message, and what had the focus before. */
  let inside: Element | null = null;
  let before: HTMLElement | null = null;
  const list = () => section.querySelector("[data-sonner-toaster]");
  const pause = () => list()?.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
  const goOn = () => {
    if (list()?.matches(":hover")) return;
    list()?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
  };

  const enter = ({ target, relatedTarget }: FocusEvent) => {
    // After a tap, giving the focus back to a text field would open the keyboard of a phone.
    if (!(target as Element).matches(":focus-visible")) return;
    if (!inside) before = relatedTarget instanceof HTMLElement ? relatedTarget : null;
    inside = target as Element;
    pause();
  };
  const leave = ({ relatedTarget }: FocusEvent) => {
    // Without a next element, the message may just be closing. That is for the observer.
    if (relatedTarget && !section.contains(relatedTarget as Node)) inside = null;
    if (!section.contains(relatedTarget as Node | null)) goOn();
  };
  const observer = new MutationObserver(() => {
    if (inside && section.contains(document.activeElement)) {
      // Another message came or went, or the mouse left.
      if (section.querySelector("[data-expanded=false]")) pause();
      return;
    }
    if (!inside || inside.isConnected) return;
    inside = null;
    goOn();
    if (document.activeElement !== document.body) return;
    if (before?.isConnected) before.focus({ preventScroll: true });
    if (document.activeElement === document.body) {
      document.getElementById("main-content")?.focus({ preventScroll: true });
    }
  });

  section.addEventListener("focusin", enter);
  section.addEventListener("focusout", leave);
  observer.observe(section, { subtree: true, childList: true, attributeFilter: ["data-expanded"] });
  return () => {
    section.removeEventListener("focusin", enter);
    section.removeEventListener("focusout", leave);
    observer.disconnect();
  };
}

/**
 * For short confirmations, and for an Undo that failed. Show every other error next to what failed,
 * where it stays readable.
 */
function Toaster() {
  const { theme = "system" } = useTheme();
  const section = useRef<HTMLElement>(null);
  useEffect(() => keepForKeyboard(section.current!), []);
  return (
    <Sonner
      ref={section}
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
