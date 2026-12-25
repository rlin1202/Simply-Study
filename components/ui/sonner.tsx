"use client";

import { CircleCheckIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/** For short confirmations only. Show errors next to what failed, where they stay readable. */
function Toaster() {
  const { theme = "system" } = useTheme();
  return (
    <Sonner
      position="bottom-right"
      theme={theme as ToasterProps["theme"]}
      icons={{ success: <CircleCheckIcon aria-hidden className="size-4" /> }}
      // Above the bottom bar on phones.
      mobileOffset={{ bottom: "calc(3.5rem + 1rem + env(safe-area-inset-bottom))" }}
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
