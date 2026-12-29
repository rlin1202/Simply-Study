/** Class lists that several components share, so the design spec is applied in one place. */

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** For items in a list that would cut off a ring drawn outside them. */
export const insetFocusRing =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

/** Opening and closing for anything Radix shows and hides. */
export const fadeMotion =
  "motion-safe:duration-150 motion-safe:data-open:animate-in motion-safe:data-open:fade-in-0 motion-safe:data-open:ease-out motion-safe:data-closed:animate-out motion-safe:data-closed:fade-out-0 motion-safe:data-closed:ease-in";

/** Text fields. 16px on touch screens, because iOS zooms the page when a smaller field gets focus. */
export const fieldClasses =
  "w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive touch:text-base";

export const modalOverlay = "fixed inset-0 z-50 bg-background/80";

export const modalPanel =
  "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-popover p-6 text-popover-foreground shadow-md dark:shadow-none";

export const popoverPanel =
  "z-50 rounded-lg border border-border bg-popover text-popover-foreground shadow-sm dark:shadow-none";

export const menuItem =
  "relative flex min-h-9 cursor-default items-center gap-2 rounded-md px-2 text-sm select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 touch:min-h-11 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";
