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

/**
 * For the parent of the buttons in the 48px top bar. They look 36px high, or they would fill the
 * bar from edge to edge, and an invisible edge of 4px keeps the 44px that a finger needs.
 */
export const barButtons =
  "max-lg:[&_[data-slot=button]]:relative max-lg:[&_[data-slot=button]]:min-h-9 max-lg:[&_[data-slot=button]]:after:absolute max-lg:[&_[data-slot=button]]:after:-inset-1";

/**
 * A dialog that is as wide as the month in it. On a phone the month needs more of the window. In a
 * low one the title and its text share a line, so that a whole month fits.
 */
export const monthDialog =
  "w-min max-md:max-w-[calc(100%-1rem)] max-md:px-4 low:max-h-[calc(100dvh-1rem)] low:gap-2 low:py-3 low:[&_[data-slot=dialog-header]]:flex-row low:[&_[data-slot=dialog-header]]:items-baseline low:[&_[data-slot=dialog-header]]:gap-3 low:[&_[data-slot=dialog-header]>h2]:shrink-0 low:[&_[data-slot=dialog-header]>p]:truncate";

export const modalOverlay = "fixed inset-0 z-50 bg-background/80";

/**
 * Centered with margins. With `translate`, Chrome loses track of the pointer once it is outside the
 * dialog, and a drag over the end of a field selects its start instead.
 */
export const modalPanel =
  "fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-popover p-6 text-popover-foreground shadow-md dark:shadow-none";

export const popoverPanel =
  "z-50 rounded-lg border border-border bg-popover text-popover-foreground shadow-sm dark:shadow-none";

export const menuItem =
  "relative flex min-h-9 cursor-default items-center gap-2 rounded-md px-2 text-sm select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 touch:min-h-11 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";
